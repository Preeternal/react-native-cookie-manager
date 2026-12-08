import { Platform, type EventSubscription } from 'react-native';
import CookieManagerNative, {
  type Cookie,
  type CookieChangeEvent,
  type CookieSameSite,
  type CookieFilter,
  type Cookies,
  type DeleteAllProfilesResult,
  type IOSCookieStore,
  type ProfileDeletionFailure,
} from './NativeCookieManager';
import {
  createCookieManagerError,
  isCookieManagerError,
  type CookieManagerError,
  type CookieManagerErrorCode,
} from './errors';

export type IOSCookieStoreOptions = {
  /** iOS-only cookie store: `foundation` or `webKit`; Android ignores it. */
  iosCookieStore?: IOSCookieStore;
  /** Android-only name shared with `<WebView profile={name}>`. */
  profile?: string;
};

export type AndroidProfileOptions = Pick<IOSCookieStoreOptions, 'profile'>;

/**
 * Selects cookies to remove. An omitted field does not limit the search.
 * For example, `{ domain: 'example.com' }` matches every cookie name and path
 * stored for that domain when the selected platform can enumerate them.
 */
export type { CookieFilter };

export type GetCookieOptions = IOSCookieStoreOptions & {
  /**
   * Specialized iOS WebKit mode: match cookies against the complete URL,
   * including domain, path, Secure, and expiry rules. This changes the
   * legacy domain-only behavior of the iOS WebKit store. Foundation on iOS
   * and Android already match cookies by URL, so `match: 'url'` is usually
   * unnecessary there and does not change their results.
   */
  match?: 'url';
};

export type RemoveSessionCookiesOptions = AndroidProfileOptions & {
  iosCookieStore?: IOSCookieStore | 'both';
};

export type SetCookieOptions = IOSCookieStoreOptions & {
  /**
   * @deprecated This temporary v7 compatibility option will be removed in the
   * next major version. Validation is enabled by default; use `false` only
   * while migrating input that relied on native-store handling in v6.
   */
  validate?: boolean;
};

export type CookieChangeListener = (event: CookieChangeEvent) => void;

let cookieChangeSubscriberCount = 0;

const addCookieChangeListener = (
  listener: CookieChangeListener
): EventSubscription => {
  if (Platform.OS !== 'ios') {
    throw createCookieManagerError(
      'not_supported',
      'Cookie change subscriptions are only supported on iOS'
    );
  }

  const nativeSubscription = CookieManagerNative.onCookieChange(listener);

  if (cookieChangeSubscriberCount === 0) {
    try {
      CookieManagerNative.startCookieChangeObserving();
    } catch (error) {
      nativeSubscription.remove();
      throw error;
    }
  }
  cookieChangeSubscriberCount += 1;

  let removed = false;
  return {
    remove: () => {
      if (removed) {
        return;
      }
      removed = true;
      nativeSubscription.remove();
      cookieChangeSubscriberCount -= 1;
      if (cookieChangeSubscriberCount === 0) {
        CookieManagerNative.stopCookieChangeObserving();
      }
    },
  };
};

const removeSessionCookies = (
  options: RemoveSessionCookiesOptions = {}
): Promise<boolean> => {
  if (
    typeof options !== 'object' ||
    options === null ||
    Array.isArray(options)
  ) {
    return Promise.reject(
      createCookieManagerError(
        'invalid_cookie',
        'Cookie store options must be an object'
      )
    );
  }

  let profile: string | undefined;
  try {
    profile = normalizeAndroidProfile(options);
  } catch (error) {
    return Promise.reject(error);
  }

  switch (options.iosCookieStore ?? 'both') {
    case 'foundation':
      return CookieManagerNative.removeSessionCookies(true, false, profile);
    case 'webKit':
      return CookieManagerNative.removeSessionCookies(false, true, profile);
    case 'both':
      return CookieManagerNative.removeSessionCookies(true, true, profile);
    default:
      return Promise.reject(
        createCookieManagerError(
          'invalid_cookie',
          'iosCookieStore must be "foundation", "webKit", or "both"'
        )
      );
  }
};

const COOKIE_FIELDS: ReadonlySet<string> = new Set([
  'name',
  'value',
  'path',
  'domain',
  'version',
  'expires',
  'secure',
  'httpOnly',
  'sameSite',
  'maxAge',
]);

type IOSCookieStoreSelection = IOSCookieStoreOptions | boolean | undefined;

