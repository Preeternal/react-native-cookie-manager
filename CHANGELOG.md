# Releases

## v7.2.0 (Unreleased) — Cross-store cookie copying and scope filtering

Rebuild the native app before using the new APIs.

### Added

- Added `copyCookies(url, options)` for one-time, filtered copies between
  Foundation and WebKit on iOS or WebView profiles on Android. Configure both
  platforms in one call. Android requires `MULTI_PROFILE` and `GET_COOKIE_INFO`.
  Matching destination cookies are replaced. The source is preserved.
- Added `hostOnly` to `CookieFilter` for reads, copies and `clearCookies()`. Use `true`
  for cookies limited to the exact host or `false` for cookies shared with
  subdomains. Omit it to match both. Android requires `GET_COOKIE_INFO`.

### Fixed

- Android `getFromResponse()` now rejects with `storage_error` if WebView
  rejects a cookie or times out during a redirect or the final response.
  A timeout cancels queued writes. Writes already submitted to WebView can
  still complete.
- Fixed CocoaPods Git source resolution by using the `v<version>` tag format
  used by the project's releases.

### Documentation

- Linked the API reference to [published JSDoc](docs/api/jsdoc.md). CI checks it against the built TypeScript declarations.
- Split the README into a quick start, task guides, platform notes and a [TypeScript API reference](docs/README.md#api-reference).

### Tests

- Covered cross-store copies, cookie scope and Android response writes.
- CI now checks TypeScript compatibility and JavaScript exports against the
  latest stable release.

---

## v7.1.1 — iOS cookie cleanup and AGP 9 Kotlin compatibility

### Added

- Added `iosCookieStore: 'both'` to `clearCookies()`. On iOS, one validated filter applies to Foundation and the default WebKit store. The Promise waits for both operations and rejects if either fails. On Android, the call performs one operation in the selected profile or default store.

### Android / AGP

- Fixed a Kotlin plugin conflict when an AGP 9 app opts out of built-in Kotlin
  globally and enables it for the library module with `com.android.built-in-kotlin`.

---

## v7.1.0 — Expanded cookie-store management

### Upgrading from v7.0.x

- Rebuild the native app after updating. CocoaPods users should run `pod install`; Expo users need a new development build.
- **SwiftPM:** The example now uses React Native `0.88.2`. A SwiftPM simulator build of this release was also verified with React Native `0.87.1`.
- **Review logout cleanup:** Android `clearAllStores()` now clears cookies in the default profile and every named profile. Use `clearAll()` for default-profile-only cleanup, or `clearAll({ profile })` for one named profile.
- **Update old AndroidX WebKit overrides:** the minimum is now `1.9.0` (previously `1.6.0`); the default is `1.18.0`. Remove an older override or raise it in Gradle / the Expo plugin. This applies even when the app does not use profiles.

### Android / AGP

- Removed hard-coded AGP and Kotlin Gradle Plugin pins from the library.
- Enabled the modern Android DSL and built-in Kotlin in the example while preserving the AGP 8 fallback.
- Updated the example to AGP `9.2.1` and Gradle `9.4.1`.

### Added

- Added `match: 'url'` to `get()` and `getAsArray()` for explicit URL-scoped reads from the iOS WebKit store. On iOS 27 and newer, builds made with Xcode 27 or newer use WebKit's native URL lookup; older iOS versions or Xcode builds use the compatible domain, path, `Secure`, and expiry filter. Existing reads without the option keep their domain-based WebKit behavior.
- Added the optional `filter` field next to `match: 'url'` in the read options for `get()`, `getAsArray()`, `getAll()`, `getAllAsArray()`, and `getCookieHeader()`. It reuses `CookieFilter` semantics from `clearCookies()`, filters after the method's normal URL/store selection, and only narrows the result; omitting it preserves existing behavior. Android supports name-only filtering on legacy providers; attribute filters require `GET_COOKIE_INFO`, while `getAll()` and `getAllAsArray()` remain iOS-only.
- Added the public `clearCookies(url, filter, options?)` API for cleanup by optional cookie `name`, `domain`, `path`, and `secure` fields. It is the shared `CookieFilter` counterpart to read filtering: iOS can enumerate the selected store across domains; Android only removes matching cookies visible to the supplied URL and requires `GET_COOKIE_INFO` support. A domain filter matches with or without a leading dot and can select both host-only and domain cookies.
- Added `setMany(url, cookies, options?)` for ordered batch writes with complete prevalidation, completion-aware native persistence, empty-batch success, and diagnostic index/name reporting for observed partial failures. Android performs one persistence flush after the batch; a failure after an earlier accepted item may leave a partial batch stored.
- Added Android `{ profile }` options to cookie reads, writes, cleanup, and `flush()`. The value matches `react-native-webview`'s `<WebView profile={name} />`; explicit profiles reject with `not_supported` when the installed WebView lacks `MULTI_PROFILE`. Cookie-store operations create a missing named profile on first access, including reads. Queued profile operations are cancelled on timeout; operations already started return their actual result. React Native Fetch/Axios continue to use the default store; named-profile cookies are not migrated or shared automatically.
- Added Android `deleteProfile(profile)` and `deleteAllProfiles()` for removing named AndroidX WebView profiles. `deleteAllProfiles()` attempts every named profile and returns separate `deleted` and per-profile `failed` results. Profile WebViews must be unmounted before deletion, and AndroidX may require retrying after a cold launch if a profile remains loaded in memory.

### Changed

- Updated the default AndroidX WebKit dependency to `1.18.0`. Profile support raises the minimum package-specific Gradle, shared `rootProject.ext.webkitVersion`, and Expo override to `1.9.0`.
- Expanded Android `clearAllStores()` to clear cookies from the default profile and all named profiles when `MULTI_PROFILE` is available. It does not delete profile definitions or non-cookie profile data.

### Template & example

- Updated to the latest React Native library template with React Native `0.88.2`, React `19.3.0`, and refreshed dependencies.
- Migrated the iOS example to the React Native 0.88 scene delegate layout.
- Replaced the separate SwiftPM example with one example supporting both CocoaPods and Swift Package Manager.
- Updated CI to build the same example through both CocoaPods and Swift Package Manager.

### Fixed

- iOS WebKit writes and other cookie-store operations now keep a lazy default-store `WKWebView` alive and reject stalled callbacks with `storage_error` after a bounded timeout. Late callbacks cannot settle the same operation twice.
- iOS `removeSessionCookies()` propagates WebKit read and deletion failures instead of reporting an empty store or successful cleanup.
- Android `get()` and `getAsArray()` now preserve cookies with an empty value in both detailed and legacy reads.
- Android cookie-store operations no longer enable cookies as a side effect. Direct writes and deletions remain available when the app has disabled WebView cookie acceptance, without changing that policy.

### Tests

- Added regression and native integration tests for the new features and fixes, including Android profile isolation and deletion.
- Expanded installation and build checks for React Native `0.88.2`, `0.89.0-rc.5`, Expo SDK 58, CocoaPods, and SwiftPM.

---

## v7.0.0: New Architecture, SwiftPM, and iOS cookie-store events

v7 requires the React Native New Architecture. It also adds Swift Package Manager support, iOS cookie change events, safer structured writes, named iOS store options, and stable error codes.

### Added

- Added iOS-only `addCookieChangeListener()` for Foundation and the default persistent WebKit store. The event identifies the changed store through `{ iosCookieStore }`; it is an invalidation signal, not a cookie delta or a one-event-per-mutation guarantee. Android reports `not_supported`.
- Added named `{ iosCookieStore }` options to the store-selecting methods. Omitting the option continues to select Foundation on iOS; Android continues to use its single shared store.
- Added structured validation for `set()` on both platforms. Input is validated before the native store is changed, while ordinary printable values remain accepted without extra encoding.
- Added `CookieManagerError`, `CookieManagerErrorCode`, and `isCookieManagerError()`. Errors now use the same public codes on iOS, Android, and JavaScript: `invalid_url`, `invalid_cookie`, `domain_mismatch`, `not_supported`, `storage_error`, and `network_error`.
- Added Swift Package Manager support for iOS. CocoaPods remains supported.
- Added a podless React Native 0.87 SwiftPM example app.

### Breaking changes

- Removed the legacy iOS bridge. Projects that still require the Old Architecture must stay on `v6.x`.
- Replaced the old method-specific rejection codes with the new shared error codes. Applications that inspect errors should migrate to `isCookieManagerError()` and `CookieManagerErrorCode`.
- `set()` now rejects malformed structured cookies before mutation. A literal `;` in a structured cookie value is always rejected because Android cannot pass it to the WebView store without changing its meaning.

### Compatibility

- The development and example-app baseline is React Native `0.86.2`.
- SwiftPM support is currently opt-in and verified with React Native `0.87.1`; CocoaPods remains the default production path.
- Android now targets Java 17.
- Existing positional `useWebKit` calls remain compatible throughout v7, but are deprecated in favor of `{ iosCookieStore }`.
- URL acceptance remains delegated to the selected native store, as it was in v6.

### Deprecated

- Deprecated positional `useWebKit` arguments in favor of `{ iosCookieStore }`. They will remain available throughout v7.
- Added the temporary `{ validate: false }` compatibility option for applications migrating unusual v6 cookie input. It does not disable structural safety checks and will be removed in the next major release.

### Security

- Hardened raw `setFromResponse()` imports against invalid host URLs and CR/LF/NUL header injection. Raw cookie attributes remain available through this API.

### Tooling

- Updated the project scaffold and development tooling.
- Added CI coverage for the React Native 0.87 SwiftPM example.

### Tests

- Expanded automated coverage for the new APIs and verified that rejected writes leave native stores unchanged.
- Both CocoaPods and SwiftPM example builds are covered by CI.

### Documentation

- Updated the README and both example apps for v7.

---

## v6.4.1: AGP 9 Kotlin compatibility fix

### Fixes

- Android: Fix a Kotlin plugin conflict when building with AGP 9’s built-in Kotlin support enabled, while preserving compatibility with AGP 8. (#5)

Thanks to @gabrieldonadel for the contribution!

---

## v6.4.0: Reliable native cookies and modern attributes

### Added

- Added `clearAllStores()` for deterministic full-store cleanup. It clears Foundation and the default WebKit store on iOS, or the shared cookie store on Android, and resolves only after native cleanup (including Android persistence) completes. Existing `clearAll(useWebKit?)` behavior is unchanged.
- Added `getAsArray()` on both platforms and iOS-only `getAllAsArray()` to preserve cookies that share a name but differ by domain or path. Existing `get()` and `getAll()` retain their upstream-compatible last-cookie-wins object shape.
- Added `getCookieHeader(url, useWebKit?)` to read matching cookies as a ready-to-use `Cookie` request-header value. It preserves duplicate names and returns an empty string when no cookies match.
- Added Android support for `clearByName(url, name)`. When the device's Android System WebView provider supports `GET_COOKIE_INFO`, it expires every same-name domain/path variant applicable to the supplied URL, waits for all deletion callbacks, then flushes persistence. Devices with an older provider reject with `not_supported` instead of risking incomplete deletion.
- Added AndroidX WebKit version configuration for bare React Native and Expo builds through `react_native_cookie_manager_webkit_version` / `androidWebkitVersion`. The shared `rootProject.ext.webkitVersion` override used by `react-native-webview` is also honored.
- Added structured `sameSite` and `maxAge` fields to `set()` on both platforms. `maxAge` is a relative lifetime in whole seconds and takes precedence over `expires`; `SameSite=None` requires `Secure`. Reads return `sameSite` when the selected native store exposes it and continue to return the effective absolute `expires` date rather than the original `maxAge`.

### Fixed

- Android `getFromResponse()` now performs the inherited GET request instead of returning the input URL.
- Android applies `Set-Cookie` before each redirect and selects stored cookies for every destination URL instead of forwarding the original `Cookie` header.
- Both platforms return the declared `Cookies` object shape and update their native cookie store.
- On iOS, `getFromResponse()` values are now `Cookie` objects instead of raw strings; read the cookie value through `.value`. This aligns runtime behavior with the existing TypeScript contract.
- Awaiting Android `getFromResponse()` now guarantees that cookies stored from the final response or any redirect have been flushed to persistent storage; the blocking persistence work runs on a worker thread.
- Awaiting Android `set()`, `setFromResponse()`, or `clearAll()` now guarantees that its automatic `flush()` has completed, so an immediate app shutdown or restart cannot leave the previous cookie state on disk. The blocking persistence work runs on a worker thread.
- Awaiting iOS `clearByName(url, name, true)` now waits for every matching WebKit deletion, preventing a following request or WebView load from observing cookies that were still being removed.
- iOS `get(url, true)` and `clearByName()` now match cookie domains case-insensitively in both Foundation and WebKit flows. Leading-dot domains apply to their root host as well as subdomains, while strict domain boundaries remain enforced.
- Android `get(url)` now returns stored `domain`, `path`, `expires`, `secure`, `httpOnly`, and `sameSite` attributes when the device's Android System WebView provider supports `GET_COOKIE_INFO`. Devices with an older provider transparently retain the previous name/value-only behavior.
- Android `set()` now serializes `expires` directly as an absolute `Expires` attribute instead of temporarily storing an absolute timestamp in `HttpCookie.maxAge`. Its ISO parser now accepts the `Z` and offset forms returned by JavaScript dates on Android instead of silently treating them as session cookies. This preserves future and past-date behavior while allowing the new relative `maxAge` field to use its standards-defined seconds contract without accidentally turning deletion cookies into session cookies.
- `removeSessionCookies()` now works on iOS and resolves only after session cookies have been removed from the selected stores; persistent cookies remain untouched. Foundation and the default WebKit store are selected by default. On Android, awaiting it now also guarantees that its automatic `flush()` has completed, so an immediate shutdown cannot leave removed session cookies on disk.
- iOS cookie cleanup no longer invokes the unrelated deprecated `UserDefaults.synchronize()` API.

### Tests

- Added Android unit coverage for the detailed cookie read, both fallback paths, empty results, attribute parsing, expiration precedence/conversion, and legacy behavior.
- Added Swift coverage for Foundation-only, WebKit-only, and both-store session cleanup, persistent-cookie preservation, and asynchronous deletion completion ordering.
- Added Swift coverage for full-store cleanup ordering and WebKit completion.
- Added Swift regression coverage for mixed-case, leading-dot root, parent-domain, and substring-rejection matching.
- Added Swift and Kotlin regression coverage for duplicate-name array reads and legacy object collapsing.
- Added Foundation and WebKit store integration tests on macOS and iOS Simulator, covering duplicate-name round trips, store selection, and completion-aware deletion/cleanup.
- Added Swift coverage for request-header formatting and WebKit domain/path/secure/expiry matching, plus Android coverage for raw header passthrough and empty stores.
- Added Android coverage for host-only, domain, path, prefixed, and partitioned cookie deletion, unsupported providers, callback ordering, and rejected writes.
- Added unit coverage for the Expo config plugin and extended the Expo prebuild smoke test to verify its generated Gradle property.
- Added Swift and Kotlin coverage for `sameSite`, relative `maxAge`, `maxAge`/`expires` precedence, immediate deletion, invalid values, concrete ISO timestamps and time-zone offsets, Android RFC serialization, and Foundation/WebKit store round trips.
- Added example app device checks: a one-tap public API smoke test and a two-phase prepare → force-stop → verify flow for persistent-cookie restoration without an extra manual `flush()`.

### Compatibility

- Android defaults to `androidx.webkit:webkit:1.16.0`; applications may request another full version through the package Gradle/Expo option or shared `rootProject.ext.webkitVersion`. Versions below `1.6.0` are rejected, while normal Gradle conflict resolution may select a higher version. The library defaults remain `minSdk 24`, `compileSdk 36`, and AGP 8.7.2.

### Deprecated

- `getFromResponse()` is deprecated but retained for compatibility with `@react-native-cookies/cookies`; no removal version is scheduled.
- Prefer making requests with Fetch/Axios and reading the shared native store with `get(url)`. This avoids a duplicate request and leaves request configuration with the application.

### Documentation

- Documented the network and cookie-store side effects of the legacy API.
- Added a concise Fetch/Axios response flow and clarified the advanced `setFromResponse()` use case.
- Clarified that direct Android `flush()` calls are redundant after library mutations and are intended only as a persistence barrier for external shared-store changes.
- Documented native persistence and expiration behavior, including Android WebView session-cookie restoration and the decision not to maintain a separate automatic cookie backup.
- Documented AndroidX WebKit overrides for bare React Native, `react-native-webview` interoperability, and Expo prebuild.
- Documented modern cookie attributes, read-back limitations, and why `partitioned` is not exposed without a reliable top-level partition context.

---

## v6.3.3: Strict cookie domain validation

This release fixes inherited cookie domain validation behavior that accepted substring matches instead of RFC-style domain matches.

### Fixed

- Android now rejects invalid cookie domains such as `example.com` for `https://notexample.com`.
- iOS uses the same exact-or-parent-domain validation when setting cookies.
- Domain validation remains case-insensitive and continues to allow exact hosts and valid parent domains.

### Tests

- Added Swift regression coverage for substring domain mismatches such as `notexample.com` and `badexample.com`.

Fixes #3

---

## v6.3.2: React Native 0.85 template refresh

This release refreshes the project scaffold and example app to the latest `create-react-native-library` template. The public CookieManager API and native cookie behavior are unchanged.

### Compatibility

- JavaScript API remains compatible with `@react-native-cookies/cookies`.
- Android minimum SDK remains `24` (Android 7.0).
- React Native development and example app baseline updated to `0.85.0`.
- React development baseline updated to `19.2.3`.
- Old Architecture compatibility remains available for older React Native versions that still support it.
- Old Architecture support is deprecated and will be removed in a future major release.

### Android

- Updated the example Android project to the current React Native 0.85 template.
- Updated example Gradle wrapper to `9.3.1`.
- Updated library Android defaults to `compileSdkVersion 36` and `targetSdkVersion 36`.
- Moved library Android default versions into `android/build.gradle` and removed the separate library `android/gradle.properties`.
- Migrated Android lint configuration from `lintOptions` to `lint`.
- Kept the native Kotlin CookieManager implementation and JS API behavior unchanged.

### iOS

- Updated the example iOS project and pods for React Native 0.85.
- Enabled React Native prebuilt dependencies in CI for faster iOS builds.
- Preserved the existing Swift/Objective-C CookieManager implementation and bridge exports.

### Tooling and CI

- Updated `create-react-native-library` metadata from `0.55.1` to `0.62.0`.
- Updated Node tooling to Node 24 in `.nvmrc` and publish workflows.
- Updated TypeScript, ESLint, Prettier, Turbo, and Bob dependencies to match the refreshed template.
- Added an Expo Android prebuild smoke test to CI.
- Added iOS build log upload on CI failures for easier diagnostics.
- Removed Jest, Lefthook, Commitlint, and Release It from the local template tooling.

---

## v6.3.1: iOS subdomain cookie fix + regression tests

This release fixes iOS cookie domain handling issues affecting WebView and subdomains.

### Fixed (iOS)

- Preserve leading-dot domains when setting cookies on iOS (`.example.com`).
- Validate domains without mutating the original cookie domain value.
- Use consistent domain matching for WebKit cookie reads (`get(url, true)`).
- import RCTBridgeModule only for old architecture builds to avoid architecture-specific integration issues.

### Tests and CI

- Added Swift regression tests for domain normalization, validation, and subdomain matching.
- Added `swift test` execution in the macOS CI pipeline.

### Example app

- Added manual domain input flow for cookie testing.
- Each new submission adds a new cookie and refreshes available cookies from shared/WebKit stores.

Fixes #2

---

## v6.3.0 – Full TurboModule Rewrite (Swift/Kotlin, NA-Ready)

- Rebuilt CookieManager as a TurboModule with Swift (iOS) and Kotlin (Android) native implementations; JS API stays compatible (set/get etc.).
- Renamed native methods to setCookie/getCookies to avoid Android codegen clashes; old-arch bridge exports added on iOS to match.
- Android: cleaned up legacy CookieSyncManager path (minSdk 24), suppressed deprecation noise.
- iOS: unified bridge import of CookieManager-Swift.h; supports both old and new arch from a single module.
- Docs: expanded README (install via yarn/npm/bun + pod install, WebKit guidance, cookie shape, usage with try/catch)
- Old architecture support kept intact on both platforms (iOS bridge exports and Android module still work with the classic architecture).
