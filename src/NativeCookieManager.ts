import {
  TurboModuleRegistry,
  type CodegenTypes,
  type TurboModule,
} from 'react-native';

export type CookieSameSite = 'lax' | 'strict' | 'none';

export type Cookie = {
  name: string;
  value: string;
  path?: string;
  domain?: string;
  version?: string;
  expires?: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: CookieSameSite;
  maxAge?: number;
};

export type Cookies = Record<string, Cookie>;

export type IOSCookieStore = 'foundation' | 'webKit';

export type CookieChangeEvent = {
  iosCookieStore: IOSCookieStore;
};

export type ProfileDeletionFailure = {
  profile: string;
  code: string;
  message: string;
};

export type DeleteAllProfilesResult = {
  deleted: ReadonlyArray<string>;
  failed: ReadonlyArray<ProfileDeletionFailure>;
};

export type CookieFilter = {
  /** Match the exact cookie name when provided. */
  name?: string;
  /** Match the stored cookie domain when provided. */
  domain?: string;
  /** Match the stored cookie path when provided. */
  path?: string;
  /** Match the cookie's `Secure` attribute when provided. */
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