const normalizeAndroidProfile = (
  optionsOrUseWebKit: unknown
): string | undefined => {
  if (
    optionsOrUseWebKit === undefined ||
    typeof optionsOrUseWebKit === 'boolean'
  ) {
    return undefined;
  }

  if (
    typeof optionsOrUseWebKit !== 'object' ||
    optionsOrUseWebKit === null ||
    Array.isArray(optionsOrUseWebKit)
  ) {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie store options must be an object'
    );
  }

  const options = optionsOrUseWebKit as { profile?: unknown };

  if (options.profile === undefined) {
    return undefined;
  }

  if (typeof options.profile !== 'string') {
    throw createCookieManagerError(
      'invalid_cookie',
      'profile must be a string'
    );
  }

  return options.profile.length > 0 ? options.profile : undefined;
};

const normalizeIOSCookieStore = (
  optionsOrUseWebKit: IOSCookieStoreSelection
): boolean => {
  if (typeof optionsOrUseWebKit === 'boolean') {
    return optionsOrUseWebKit;
  }

  if (optionsOrUseWebKit === undefined) {
    return false;
  }

  if (
    typeof optionsOrUseWebKit !== 'object' ||
    optionsOrUseWebKit === null ||
    Array.isArray(optionsOrUseWebKit)
  ) {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie store options must be an object'
    );
  }

  switch (optionsOrUseWebKit.iosCookieStore) {
    case undefined:
    case 'foundation':
      return false;
    case 'webKit':
      return true;
    default:
      throw createCookieManagerError(
        'invalid_cookie',
        'iosCookieStore must be "foundation" or "webKit"'
      );
  }
};

const withIOSCookieStore = <Result,>(
  optionsOrUseWebKit: IOSCookieStoreSelection,
  operation: (
    useWebKit: boolean,
    profile: string | undefined
  ) => Promise<Result>
): Promise<Result> => {
  try {
    return operation(
      normalizeIOSCookieStore(optionsOrUseWebKit),
      normalizeAndroidProfile(optionsOrUseWebKit)
    );
  } catch (error) {
    return Promise.reject(error);
  }
};

type IOSCookieStoreMethod<Result> = {
  (options?: IOSCookieStoreOptions): Promise<Result>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (useWebKit?: boolean): Promise<Result>;
};

type IOSCookieStoreURLMethod<Result> = {
  (url: string, options?: IOSCookieStoreOptions): Promise<Result>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (url: string, useWebKit?: boolean): Promise<Result>;
};

type GetCookieURLMethod<Result> = {
  (url: string, options?: GetCookieOptions): Promise<Result>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (url: string, useWebKit?: boolean): Promise<Result>;
};

type ClearByName = {
  (
    url: string,
    name: string,
    options?: IOSCookieStoreOptions
  ): Promise<boolean>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (url: string, name: string, useWebKit?: boolean): Promise<boolean>;
};

const COOKIE_FILTER_FIELDS: ReadonlySet<string> = new Set([
  'name',
  'domain',
  'path',
  'secure',
]);

const normalizeCookieFilter = (filter: CookieFilter): CookieFilter => {
  if (typeof filter !== 'object' || filter === null || Array.isArray(filter)) {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter must be an object'
    );
  }

  const unknownField = Object.keys(filter).find(
    (field) => !COOKIE_FILTER_FIELDS.has(field)
  );
  if (unknownField !== undefined) {
    throw createCookieManagerError(
      'invalid_cookie',
      `Unknown cookie filter field: ${unknownField}`
    );
  }

  if (
    filter.name === undefined &&
    filter.domain === undefined &&
    filter.path === undefined &&
    filter.secure === undefined
  ) {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter must contain at least one field'
    );
  }

  if (filter.name !== undefined && typeof filter.name !== 'string') {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter name must be a string'
    );
  }
  if (filter.domain !== undefined && typeof filter.domain !== 'string') {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter domain must be a string'
    );
  }
  if (filter.path !== undefined && typeof filter.path !== 'string') {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter path must be a string'
    );
  }
  if (filter.secure !== undefined && typeof filter.secure !== 'boolean') {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter secure must be a boolean'
    );
  }

  if (filter.name === '') {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter name must not be empty'
    );
  }
  if (filter.domain === '') {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter domain must not be empty'
    );
  }
  if (filter.path !== undefined && !filter.path.startsWith('/')) {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter path must start with "/"'
    );
  }

  return filter;
};

type SetCookie = {
  (url: string, cookie: Cookie, options?: SetCookieOptions): Promise<boolean>;
  /**
   * @deprecated Use the options overload, for example
   * `set(url, cookie, { iosCookieStore: 'webKit' })`.
   */
  (url: string, cookie: Cookie, useWebKit?: boolean): Promise<boolean>;
};

