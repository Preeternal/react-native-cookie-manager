[Documentation](../README.md) / Platforms

# Android

## Provider capabilities

The app compiles against AndroidX WebKit. The installed System WebView provider determines which features work at runtime. Updating a Gradle dependency alone cannot add a missing provider feature.

| Feature | What needs it | When unavailable |
| --- | --- | --- |
| `GET_COOKIE_INFO` | Attribute reads and filters, `clearByName()`, `clearCookies()` and `copyCookies()` | Basic reads and name-only read filters still work. Operations that need metadata reject with `not_supported`. |
| `MULTI_PROFILE` | Explicit named profiles, profile deletion and copying | CookieManager rejects explicit requests with `not_supported`. The default store remains available. |

Legacy reads expose names and values. Treat missing domain, path, expiry and SameSite as unknown. Boolean flags such as Secure and HttpOnly may be unreliable. Test against the WebView versions your users run.

## Profiles

Use `profile` with a `react-native-webview` version that supports `<WebView profile={name} />` on Android. CookieManager and the WebView must use the same name. The installed System WebView must support `MULTI_PROFILE`. An explicit profile request rejects with `not_supported` otherwise. A cookie-store operation on a named profile creates it if it does not yet exist, including on reads. Omitting `profile` or passing an empty string selects the default profile. iOS ignores the option.

Use named profiles for isolated WebView sessions, such as separate accounts inside WebViews. For a shared WebView + native networking cookie session, keep the default profile. Fetch/Axios use the default Android cookie store, including when called through TanStack Query or RTK Query. Existing cookies are not copied into a named profile.

```ts
const work = { profile: 'work' };
await CookieManager.set(url, { name: 'theme', value: 'dark' }, work);
const cookies = await CookieManager.getAsArray(url, work);
```

Mount `<WebView profile="work" />` with the same name. Remount to change profiles. Android reserves `"Default"` for the shared profile. For [copyCookies](../guides/copying-cookies.md), select the shared endpoint with the literal `'default'`. Use `{ profile: 'work' }` for a named endpoint.

For a separate HTTP client, review [request isolation](../guides/networking.md#android-profile-isolation) before forwarding any headers.

## Delete profiles

Unmount every WebView using the profile first. To remove a single profile, check whether AndroidX accepted the deletion.

```ts
const deleted = await CookieManager.deleteProfile('account-a');
```

A missing profile returns `false`. To remove **all named profiles**, inspect each failure separately.

```ts
const result = await CookieManager.deleteAllProfiles();
const retry = result.failed.map((failure) => failure.profile);
```

The default profile cannot be deleted. Use `clearAll()` to clear its cookies. Profile deletion includes profile-scoped data beyond cookies, while `clearAllStores()` only clears cookies and preserves profile definitions.

`deleteAllProfiles()` resolves even when individual profiles fail. Each attempted name appears exactly once in `deleted` or `failed`. An empty store returns `{ deleted: [], failed: [] }`. Platform/feature errors or failure to enumerate profiles reject the Promise. On iOS both deletion methods reject with `not_supported`. Deletion accepted by AndroidX may finish on disk asynchronously.

AndroidX can refuse to delete profiles with live WebViews or profiles loaded into memory. Unmounting is required but may not be sufficient. Persist the failed names and retry `deleteProfile(name)` after a cold launch **before** accessing those profiles. Reading, writing, and `clearAllStores()` can load profiles into memory, so do not clear their cookies first solely as a prerequisite for deletion.

If a profile operation waits in the UI queue for 15 seconds, it is cancelled and rejects with `storage_error`. The cancelled work will not run later. Once the native profile operation starts, CookieManager waits for its actual result instead of reporting a timeout while deletion is still in progress.

## Incognito

On Android, `incognito` clears cookies in the WebView's active profile when it mounts. Without a profile, this can sign users out of other WebViews and React Native Fetch/Axios sessions that use the default store.

For a separate session, use a dedicated [WebView profile](https://github.com/react-native-webview/react-native-webview/blob/v17.1.0/docs/Reference.md#profile) (`react-native-webview` 17.1.0+). Named profiles persist across launches. If you [copy session cookies](../guides/copying-cookies.md) into a profile before mounting the WebView, omit `incognito` so those cookies survive.

> [!WARNING]
> If the device lacks `MULTI_PROFILE` or profile binding fails, WebView falls back to the default profile. Avoid `incognito` when clearing default cookies would be unacceptable.

## AndroidX WebKit

The [Android build](../../android/build.gradle) requests `androidx.webkit:webkit:1.18.0` by default. Most apps can skip configuration. The minimum is `1.9.0` because the module references profile APIs even when you only use the default store. A newer dependency cannot enable missing [provider capabilities](#provider-capabilities).

Choose one place to set the version if you need to align dependencies. The examples use the default version as a placeholder.

| Project | Setting |
| --- | --- |
| Native Android project, this library only | `react_native_cookie_manager_webkit_version` in `android/gradle.properties` |
| Expo prebuild, this library only | [`androidWebkitVersion` in the Expo plugin](expo.md#android-webkit-override) writes the same Gradle property |
| Shared with `react-native-webview` | `rootProject.ext.webkitVersion` in `android/build.gradle` |

For a library-specific override in `android/gradle.properties`, use a full version.

```properties
react_native_cookie_manager_webkit_version=1.18.0
```

For a shared override in `android/build.gradle`, use the root setting.

```gradle
rootProject.ext.webkitVersion = "1.18.0"
```

The library-specific property takes precedence over the root setting when requesting the dependency. Gradle can still resolve a newer version across dependencies. Rebuild the app after changing either setting.

## Acceptance policy

Android operations do not change the app-wide `CookieManager.setAcceptCookie()` policy. This flag controls whether WebView instances send and accept cookies. It does not prevent direct cookie-store access. `set()` and `setFromResponse()` can still store or expire cookies while the flag is `false`, and report the native write result after flushing.

CookieManager waits for Android writes and flushes before resolving. Check the boolean result of a single write. See [persistence](../guides/persistence.md#when-to-flush) for external changes.

## Related documentation

- [WebView integration](../guides/webview.md)
- [Profile deletion result](../api/types.md#deleteallprofilesresult)
- [Troubleshooting](../guides/troubleshooting.md)
