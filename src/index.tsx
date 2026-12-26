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
import {
  copyRoute,
  type CookieCopyOptions,
  type CookieCopyResult,
} from './copyOptions';
export type {
  AndroidNamedCookieStore,
  AndroidCookieCopyOptions,
  IOSCookieCopyOptions,
  CookieCopyOptions,
  CookieCopyResult,
} from './copyOptions';

/** Selects the native cookie store and, on Android, the WebView profile. */
export type IOSCookieStoreOptions = {
  /** iOS store. Defaults to `foundation`. `webKit` selects the default persistent WebKit store. Android ignores this option. */
  iosCookieStore?: IOSCookieStore;
  /** Android WebView profile name. Omission or `''` selects the default. Access creates a missing named profile, including on reads. */
  profile?: string;
};

/** Selects only the Android WebView profile. */
export type AndroidProfileOptions = Pick<IOSCookieStoreOptions, 'profile'>;

/** Options shared by the cookie-reading methods. */
export type CookieReadOptions = IOSCookieStoreOptions & {
  /**
   * Restricts the result after the method's normal URL/store selection.
   * Use `hostOnly: true` to exclude cookies shared with subdomains.
   * All supplied fields must match. See `CookieFilter` for provider requirements.
   */
  filter?: CookieFilter;
};

export type { CookieFilter };

/** Store selection, URL matching and filtering for get() and getAsArray(). */
export type GetCookieOptions = IOSCookieStoreOptions & {
  /**
   * Specialized iOS WebKit mode: match cookies against the complete URL,
   * including domain, path, Secure, and expiry rules. This changes the
   * legacy domain-only behavior of the iOS WebKit store. Foundation on iOS
   * and Android already match cookies by URL, so `match: 'url'` is usually
   * unnecessary there and does not change their results.
   */
  match?: 'url';
  /**
   * Further restricts the URL-selected result by exact cookie attributes.
   * Use `hostOnly: true` to exclude cookies shared with subdomains.
   * This is independent from `match: 'url'` and only narrows that result.
   * See `CookieFilter` for provider requirements.
   */
  filter?: CookieFilter;
};

/** Selects both iOS stores by default or one Android profile for session cleanup. */
export type RemoveSessionCookiesOptions = AndroidProfileOptions & {
  /** iOS store selection; defaults to both stores. */
  iosCookieStore?: IOSCookieStore | 'both';
};

/** Selects the iOS store(s) for `clearCookies()` or the Android WebView profile. */
export type ClearCookiesOptions = Omit<
  IOSCookieStoreOptions,
  'iosCookieStore'
> & {
  /** Defaults to Foundation on iOS. `both` selects Foundation and the default persistent WebKit store. Android ignores this field. */
  iosCookieStore?: IOSCookieStore | 'both';
};

/** Store selection and input validation for set() and setMany(). */
export type SetCookieOptions = IOSCookieStoreOptions & {
  /**
   * @deprecated This temporary v7 compatibility option will be removed in the
   * next major version. Validation is enabled by default; use `false` only
   * while migrating input that relied on native-store handling in v6.
   * Structural safety checks still apply when this is `false`.
   */
  validate?: boolean;
};

/** Receives the iOS store to reread after one or more cookie changes. */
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

type ClearCookiesStoreSelection = ClearCookiesOptions | boolean | undefined;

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

