[Documentation](../README.md) / API reference

# Error handling

## isCookieManagerError

[JSDoc](jsdoc.md#iscookiemanagererror)

`isCookieManagerError(error: unknown): error is CookieManagerError`

Import this [type guard](../../src/errors.ts) by name. It narrows an unknown error to [CookieManagerError](types.md#cookiemanagererror) when its code is recognized and its message is a string.

```ts
import CookieManager, {
  isCookieManagerError,
} from '@preeternal/react-native-cookie-manager';

try {
  await CookieManager.set(url, { name: 'theme', value: 'dark' });
} catch (error) {
  if (!isCookieManagerError(error)) throw error;
  if (error.code === 'invalid_cookie') {
    console.warn('Check cookie input', error.code);
  }
  throw error;
}
```

## Stable codes

| Code              | Meaning                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `invalid_url`     | The supplied URL failed the parsing or host check required by that operation.                 |
| `invalid_cookie`  | Cookie input cannot be represented or accepted as a cookie.                                   |
| `domain_mismatch` | The cookie domain does not match the URL host or one of its parent domains.                   |
| `not_supported`   | The requested capability is unavailable on this platform or native provider.                  |
| `storage_error`   | The native cookie store could not complete a read, write, deletion, or persistence operation. |
| `network_error`   | The `getFromResponse()` request failed. No other method performs network I/O.                 |

Branch on [CookieManagerErrorCode](types.md#cookiemanagererrorcode). Messages and native causes can change. Log only safe context such as the operation and code. Never log values, raw headers, tokens or session identifiers.

## Recovery

- Correct invalid input or a mismatched domain before retrying. `copyCookies()` and `getFromResponse()` require HTTP(S). Other methods delegate URL acceptance to the platform.
- If a provider cannot isolate a profile, avoid silently switching to the default account.
- After a timeout or partial write, read the destination before retrying. WebKit may complete a timed-out operation later.
- A resolved `false` can mean a refused Android write, no matching cookies or a missing profile. Check the [method contract](methods.md).
- [addCookieChangeListener](methods.md#addcookiechangelistener) can throw synchronously. [deleteAllProfiles](methods.md#deleteallprofiles) reports individual failures in its result.

## Related documentation

- [Validation](validation.md)
- [Troubleshooting](../guides/troubleshooting.md)
- [iOS timeouts](../platforms/ios.md#cold-start)
