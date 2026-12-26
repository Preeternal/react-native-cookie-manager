import {
  TurboModuleRegistry,
  type CodegenTypes,
  type TurboModule,
} from 'react-native';

/** SameSite policy. Writing `'none'` requires `secure: true`. */
export type CookieSameSite = 'lax' | 'strict' | 'none';

/** Cookie data for structured writes and reads. Read attributes depend on the native store. */
export type Cookie = {
  /** Cookie name. Required for writes. */
  name: string;
  /** Cookie value. An empty string is valid. Native reads can include HttpOnly values. */
  value: string;
  /** Cookie path. A non-empty path in a validated write starts with `/`. */
  path?: string;
  /** Cookie domain. A write defaults to the URL's host when omitted, which can still produce a domain cookie. */
  domain?: string;
  /** Legacy cookie version exposed by some native stores. */
  version?: string;
  /** Absolute expiry as an ISO 8601 string. Reads expose the stored expiry when available. */
  expires?: string;
  /** Secure attribute. Legacy Android reads may return `false` when it is unknown. */
  secure?: boolean;
  /** HttpOnly attribute. Legacy Android reads may return `false` when it is unknown. */
  httpOnly?: boolean;
  /** SameSite policy when the native store exposes it. */
  sameSite?: CookieSameSite;
  /** Relative lifetime in whole seconds for writes. Overrides `expires`; zero or negative expires the cookie. */
  maxAge?: number;
};

/** Cookies keyed by name. The last returned cookie for each name wins. */
export type Cookies = Record<string, Cookie>;

/** iOS Foundation store or default persistent WebKit store. */
export type IOSCookieStore = 'foundation' | 'webKit';

/** A store invalidation. Read the store again to obtain the current cookies. */
export type CookieChangeEvent = {
  /** The iOS store that changed. Notifications may be coalesced. */
  iosCookieStore: IOSCookieStore;
};

/** A per-profile failure from `deleteAllProfiles()`. */
export type ProfileDeletionFailure = {
  /** Name of the profile whose deletion failed. */
  profile: string;
  /** Error code for this deletion attempt. */
  code: string;
  /** Diagnostic message. */
  message: string;
};

/** Results of attempting to delete every named Android WebView profile. */
export type DeleteAllProfilesResult = {
  /** Profile names whose deletions AndroidX accepted. Disk cleanup may still be running. */
  deleted: ReadonlyArray<string>;
  /** Attempts that failed. The default profile is excluded from both arrays. */
  failed: ReadonlyArray<ProfileDeletionFailure>;
};

/**
 * Restricts reads, copies and cleanup to cookies matching all supplied fields.
 * At least one field is required. On Android, attribute filters require
 * `GET_COOKIE_INFO`; reads filtered by name alone also work without it.
 * Android cleanup requires `GET_COOKIE_INFO` for every filter.
 */
export type CookieFilter = {
  /** Match the exact cookie name when provided. */
  name?: string;
  /** Match the stored domain, ignoring case and one leading dot. Both host-only and domain cookies can match. */
  domain?: string;
  /**
   * Does the cookie apply only to its exact host?
   * For `domain: 'example.com'`, `true` selects cookies limited to example.com.
   * `false` selects cookies that also cover subdomains such as shop.example.com.
   * Omit to include both. On iOS, `clearCookies()` validates the URL but
   * searches the whole store. Add `domain` to limit which site is affected.
   */
  hostOnly?: boolean;
  /** Match the exact stored cookie path, which must start with `/`. */
  path?: string;
  /** Match the stored `Secure` attribute. `false` selects cookies without it. */
  secure?: boolean;
};

export interface Spec extends TurboModule {
  readonly onCookieChange: CodegenTypes.EventEmitter<CookieChangeEvent>;
  startCookieChangeObserving(): void;
  stopCookieChangeObserving(): void;
  setCookie(
    url: string,
    cookie: Cookie,
    useWebKit: boolean,
    validate: boolean,
    profile?: string
  ): Promise<boolean>;
  copyCookies(
    url: string,
    source: string,
    destination: string,
    filter: CookieFilter
  ): Promise<number>;
  setMany(
    url: string,
    cookies: ReadonlyArray<Cookie>,
    useWebKit: boolean,
    validate: boolean,
    profile?: string
  ): Promise<boolean>;
  setFromResponse(
    url: string,
    cookie: string,
    profile?: string
  ): Promise<boolean>;
  getCookies(
    url: string,
    useWebKit: boolean,
    matchURL: boolean,
    profile: string | undefined,
    filter: CookieFilter
  ): Promise<Cookies>;
  getAsArray(
    url: string,
    useWebKit: boolean,
    matchURL: boolean,
    profile: string | undefined,
    filter: CookieFilter
  ): Promise<ReadonlyArray<Cookie>>;
  getCookieHeader(
    url: string,
    useWebKit: boolean,
    profile: string | undefined,
    filter: CookieFilter
  ): Promise<string>;
  /**
   * @deprecated Retained for compatibility. For default-store flows, use your
   * HTTP client followed by `get()`. Standard Fetch/Axios do not use named
   * Android profiles; those require profile-aware networking integration.
   * This method makes its own GET and returns final-response cookies only.
   * Calling it after another request makes a second request.
   */
  getFromResponse(url: string, profile?: string): Promise<Cookies>;
  clearAll(useWebKit?: boolean, profile?: string): Promise<boolean>;
  clearAllStores(): Promise<boolean>;
  flush(profile?: string): Promise<void>;
  removeSessionCookies(
    iosClearFoundation: boolean,
    iosClearWebKit: boolean,
    profile?: string
  ): Promise<boolean>;
  getAll(useWebKit: boolean, filter: CookieFilter): Promise<Cookies>;
  getAllAsArray(
    useWebKit: boolean,
    filter: CookieFilter
  ): Promise<ReadonlyArray<Cookie>>;
  clearByName(
    url: string,
    name: string,
    useWebKit?: boolean,
    profile?: string
  ): Promise<boolean>;
  clearCookies(
    url: string,
    filter: CookieFilter,
    useWebKit: boolean,
    profile?: string
  ): Promise<void>;
  deleteProfile(profile: string): Promise<boolean>;
  deleteAllProfiles(): Promise<DeleteAllProfilesResult>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('CookieManager');