const set: SetCookie = (
  url: string,
  cookie: Cookie,
  optionsOrUseWebKit?: SetCookieOptions | boolean
): Promise<boolean> => {
  const options =
    typeof optionsOrUseWebKit === 'object' && optionsOrUseWebKit !== null
      ? optionsOrUseWebKit
      : undefined;
  const validate = options?.validate ?? true;
  let useWebKit: boolean;
  let profile: string | undefined;

  try {
    useWebKit = normalizeIOSCookieStore(optionsOrUseWebKit);
    profile = normalizeAndroidProfile(optionsOrUseWebKit);
  } catch (error) {
    return Promise.reject(error);
  }

  if (typeof validate !== 'boolean') {
    return Promise.reject(
      createCookieManagerError('invalid_cookie', 'validate must be a boolean')
    );
  }

  if (validate) {
    if (typeof cookie !== 'object' || cookie === null) {
      return Promise.reject(
        createCookieManagerError('invalid_cookie', 'cookie must be an object')
      );
    }

    const unknownField = Object.keys(cookie).find(
      (field) => !COOKIE_FIELDS.has(field)
    );
    if (unknownField !== undefined) {
      return Promise.reject(
        createCookieManagerError(
          'invalid_cookie',
          `Unknown structured cookie field: ${unknownField}`
        )
      );
    }
  }

  return CookieManagerNative.setCookie(
    url,
    cookie,
    useWebKit,
    validate,
    profile
  );
};

const getAll: IOSCookieStoreMethod<Cookies> = (optionsOrUseWebKit) =>
  withIOSCookieStore(optionsOrUseWebKit, (useWebKit) =>
    CookieManagerNative.getAll(useWebKit)
  );

const getAllAsArray: IOSCookieStoreMethod<ReadonlyArray<Cookie>> = (
  optionsOrUseWebKit
) =>
  withIOSCookieStore(optionsOrUseWebKit, (useWebKit) =>
    CookieManagerNative.getAllAsArray(useWebKit)
  );

const clearAll: IOSCookieStoreMethod<boolean> = (optionsOrUseWebKit) =>
  withIOSCookieStore(optionsOrUseWebKit, (useWebKit, profile) =>
    CookieManagerNative.clearAll(useWebKit, profile)
  );

const normalizeGetCookieOptions = (
  optionsOrUseWebKit: GetCookieOptions | boolean | undefined
): { useWebKit: boolean; matchURL: boolean } => {
  const useWebKit = normalizeIOSCookieStore(optionsOrUseWebKit);

  if (
    typeof optionsOrUseWebKit === 'object' &&
    optionsOrUseWebKit !== null &&
    !Array.isArray(optionsOrUseWebKit) &&
    optionsOrUseWebKit.match !== undefined &&
    optionsOrUseWebKit.match !== 'url'
  ) {
    throw createCookieManagerError('invalid_cookie', 'match must be "url"');
  }

  return {
    useWebKit,
    matchURL:
      typeof optionsOrUseWebKit === 'object' &&
      optionsOrUseWebKit !== null &&
      !Array.isArray(optionsOrUseWebKit)
        ? optionsOrUseWebKit.match === 'url'
        : false,
  };
};

const withGetCookieOptions = <Result,>(
  optionsOrUseWebKit: GetCookieOptions | boolean | undefined,
  operation: (
    useWebKit: boolean,
    matchURL: boolean,
    profile: string | undefined
  ) => Promise<Result>
): Promise<Result> => {
  try {
    const { useWebKit, matchURL } =
      normalizeGetCookieOptions(optionsOrUseWebKit);
    return operation(
      useWebKit,
      matchURL,
      normalizeAndroidProfile(optionsOrUseWebKit)
    );
  } catch (error) {
    return Promise.reject(error);
  }
};

const get: GetCookieURLMethod<Cookies> = (url, optionsOrUseWebKit) =>
  withGetCookieOptions(optionsOrUseWebKit, (useWebKit, matchURL, profile) =>
    CookieManagerNative.getCookies(url, useWebKit, matchURL, profile)
  );

const getAsArray: GetCookieURLMethod<ReadonlyArray<Cookie>> = (
  url,
  optionsOrUseWebKit
) =>
  withGetCookieOptions(optionsOrUseWebKit, (useWebKit, matchURL, profile) =>
    CookieManagerNative.getAsArray(url, useWebKit, matchURL, profile)
  );

