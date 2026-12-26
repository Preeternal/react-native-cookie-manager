[Documentation](../README.md) / Guides

# Troubleshooting

## The native module is missing

1. Confirm the app uses the New Architecture and the installed package version matches the native binary.
2. Rebuild after adding or updating the library. CocoaPods users should run `bundle exec pod install` in `ios/`. SwiftPM users should [refresh the integration](installation.md#swift-package-manager).
3. In Expo, install a [development build](../platforms/expo.md) containing this module. A JS reload alone cannot add it.

## AndroidX WebKit version errors

For a build failure, check the [Gradle version settings](../platforms/android.md#androidx-webkit) or [Expo prebuild option](../platforms/expo.md#android-webkit-override). If the app builds but a profile operation throws `not_supported`, check the [installed WebView provider](../platforms/android.md#provider-capabilities).

## A cookie is missing

Read the exact HTTPS request URL with its path, using the same store or profile as the write. This example reads the default store and extracts only metadata for diagnostics.

```ts
const rows = await CookieManager.getAsArray(url, {
  match: 'url',
  filter: { name: 'session' },
});
const scopes = rows.map(({ domain, path, secure }) => ({
  domain,
  path,
  secure,
}));
```

- Empty list? Check expiry, the scheme for Secure cookies, domain scope and the selected store. A misspelled Android profile can create a new empty store.
- Multiple entries? [Filter by domain and path](filtering-and-deletion.md) before using `get()`.
- Missing attributes? Check [Android provider capabilities](../platforms/android.md#provider-capabilities). A fallback read can only establish names and values.
- A native read returns HttpOnly values to JavaScript. Browser scripts cannot inspect those values through `document.cookie`. Keep values out of diagnostic output.

## The WebView opens the login page

Check the [first request](webview.md#first-authenticated-request). Wait for the write or copy, check its result, then mount the WebView. On iOS, confirm the WebView uses the default persistent data store. On Android, check the bound profile, provider support and `incognito`. If a header looks right but the request still fails, inspect the server response and the WebView's SameSite, partition and third-party context.

## The operation fails

| Symptom | Check |
| --- | --- |
| `invalid_cookie` | [Validation](../api/validation.md), empty filters, identical copy endpoints or mixed filter locations |
| `domain_mismatch` | Compare the URL host with the cookie domain. An unrelated site cannot set it. |
| `not_supported` | [Platform matrix](../README.md#platforms) and the installed Android provider |
| WebKit timeout | [Read the store again](../platforms/ios.md#cold-start) before retrying. A native callback can arrive later. |
| Android profile deletion refused | Unmount every associated WebView and [retry after a cold launch](../platforms/android.md#delete-profiles). |

## A session comes back after logout

Check for a second copy in Foundation, WebKit or another profile. Disable automatic sharing during logout. A session cookie may survive an Android restart. Review the [cleanup scopes](filtering-and-deletion.md#choose-the-smallest-cleanup) and terminate the server session.

## Related documentation

- [Error codes](../api/errors.md)
- [Persistence](persistence.md)
- [WebView integration](webview.md)
