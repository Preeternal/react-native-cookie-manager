[Project README](../README.md) / Documentation

# React Native Cookie Manager

Start with [installation](guides/installation.md) and the [first cookie example](../README.md#quick-start). Updating an app? Read the [migration guide](guides/migration.md).

This documentation tracks the repository. `copyCookies()` and `hostOnly` were added for v7.2.0. Check the [changelog](../CHANGELOG.md) against the version installed in your app.

## Guides

| Task | Where to start |
| --- | --- |
| Choose where a session lives | [Cookie stores](guides/cookie-stores.md) |
| Read a server cookie or build a request header | [Networking](guides/networking.md) |
| Open an authenticated page or sign in inside a WebView | [WebView integration](guides/webview.md) |
| Update native UI or cached data when cookies change on iOS | [Change listeners](guides/change-listeners.md) |
| Transfer a session once without reading its value in JS | [Copying cookies](guides/copying-cookies.md) |
| Preserve duplicate names or sign out of one site | [Filtering and deletion](guides/filtering-and-deletion.md) |
| Control expiration and startup behavior | [Persistence](guides/persistence.md) |
| Diagnose missing cookies, rejected writes or build failures | [Troubleshooting](guides/troubleshooting.md) |

## API reference

- [Methods](api/methods.md) — signatures, results and examples for every operation
- [Types](api/types.md) — cookie attributes, filters, options and events
- [Published JSDoc](api/jsdoc.md) — exact declarations, overloads and editor comments
- [Validation](api/validation.md) — rules for structured writes and raw headers
- [Errors](api/errors.md) — stable codes and recovery

## Platforms

| Capability | [iOS](platforms/ios.md) | [Android](platforms/android.md) |
| --- | --- | --- |
| Default store | Foundation shared storage | Default WebView profile |
| [Read by URL](api/methods.md#get) and [write batches](api/methods.md#setmany) | Yes | Yes |
| [List the whole store](api/methods.md#getallasarray) | Yes | Unavailable |
| [Filter reads](guides/filtering-and-deletion.md) | All fields | Name only on older providers |
| [Selective deletion](api/methods.md#clearcookies) | Entire selected store searched | URL-visible cookies with `GET_COOKIE_INFO` |
| [Copy cookies](api/methods.md#copycookies) | Foundation ↔ default WebKit | Profiles with `MULTI_PROFILE` and `GET_COOKIE_INFO` |
| [Named profiles](platforms/android.md#profiles) | Unavailable | Requires `MULTI_PROFILE` |
| [Change notifications](platforms/ios.md#change-notifications) | Both stores | Unavailable |
| [Explicit flush](api/methods.md#flush) | No-op | Supported |

[Expo development builds](platforms/expo.md) use the same native stores and platform rules. Expo Go cannot load this native module.

## Examples

The [example app](../example/README.md) includes native smoke checks. Unless a snippet shows its own import, use the following setup and run awaited calls inside an async function.

```ts
import CookieManager from '@preeternal/react-native-cookie-manager';

const url = 'https://example.com/account';
```

Replace the example URL with the actual request URL, including its path. Avoid logging cookie values, authentication headers or session identifiers.