const getCookieHeader: IOSCookieStoreURLMethod<string> = (
  url,
  optionsOrUseWebKit
) =>
  withIOSCookieStore(optionsOrUseWebKit, (useWebKit, profile) =>
    CookieManagerNative.getCookieHeader(url, useWebKit, profile)
  );

const clearByName: ClearByName = (url, name, optionsOrUseWebKit) =>
  withIOSCookieStore(optionsOrUseWebKit, (useWebKit, profile) =>
    CookieManagerNative.clearByName(url, name, useWebKit, profile)
  );

const clearCookies = (
  url: string,
  filter: CookieFilter,
  options?: IOSCookieStoreOptions | boolean
): Promise<void> => {
  try {
    const normalizedFilter = normalizeCookieFilter(filter);
    return withIOSCookieStore(options, (useWebKit, profile) =>
      CookieManagerNative.clearCookies(
        url,
        normalizedFilter,
        useWebKit,
        profile
      )
    );
  } catch (error) {
    return Promise.reject(error);
  }
};

const CookieManager = {
  addCookieChangeListener,
  getAll,
  getAllAsArray,
  clearAll,
  clearAllStores: () => CookieManagerNative.clearAllStores(),
  get,
  getAsArray,
  getCookieHeader,
  set,
  clearByName,
  /**
   * Removes every cookie matching the supplied filter in the selected store.
   *
   * A field that is not provided does not restrict the search. For example,
   * `{ domain: 'example.com' }` does not restrict cookie names or paths.
   * At least one filter field must be provided; an empty filter is rejected.
   *
   * On iOS, the filter searches the entire selected store across domains,
   * independently of the URL's host and path. Android only searches cookies
   * applicable to `url`: other domains and non-matching paths remain untouched.
   * For example, to remove cookies with `path: '/account'` on Android, pass
   * `https://example.com/account`, not `https://example.com/`.
   *
   * @param url Valid URL. Android uses its host, path, and scheme to find
   * candidates; iOS validates it but searches the entire selected store.
   * @param filter Fields that must all match: `name`, `domain`, `path`, and
   * `secure`. Omitted fields do not restrict the search. `secure: false`
   * matches cookies without the Secure attribute.
   * @param options Selects the iOS store with `iosCookieStore` (default:
   * Foundation) or the Android WebView store with `profile` (default:
   * the default profile). The URL does not select a profile.
   * @returns Resolves after matching cookies are removed and Android changes
   * are flushed to persistent storage. Also resolves when no cookies match.
   * @throws The Promise rejects with `invalid_url`, `invalid_cookie`,
   * `not_supported`, or `storage_error`. Android requires GET_COOKIE_INFO
   * support from the installed WebView provider.
   */
  clearCookies,
  flush: (options: AndroidProfileOptions = {}) => {
    try {
      const profile = normalizeAndroidProfile(options);
      return Platform.OS === 'android'
        ? CookieManagerNative.flush(profile)
        : Promise.resolve();
    } catch (error) {
      return Promise.reject(error);
    }
  },
  removeSessionCookies,
  setFromResponse: (
    url: string,
    cookie: string,
    options: AndroidProfileOptions = {}
  ) => {
    try {
      return CookieManagerNative.setFromResponse(
        url,
        cookie,
        normalizeAndroidProfile(options)
      );
    } catch (error) {
      return Promise.reject(error);
    }
  },
  deleteProfile: (profile: string) =>
    CookieManagerNative.deleteProfile(profile),
  deleteAllProfiles: () => CookieManagerNative.deleteAllProfiles(),
  /**
   * @deprecated Retained for compatibility. For default-store flows, make the
   * request with your HTTP client, then read cookies with `get()`.
   *
   * Standard Fetch/Axios do not use named Android profiles; those require
   * profile-aware networking integration. This method performs its own GET
   * using the selected Android profile (Foundation on iOS), follows redirects,
   * and returns final-response cookies only, without body/status or custom
   * method, headers, timeout, or cancellation. Calling it after another
   * request makes a second request; it does not bind that request to a profile.
   */
  getFromResponse: (url: string, options: AndroidProfileOptions = {}) => {
    try {
      return CookieManagerNative.getFromResponse(
        url,
        normalizeAndroidProfile(options)
      );
    } catch (error) {
      return Promise.reject(error);
    }
  },
};

export type {
  Cookie,
  CookieChangeEvent,
  CookieManagerError,
  CookieManagerErrorCode,
  CookieSameSite,
  Cookies,
  DeleteAllProfilesResult,
  IOSCookieStore,
  ProfileDeletionFailure,
};
export { isCookieManagerError };
export default CookieManager;