const normalizeClearCookiesStore = (
  optionsOrUseWebKit: ClearCookiesStoreSelection
): boolean | 'both' => {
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
    case 'both':
      return 'both';
    default:
      throw createCookieManagerError(
        'invalid_cookie',
        'iosCookieStore must be "foundation", "webKit", or "both"'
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

type ClearAllMethod = {
  /**
   * Clears cookies from one selected store or Android profile.
   * @param options Selects the iOS store or Android profile.
   * @returns On iOS, `true` on completion. On Android, whether any cookies were removed.
   */
  (options?: IOSCookieStoreOptions): Promise<boolean>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (useWebKit?: boolean): Promise<boolean>;
};

type GetAllMethod = {
  /**
   * Reads every cookie from the selected iOS store and applies `filter`.
   * Android rejects this method with `not_supported`.
   * @param options iOS store selection and optional filter.
   * @returns Cookies keyed by name, or `{}` when none match.
   */
  (options?: CookieReadOptions): Promise<Cookies>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (useWebKit?: boolean): Promise<Cookies>;
};

type GetAllAsArrayMethod = {
  /**
   * Reads every cookie from the selected iOS store without collapsing names.
   * The filter is applied before the array is returned. Android rejects this
   * method with `not_supported`.
   * @param options iOS store selection and optional filter.
   * @returns An array preserving same-name variants, or `[]` when none match.
   */
  (options?: CookieReadOptions): Promise<ReadonlyArray<Cookie>>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (useWebKit?: boolean): Promise<ReadonlyArray<Cookie>>;
};

type GetCookieMethod = {
  /**
   * Reads cookies selected by the URL and store/profile options. `filter` is
   * applied after URL selection and before same-name cookies are collapsed.
   * @param url URL used by the selected native store.
   * @param options Store/profile selection, optional `match: 'url'`, and filter.
   * @returns Cookies keyed by name, or `{}` when none match.
   */
  (url: string, options?: GetCookieOptions): Promise<Cookies>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (url: string, useWebKit?: boolean): Promise<Cookies>;
};

type GetAsArrayMethod = {
  /**
   * Reads URL-selected cookies without collapsing same-name variants. The
   * filter is applied before the array is returned.
   * @param url URL used by the selected native store.
   * @param options Store/profile selection, optional `match: 'url'`, and filter.
   * @returns An array preserving same-name variants, or `[]` when none match.
   */
  (url: string, options?: GetCookieOptions): Promise<ReadonlyArray<Cookie>>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (url: string, useWebKit?: boolean): Promise<ReadonlyArray<Cookie>>;
};

type GetCookieHeaderMethod = {
  /**
   * Returns URL-selected cookies as a `Cookie` request-header value. Filtering
   * happens before the header is assembled, so duplicate names are preserved.
   * For WebKit, a URL alone cannot reproduce the `SameSite`, partition, or
   * third-party context of a request made inside a WebView.
   * @param url URL whose applicable cookies should be read.
   * @param options Store/profile selection and optional filter.
   * @returns A `Cookie` header value, or `''` when no cookies match.
   */
  (url: string, options?: CookieReadOptions): Promise<string>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (url: string, useWebKit?: boolean): Promise<string>;
};

type ClearByName = {
  /**
   * Removes same-name cookies across paths on iOS and within the URL's scope on Android.
   * @param url Provides the host on iOS and the request scope on Android.
   * @param name Exact cookie name.
   * @param options Store/profile selection.
   * @returns `true` when matching cookies were removed, or `false` when none matched.
   */
  (
    url: string,
    name: string,
    options?: IOSCookieStoreOptions
  ): Promise<boolean>;
  /** @deprecated Use `{ iosCookieStore: 'webKit' }` instead of `true`. */
  (url: string, name: string, useWebKit?: boolean): Promise<boolean>;
};

type ClearCookiesMethod = {
  /**
   * Removes every cookie matching the supplied filter. On iOS, passing
   * `{ name: 'session' }` removes cookies named `session` for every site in
   * the selected store, even if the URL points to example.com. Add
   * `domain: 'example.com'` to limit deletion to that stored domain.
   * With `iosCookieStore: 'both'`, iOS applies
   * the same filter to Foundation and the default persistent WebKit store
   * and waits for both operations. If either fails, the Promise rejects with
   * a native error. Cookies already removed from either store stay removed.
   *
   * Android searches only cookies applicable to `url` and runs one operation
   * in the selected profile, including when `'both'` is passed.
   *
   * @param url A valid URL. Android uses its host, path, and scheme to find
   * candidates. On iOS, the URL is validated but does not limit the search.
   * @param filter All supplied fields must match. Supply at least one of
   * `name`, `domain`, `hostOnly`, `path`, or `secure`. For example,
   * `{ domain: 'example.com', hostOnly: true }` removes only cookies limited
   * to example.com.
   * @param options iOS store selection (defaults to Foundation) or Android
   * profile selection (defaults to the default profile). For legacy boolean
   * calls, `true` selects WebKit and `false` selects Foundation on iOS.
   * @returns Resolves without a value, including when no cookies match.
   * Android flushes any removals before resolving.
   * @throws The Promise rejects with `invalid_url`, `invalid_cookie` (including
   * an empty filter), `not_supported`, or `storage_error`. Android requires
   * `GET_COOKIE_INFO` support from the installed WebView provider.
   */
  (
    url: string,
    filter: CookieFilter,
    options?: ClearCookiesOptions | boolean
  ): Promise<void>;
};

const COOKIE_FILTER_FIELDS: ReadonlySet<string> = new Set([
  'name',
  'domain',
  'path',
  'secure',
  'hostOnly',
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
    filter.hostOnly === undefined &&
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

  if (filter.hostOnly !== undefined && typeof filter.hostOnly !== 'boolean') {
    throw createCookieManagerError(
      'invalid_cookie',
      'Cookie filter hostOnly must be a boolean'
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

const normalizeOptionalCookieFilter = (
  optionsOrUseWebKit: unknown
): CookieFilter | undefined => {
  if (
    typeof optionsOrUseWebKit !== 'object' ||
    optionsOrUseWebKit === null ||
    Array.isArray(optionsOrUseWebKit)
  ) {
    return undefined;
  }

  const filter = (optionsOrUseWebKit as { filter?: unknown }).filter;
  return filter === undefined
    ? undefined
    : normalizeCookieFilter(filter as CookieFilter);
};

type SetCookie = {
  /**
   * Validates and stores one structured cookie.
   * @param url URL whose host provides the cookie context.
   * @param cookie Cookie name, value, scope, and attributes.
   * @param options Store/profile selection and optional migration validation mode.
   * @returns On iOS, `true` after native completion. On Android, the provider's acceptance result after flushing.
   */
  (url: string, cookie: Cookie, options?: SetCookieOptions): Promise<boolean>;
  /**
   * @deprecated Use the options overload, for example
   * `set(url, cookie, { iosCookieStore: 'webKit' })`.
   */
  (url: string, cookie: Cookie, useWebKit?: boolean): Promise<boolean>;
};

type SetManyCookie = {
  /**
   * Validates and stores a batch of structured cookies in input order.
   * Validation completes before the first native write. If a write fails
   * after another item was accepted, the native store may be partially
   * updated and the rejected error identifies the failing item when known.
   * @param url URL whose host provides the cookie context.
   * @param cookies Cookie name, value, scope, and attributes for each item.
   * @param options Store/profile selection and optional migration validation mode.
   * @returns `true` after native completion, or without writing for an empty batch.
   */
  (
    url: string,
    cookies: ReadonlyArray<Cookie>,
    options?: SetCookieOptions
  ): Promise<boolean>;
  /**
   * @deprecated Use the options overload, for example
   * `setMany(url, cookies, { iosCookieStore: 'webKit' })`.
   */
  (
    url: string,
    cookies: ReadonlyArray<Cookie>,
    useWebKit?: boolean
  ): Promise<boolean>;
};

const validateStructuredCookieInput = (cookie: Cookie): void => {
  if (typeof cookie !== 'object' || cookie === null || Array.isArray(cookie)) {
    throw createCookieManagerError(
      'invalid_cookie',
      'cookie must be an object'
    );
  }

  const unknownField = Object.keys(cookie).find(
    (field) => !COOKIE_FIELDS.has(field)
  );
  if (unknownField !== undefined) {
    throw createCookieManagerError(
      'invalid_cookie',
      `Unknown structured cookie field: ${unknownField}`
    );
  }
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
    try {
      validateStructuredCookieInput(cookie);
    } catch (error) {
      return Promise.reject(error);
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

const setMany: SetManyCookie = (
  url,
  cookies,
  optionsOrUseWebKit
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

  if (!Array.isArray(cookies)) {
    return Promise.reject(
      createCookieManagerError('invalid_cookie', 'cookies must be an array')
    );
  }

  for (const [index, cookie] of cookies.entries()) {
    try {
      if (
        typeof cookie !== 'object' ||
        cookie === null ||
        Array.isArray(cookie)
      ) {
        throw new Error('cookie must be an object');
      }
      for (const field of ['name', 'value'] as const) {
        if (typeof cookie[field] !== 'string') {
          throw new Error(`Cookie ${field} must be a string`);
        }
      }
      for (const field of COOKIE_FIELDS) {
        if (field === 'name' || field === 'value') continue;
        const value = (cookie as Record<string, unknown>)[field];
        if (value === undefined || value === null) continue;
        const expected =
          field === 'secure' || field === 'httpOnly'
            ? 'boolean'
            : field === 'maxAge'
              ? 'number'
              : 'string';
        if (typeof value !== expected) {
          throw new Error(`Cookie ${field} must be a ${expected}`);
        }
      }
      if (validate) validateStructuredCookieInput(cookie);
    } catch (error) {
      const name =
        typeof cookie?.name === 'string' ? ` name '${cookie.name}'` : '';
      const detail = error instanceof Error ? error.message : String(error);
      return Promise.reject(
        createCookieManagerError(
          'invalid_cookie',
          `setMany failed at cookie index ${index}${name}: ${detail}`
        )
      );
    }
  }

  return CookieManagerNative.setMany(
    url,
    cookies,
    useWebKit,
    validate,
    profile
  );
};

const getAll: GetAllMethod = (optionsOrUseWebKit) => {
  try {
    const filter = normalizeOptionalCookieFilter(optionsOrUseWebKit);
    return withIOSCookieStore(optionsOrUseWebKit, (useWebKit) =>
      CookieManagerNative.getAll(useWebKit, filter ?? {})
    );
  } catch (error) {
    return Promise.reject(error);
  }
};

const getAllAsArray: GetAllAsArrayMethod = (optionsOrUseWebKit) => {
  try {
    const filter = normalizeOptionalCookieFilter(optionsOrUseWebKit);
    return withIOSCookieStore(optionsOrUseWebKit, (useWebKit) =>
      CookieManagerNative.getAllAsArray(useWebKit, filter ?? {})
    );
  } catch (error) {
    return Promise.reject(error);
  }
};

const clearAll: ClearAllMethod = (optionsOrUseWebKit) =>
  withIOSCookieStore(optionsOrUseWebKit, (useWebKit, profile) =>
    CookieManagerNative.clearAll(useWebKit, profile)
  );

const normalizeGetCookieOptions = (
  optionsOrUseWebKit: GetCookieOptions | boolean | undefined
): { useWebKit: boolean; matchURL: boolean; filter?: CookieFilter } => {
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
    filter: normalizeOptionalCookieFilter(optionsOrUseWebKit),
  };
};

const withGetCookieOptions = <Result,>(
  optionsOrUseWebKit: GetCookieOptions | boolean | undefined,
  operation: (
    useWebKit: boolean,
    matchURL: boolean,
    profile: string | undefined,
    filter: CookieFilter | undefined
  ) => Promise<Result>
): Promise<Result> => {
  try {
    const { useWebKit, matchURL, filter } =
      normalizeGetCookieOptions(optionsOrUseWebKit);
    return operation(
      useWebKit,
      matchURL,
      normalizeAndroidProfile(optionsOrUseWebKit),
      filter
    );
  } catch (error) {
    return Promise.reject(error);
  }
};

const get: GetCookieMethod = (url, optionsOrUseWebKit) =>
  withGetCookieOptions(
    optionsOrUseWebKit,
    (useWebKit, matchURL, profile, filter) =>
      CookieManagerNative.getCookies(
        url,
        useWebKit,
        matchURL,
        profile,
        filter ?? {}
      )
  );

const getAsArray: GetAsArrayMethod = (url, optionsOrUseWebKit) =>
  withGetCookieOptions(
    optionsOrUseWebKit,
    (useWebKit, matchURL, profile, filter) =>
      CookieManagerNative.getAsArray(
        url,
        useWebKit,
        matchURL,
        profile,
        filter ?? {}
      )
  );

const getCookieHeader: GetCookieHeaderMethod = (url, optionsOrUseWebKit) => {
  try {
    const filter = normalizeOptionalCookieFilter(optionsOrUseWebKit);
    return withIOSCookieStore(optionsOrUseWebKit, (useWebKit, profile) =>
      CookieManagerNative.getCookieHeader(url, useWebKit, profile, filter ?? {})
    );
  } catch (error) {
    return Promise.reject(error);
  }
};

const clearByName: ClearByName = (url, name, optionsOrUseWebKit) =>
  withIOSCookieStore(optionsOrUseWebKit, (useWebKit, profile) =>
    CookieManagerNative.clearByName(url, name, useWebKit, profile)
  );

const clearCookies: ClearCookiesMethod = (url, filter, options) => {
  try {
    const normalizedFilter = normalizeCookieFilter(filter);
    const store = normalizeClearCookiesStore(options);
    const profile = normalizeAndroidProfile(options);

    if (store !== 'both' || Platform.OS !== 'ios') {
      return CookieManagerNative.clearCookies(
        url,
        normalizedFilter,
        store === 'both' ? false : store,
        profile
      );
    }

    const clearStore = async (useWebKit: boolean) =>
      CookieManagerNative.clearCookies(
        url,
        normalizedFilter,
        useWebKit,
        profile
      );

    return Promise.allSettled([clearStore(false), clearStore(true)]).then(
      (results) => {
        const failure = results.find((result) => result.status === 'rejected');
        if (failure?.status === 'rejected') {
          throw failure.reason;
        }
      }
    );
  } catch (error) {
    return Promise.reject(error);
  }
};

const CookieManager = {
  /**
   * Subscribes to invalidation events from Foundation and the default iOS
   * WebKit store. The event is a signal to reread; it contains no cookie
   * delta.
   * @param listener Callback invoked with the changed iOS store.
   * @returns A subscription. Call `remove()` to unsubscribe.
   * @throws `not_supported` synchronously on Android.
   */
  addCookieChangeListener,
  /**
   * Reads cookies selected by the URL and store/profile options.
   * `filter` is applied after normal URL selection and all supplied fields
   * must match. Cookies with the same name collapse to the last returned item.
   * @param url URL used by the selected native store.
   * @param options Store/profile selection, optional `match: 'url'`, and filter.
   * @returns Cookies keyed by name, or `{}` when none match.
   */
  get,
  /**
   * Reads URL-selected cookies without collapsing same-name domain/path
   * variants. `filter` is applied before the array is returned.
   * @param url URL used by the selected native store.
   * @param options Store/profile selection, optional `match: 'url'`, and filter.
   * @returns An array preserving same-name variants, or `[]` when none match.
   */
  getAsArray,
  /**
   * Returns the URL-selected cookies as a `Cookie` request-header value.
   * Filtering happens before the header is assembled, so duplicate names are
   * preserved. Android attribute filters require `GET_COOKIE_INFO` support;
   * name-only filters also work with legacy providers.
   * @param url URL whose applicable cookies should be read.
   * @param options Store/profile selection and optional filter.
   * @returns A `Cookie` header value, or `''` when no cookies match.
   */
  getCookieHeader,
  /**
   * Reads every cookie from the selected iOS store, then applies `filter`.
   * Android rejects this method with `not_supported`.
   * @param options iOS store selection and optional filter.
   * @returns Cookies keyed by name, or `{}` when none match.
   */
  getAll,
  /**
   * Reads every cookie from the selected iOS store without collapsing names.
   * The filter is applied before the array is returned. Android rejects this
   * method with `not_supported`.
   * @param options iOS store selection and optional filter.
   * @returns An array preserving same-name variants, or `[]` when none match.
   */
  getAllAsArray,
  /**
   * Removes all cookies from one selected store or Android profile.
   * @param options Selects iOS Foundation/WebKit or an Android profile.
   * @returns On iOS, `true` on completion. On Android, whether any cookies were removed.
   */
  clearAll,
  /**
   * Removes cookies from all accessible stores and Android profiles. Profile
   * definitions and other profile data are preserved.
   * @returns `true` after clearing all targeted stores, even when they were empty.
   */
  clearAllStores: () => CookieManagerNative.clearAllStores(),
  /**
   * Validates and stores one structured cookie.
   * @param url URL whose host provides the cookie context.
   * @param cookie Cookie name, value, scope, and attributes.
   * @param options Store/profile selection and optional migration validation mode.
   * @returns On iOS, `true` after native completion. On Android, the provider's acceptance result after flushing.
   */
  set,
  /**
   * Validates and stores multiple structured cookies in input order. The
   * complete batch is validated before the first write; a later native
   * failure may leave earlier cookies stored and includes its index/name when
   * available.
   * @param url URL whose host provides the cookie context.
   * @param cookies Cookie name, value, scope, and attributes for each item.
   * @param options Store/profile selection and optional migration validation mode.
   * @returns `true` after native completion, or without writing for an empty batch.
   */
  setMany,
  /**
   * Copies URL-matching cookies once, entirely in native code. The source
   * remains intact. Matching destination cookies are replaced. Missing
   * source cookies never trigger deletions.
   *
   * @param url HTTP(S) URL used to select cookies by host, path and Secure.
   * @param options Supply ios, android or both. Use either a top-level
   * `filter` for all configured platforms or separate `ios.filter` and
   * `android.filter` fields. With only `ios.filter`, a configured Android
   * route copies all URL matches, including HttpOnly cookies.
   * Android requires MULTI_PROFILE and GET_COOKIE_INFO. Named profiles are
   * created on first access. Copying to 'default' affects RN networking.
   * iOS uses Foundation and the default persistent WebKit store.
   * @returns Completed writes, including replacements. No matching cookies
   * or no route for this platform resolves to `{ copied: 0 }`.
   * @throws `invalid_url` for invalid HTTP(S) URLs, `invalid_cookie` for invalid
   * routes or filters, `not_supported` for unsupported providers or detected
   * partitioned cookies. Avoid copying CHIPS because stores may omit partition
   * metadata. On `storage_error`, earlier writes may remain in the destination.
   * @example One shared filter
   * await CookieManager.copyCookies('https://example.com/account', {
   *   ios: { from: 'foundation', to: 'webKit' },
   *   android: { from: 'default', to: { profile: 'work' } },
   *   filter: { name: 'session', secure: true },
   * });
   * @example Different filters by platform
   * await CookieManager.copyCookies(url, {
   *   ios: {
   *     from: 'foundation',
   *     to: 'webKit',
   *     filter: { name: 'ios_session', secure: true },
   *   },
   *   android: {
   *     from: 'default',
   *     to: { profile: 'work' },
   *     filter: { name: 'android_session', secure: true },
   *   },
   * });
   */
  async copyCookies(
    url: string,
    options: CookieCopyOptions
  ): Promise<CookieCopyResult> {
    const route = copyRoute(options, Platform.OS, normalizeCookieFilter);
    if (!route) return { copied: 0 };
    if (typeof url !== 'string' || !/^https?:\/\/[^/?#\s]+/i.test(url)) {
      throw createCookieManagerError('invalid_url', 'Expected an HTTP(S) URL');
    }
    const copied = await CookieManagerNative.copyCookies(
      url,
      route.from,
      route.to,
      route.filter
    );
    return { copied };
  },

  /**
   * Removes same-name cookies across paths on iOS and within the URL's scope on Android.
   * Android requires `GET_COOKIE_INFO`. Use `clearCookies()` to narrow the match by cookie attributes.
   * @param url Provides the host on iOS and the request scope on Android.
   * @param name Exact cookie name.
   * @param options Store/profile selection.
   * @returns `true` when matching cookies were removed, or `false` when none matched.
   */
  clearByName,
  clearCookies,
  /**
   * Waits for Android cookie persistence for the selected profile. Mutations
   * already flush before resolving, so call this only after external native
   * changes. It is a no-op on iOS.
   * @param options Android profile selection.
   * @returns A completion Promise with no public result value.
   */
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
  /**
   * Removes session cookies while preserving persistent cookies. iOS selects
   * both stores by default; Android selects its default or named profile.
   * @param options Store/profile selection.
   * @returns `true` if at least one session cookie was removed, otherwise `false`.
   */
  removeSessionCookies,
  /**
   * Imports one raw `Set-Cookie` header into Foundation on iOS or the selected Android profile.
   * @param url URL providing the cookie's host context.
   * @param cookieHeader One complete `Set-Cookie` header value. Call once per header.
   * @param options Android profile selection.
   * @returns On iOS, `true` after processing the header. On Android, the provider's acceptance result after flushing.
   */
  setFromResponse: (
    url: string,
    cookieHeader: string,
    options: AndroidProfileOptions = {}
  ) => {
    try {
      return CookieManagerNative.setFromResponse(
        url,
        cookieHeader,
        normalizeAndroidProfile(options)
      );
    } catch (error) {
      return Promise.reject(error);
    }
  },
  /**
   * Deletes one named Android WebView profile and its profile-scoped data.
   * Unmount WebViews using the profile first. AndroidX can still reject deletion
   * if the profile is loaded in memory. iOS rejects as unsupported.
   * @param profile Non-empty Android WebView profile name.
   * @returns `true` if AndroidX accepted deletion, or `false` if the profile did not exist. Disk cleanup may continue asynchronously.
   */
  deleteProfile: (profile: string) =>
    CookieManagerNative.deleteProfile(profile),
  /**
   * Attempts to delete every named Android WebView profile and reports each
   * accepted or failed deletion separately. The default profile is preserved.
   * @returns Accepted profile names in `deleted` and per-profile failures in
   * `failed`. Both arrays are empty if there are no named profiles.
   * @throws The Promise rejects if profile deletion is unsupported or enumeration fails.
   */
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
   * Android rejects with `storage_error` on a refused or timed-out cookie write,
   * including during redirects. Already accepted cookies may remain stored.
   * @param url URL for the GET request.
   * @param options Android profile selection.
   * @returns Final-response cookies keyed by name, or `{}` when there are none.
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
