/** Stable error codes returned by CookieManager operations. */
export type CookieManagerErrorCode =
  | 'invalid_url'
  | 'invalid_cookie'
  | 'domain_mismatch'
  | 'not_supported'
  | 'storage_error'
  | 'network_error';

/** A cookie operation error with a code for programmatic handling. */
export type CookieManagerError = Error & {
  /** Stable identifier for handling failures independently of the message. */
  readonly code: CookieManagerErrorCode;
};

const COOKIE_MANAGER_ERROR_CODES: ReadonlySet<string> = new Set([
  'invalid_url',
  'invalid_cookie',
  'domain_mismatch',
  'not_supported',
  'storage_error',
  'network_error',
]);

/**
 * Identifies errors by their recognized cookie-manager code and message.
 * @param error A value caught from an operation, or any unknown value.
 * @returns `true` when the value has a recognized code and a string message.
 */
export const isCookieManagerError = (
  error: unknown
): error is CookieManagerError =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  typeof error.code === 'string' &&
  COOKIE_MANAGER_ERROR_CODES.has(error.code) &&
  'message' in error &&
  typeof error.message === 'string';

export const createCookieManagerError = (
  code: CookieManagerErrorCode,
  message: string
): CookieManagerError => Object.assign(new Error(message), { code });
