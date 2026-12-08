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
  setFromResponse(
    url: string,
    cookie: string,
    profile?: string
  ): Promise<boolean>;
  getCookies(
    url: string,
    useWebKit?: boolean,
    matchURL?: boolean,
    profile?: string
  ): Promise<Cookies>;
  getAsArray(
    url: string,
    useWebKit?: boolean,
    matchURL?: boolean,
    profile?: string
  ): Promise<ReadonlyArray<Cookie>>;
  getCookieHeader(
    url: string,
    useWebKit?: boolean,
    profile?: string
  ): Promise<string>;
  /**
   * @deprecated Make the request with `fetch`/Axios and then call `get()`.
   * The native name is retained for upstream API compatibility.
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
  getAll(useWebKit?: boolean): Promise<Cookies>;
  getAllAsArray(useWebKit?: boolean): Promise<ReadonlyArray<Cookie>>;
  clearByName(
    url: string,
    name: string,
    useWebKit?: boolean,
    profile?: string
  ): Promise<boolean>;
  deleteProfile(profile: string): Promise<boolean>;
  deleteAllProfiles(): Promise<DeleteAllProfilesResult>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('CookieManager');
