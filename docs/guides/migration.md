[Documentation](../README.md) / Guides

# Migration

## From @react-native-cookies/cookies

Remove the old native package using the same package manager you used to install it. For npm projects run `npm uninstall @react-native-cookies/cookies`, then [install this package](installation.md). Update imports in your app, tests and mocks.

```ts
import CookieManager from '@preeternal/react-native-cookie-manager';
```

Rebuild the app with only one cookie manager linked. Verify login, redirects, WebView navigation and logout in a development build before shipping.

When migrating an upstream app, also review the v7 changes below.

## From v6 to v7

| Check | Action |
| --- | --- |
| App still uses the legacy bridge | Stay on v6.x until the New Architecture is enabled. |
| Android build | Use JDK 17. Check WebKit overrides before upgrading to 7.1+. |
| Calls such as `get(url, true)` | Prefer `get(url, { iosCookieStore: 'webKit' })`. Positional selectors remain available throughout v7 where supported. |
| Old rejection codes | Narrow caught errors with [isCookieManagerError](../api/errors.md#iscookiemanagererror) and branch on the stable code. |
| Structured writes fail | Check [validation](../api/validation.md) first. Fix malformed paths, names, dates and delimiter characters at the source. |
| Multiple cookies with the same name | Keep `get()` for last-value lookup or switch to `getAsArray()` to preserve variants. |

Omitting the store or using the legacy `false` selector chooses Foundation on iOS. Android ignores the iOS selector. For example, replace a WebKit boolean with a named option and keep reads and writes in the same store.

```ts
const options = { iosCookieStore: 'webKit' } as const;
await CookieManager.set(url, { name: 'theme', value: 'dark' }, options);
const cookies = await CookieManager.get(url, options);
```

## From 7.0 to 7.1

- Raise AndroidX WebKit overrides below 1.9.0. The package now requests 1.18.0 by default.
- Review logout code. Android `clearAllStores()` also clears cookies in named profiles. Use `clearAll()` to limit cleanup to the default profile.
- For URL-specific WebKit reads, opt into `match: 'url'`. Unchanged calls retain domain-based selection.
- Starting in 7.1.1, `clearCookies()` accepts `iosCookieStore: 'both'`.

## Moving to 7.2

Rebuild before sending `hostOnly` to the native filter or calling `copyCookies()`. Omitting `hostOnly` preserves existing behavior. Android's deprecated `getFromResponse()` now rejects with `storage_error` when a redirect or final-response cookie write is refused or times out. Prefer your HTTP client and a separate store read.

## Related documentation

- [Release notes](../../CHANGELOG.md)
- [Store selection](cookie-stores.md)
- [Networking](networking.md)
