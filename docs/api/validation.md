[Documentation](../README.md) / API reference

# Validation

## Structured writes

[set](methods.md#set) validates one [Cookie](types.md#cookie). [setMany](methods.md#setmany) prepares the entire array before the first write. A malformed later item prevents every write. If storage fails after a valid batch starts, earlier items can remain. Branch on the [error code](errors.md), even when the diagnostic includes an index or name.

| Field | Rule |
| --- | --- |
| `name` | Non-empty portable cookie name. Use ASCII letters, digits or token punctuation. Avoid a leading `$`, spaces, `=` and `;`. |
| `value` | String. An empty string is valid. ASCII control characters and literal semicolons are rejected. |
| `domain` | When provided, must match the URL host or a parent domain. Unrelated domains reject with `domain_mismatch`. |
| `path` | A non-empty path starts with `/`. |
| `expires` | Use an ISO 8601 timestamp with a time zone, for example `2032-06-09T10:18:14.000Z`. |
| `maxAge` | Whole seconds within the JavaScript safe integer range. Takes precedence over `expires`. |
| `secure`, `httpOnly` | Booleans. |
| `sameSite` | `'lax'`, `'strict'` or `'none'`. The last requires `secure: true`. |

Ordinary printable values can contain spaces, Unicode, quotes, commas, backslashes and `=`. The library does not implicitly encode values. Native stores can impose additional restrictions. A literal semicolon can change the meaning of a WebView header even inside quotes. If a value needs one, agree on an encoding with the server.

## Migrating v6 input

A backend may return a date such as `2032-06-09 10:18:14 UTC` that v6 treated as a session cookie. Prefer fixing the producer. To diagnose a known compatibility issue during migration, v7 temporarily supports the deprecated `validate: false` option.

```ts
const legacyCookie = {
  name: 'theme',
  value: 'dark',
  expires: '2032-06-09 10:18:14 UTC',
};
await CookieManager.set(url, legacyCookie, { validate: false });
```

Structural safeguards still reject control characters and delimiters that could alter the cookie. Do not automatically retry every rejection with validation disabled. Remove the option after migration. It is scheduled for removal in the next major version.

## Raw headers

[setFromResponse](methods.md#setfromresponse) accepts a single raw `Set-Cookie` value. Empty headers and headers containing CR, LF or NUL reject. Semicolons separate actual attributes. For multiple headers, [import them individually](../guides/networking.md#import-a-set-cookie-response-header).

## Filters

Provide at least one known field of [CookieFilter](types.md#cookiefilter). Empty names and domains, paths without a leading slash, non-boolean flags and unknown fields reject with `invalid_cookie`. A boolean `false` counts as a supplied field. Omit an optional filter to apply no extra restriction.

## Related documentation

- [Cookie types](types.md#cookie)
- [Migration](../guides/migration.md)
- [Error handling](errors.md)
