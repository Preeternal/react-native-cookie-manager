# @preeternal/react-native-cookie-manager

[![npm version](https://img.shields.io/npm/v/@preeternal/react-native-cookie-manager.svg)](https://www.npmjs.com/package/@preeternal/react-native-cookie-manager)
[![npm downloads](https://img.shields.io/npm/dm/@preeternal/react-native-cookie-manager.svg)](https://www.npmjs.com/package/@preeternal/react-native-cookie-manager)
[![Patreon](https://img.shields.io/endpoint?url=https%3A%2F%2Fshieldsio-patreon.vercel.app%2Fapi%2F%3Fusername%3Dpreeternal%26type%3Dpatrons)](https://www.patreon.com/preeternal)

A maintained, New Architecture–only cookie manager for React Native, implemented as a TurboModule with Swift on iOS and Kotlin on Android. It is a successor to `@react-native-cookies/cookies`: legacy method names and call signatures remain available, while v7 intentionally changes architecture support, validation, and error codes.

> Starting with `v7.0.0`, this package supports only React Native's New
> Architecture. Projects that still require the legacy bridge should stay
> on `v6.x`.

The package works in bare React Native apps and in Expo Dev Builds (custom native builds).

## Upstream / credits

This package is based on the public API and behavior of [`@react-native-cookies/cookies`](https://github.com/react-native-cookies/cookies). Big thanks to the upstream maintainers and contributors for the original implementation and long-term work on the project.

## Installation

Install with your package manager:

```bash
# Bun
bun add @preeternal/react-native-cookie-manager

# Yarn
yarn add @preeternal/react-native-cookie-manager

# npm
npm install @preeternal/react-native-cookie-manager
```

### CocoaPods

For iOS apps that use CocoaPods, install the library's podspec as usual:

```sh
cd ios && bundle exec pod install
```

### Swift Package Manager (React Native 0.87+)

This library ships its own `Package.swift` and supports SwiftPM on iOS with
React Native 0.87 and later. React Native's SwiftPM integration was an opt-in
preview in 0.87 and 0.88. Starting with 0.89, new Community CLI apps on macOS
use SwiftPM by default.

The commands below apply to React Native 0.88. For other versions, follow the
[React Native 0.87 setup instructions](https://reactnative.dev/blog/2026/08/11/react-native-0.87#experimental-swift-package-manager-support-for-ios)
or the [React Native 0.89 release notes](https://reactnative.dev/blog/2026/12/09/react-native-0.89).
For this repository's workspace commands, see the
[example's Swift Package Manager instructions](./example/README.md#swift-package-manager).

To switch an existing CocoaPods app to SwiftPM, run this from the app's
`ios` directory:

```sh
bundle exec pod deintegrate
npx react-native spm add --yes
```

This removes CocoaPods integration from the Xcode project while preserving the
Podfile for switching back. Do not run `pod install` while using SwiftPM.

After a fresh clone of an already migrated app, or after changing React Native
or native dependencies, refresh the integration before building:

```sh
npx react-native spm update --yes
```

With React Native `0.88`, apps that permanently adopt SwiftPM must commit the
migrated Xcode project, its `.spm-injected.json` marker and the generated
`ios/ReactNativeSPM/` directory. That directory contains required build settings
and scripts; the packages under `ios/build/` are disposable build artifacts.

To return to CocoaPods, run from the app's `ios` directory:

```sh
npx react-native spm deinit
bundle exec pod install
```

If an older migration removed React Native integration from the Podfile,
restore that integration before running `pod install`.

SwiftPM builds use the `.xcodeproj`; CocoaPods builds use the `.xcworkspace`.
The exact build/run command depends on the app.

Every native dependency must have a compatible `Package.swift`. If a dependency
does not provide one, generate it with `npx react-native spm scaffold` and keep
the manifest in a package-manager patch.

## Usage

### After a network request

React Native networking stores response cookies automatically in the default Android profile or iOS Foundation store. Make the request with your HTTP client, then read cookies matching the URL:

```ts
import CookieManager from '@preeternal/react-native-cookie-manager';

const url = 'https://example.com/login';
await fetch(url);
// axios alternative: await axios(url);
const cookies = await CookieManager.get(url);
```

Standard React Native networking handles cookies by default. Credentials options are only needed if your client configuration explicitly disables cookie handling. `get()` only reads the native cookie store; it does not make a request.

If a custom HTTP client does not use native cookie handling, `getCookieHeader(url)` provides a `Cookie` request-header value. Standard Fetch/Axios already handle default-store cookies. On Android, use the default store when WebView and native requests need the same cookie session; named profiles isolate WebView sessions and do not configure native networking.

`getFromResponse(url, options?)` is deprecated and retained for compatibility; no removal version is scheduled. It performs its own GET and returns final-response cookies only, without body/status or configurable method, headers, timeout, or cancellation. It uses the selected Android profile or iOS Foundation store. **Calling it after Fetch/Axios makes a second request; it does not bind the first request to a profile.** For default-store requests, use your HTTP client followed by `get()`. For named profiles, standard Fetch/Axios + `get(url, { profile })` is not equivalent: the request still uses default-store cookies.

### Manage the cookie store

On iOS, “the WebKit store” below means `WKWebsiteDataStore.default().httpCookieStore`, the app's default persistent store.

```ts
// Foundation on iOS; options are optional
await CookieManager.set('https://example.com', {
  name: 'session',
  value: 'abc123',
  domain: 'example.com',
  path: '/',
  secure: true,
  httpOnly: true,
  sameSite: 'lax',
  maxAge: 60 * 60 * 24 * 7,
});

// iOS: write to the WebKit store
await CookieManager.set(
  'https://example.com',
  { name: 'web_session', value: 'abc123', path: '/', secure: true },
  { iosCookieStore: 'webKit' }
);

// Validate the complete batch before the first write; cookies are stored in
// this order and the Promise resolves after the native writes are complete.
await CookieManager.setMany('https://example.com', [
  { name: 'session', value: 'abc123', path: '/' },
  { name: 'theme', value: 'dark', path: '/' },
]);

const cookies = await CookieManager.get('https://example.com');

// Preserve cookies that share a name but differ by domain or path
const cookieVariants = await CookieManager.getAsArray('https://example.com');

// Specialized iOS WebKit mode: match cookies for this exact request URL.
// Foundation and Android already do URL matching, so this option is unnecessary there.
const requestCookieVariants = await CookieManager.getAsArray(
  'https://example.com/account/profile',
  { iosCookieStore: 'webKit', match: 'url' }
);

// Restrict the result after normal URL/store selection. All fields are
// combined; this keeps only the exact /account session variant.
const accountSession = await CookieManager.getAsArray(
  'https://app.example.com/account/profile',
  {
    iosCookieStore: 'webKit',
    match: 'url',
    filter: { name: 'session', domain: 'example.com', path: '/account' },
  }
);

// The same filter is available on get(), getCookieHeader(), getAll(), and
// getAllAsArray(). An empty filter is rejected.
const sessionHeader = await CookieManager.getCookieHeader(
  'https://app.example.com/account/profile',
  { filter: { name: 'session', secure: true } }
);

// iOS only: get all cookies
const allCookies = await CookieManager.getAll();

// Clear cookies named "session"
await CookieManager.clearByName('https://example.com', 'session');

// Clear cookies matching a filter. On Android, the URL must include a path
// to which the cookies apply: a root URL cannot find /account cookies.
await CookieManager.clearCookies('https://example.com/account', {
  domain: 'example.com',
  hostOnly: true, // Remove only cookies limited to example.com.
  path: '/account',
});

// An omitted field does not restrict the search: any name and path may match.
// iOS searches the entire selected store. Android only searches cookies
// applicable to this URL, including / and /account but not /settings.
await CookieManager.clearCookies('https://example.com/account', {
  domain: 'example.com',
});

// Match the Secure attribute too
await CookieManager.clearCookies('https://example.com', {
  domain: 'example.com',
  secure: true,
});

// iOS: apply one filter to Foundation and the default WebKit store.
// Android performs one operation in the selected profile (or the default).
await CookieManager.clearCookies(
  'https://example.com',
  { name: 'session' },
  { iosCookieStore: 'both' }
);

// Clear Foundation on iOS; clear the default Android profile
await CookieManager.clearAll();

// Clear Foundation and the WebKit store on iOS;
// on Android, clear the default and all named profiles
await CookieManager.clearAllStores();

// Use the same profile name as <WebView profile="account-a" /> on Android
const profile = 'account-a';
await CookieManager.set(
  'https://example.com',
  { name: 'session', value: 'abc123', path: '/' },
  { profile }
);
const profileCookies = await CookieManager.get('https://example.com', {
  profile,
});
await CookieManager.clearAll({ profile });

// Remove session cookies from both iOS stores; the default Android profile
await CookieManager.removeSessionCookies();
await CookieManager.removeSessionCookies({ iosCookieStore: 'both' }); // explicit equivalent

// iOS: limit session cleanup to one store when needed
await CookieManager.removeSessionCookies({ iosCookieStore: 'webKit' });
```

### Copy cookies between stores

After native sign-in, copy just the session needed by the first WebView request. Use the actual destination URL so the path matches. Cookie values stay in native code.

```ts
const { copied } = await CookieManager.copyCookies('https://example.com/account', {
  ios: { from: 'foundation', to: 'webKit' },
  android: { from: 'default', to: { profile: 'work' } },
  filter: { name: 'session', secure: true, hostOnly: true },
});
```

Supply at least one platform. Only the current platform runs. An omitted platform or an empty selection resolves to `{ copied: 0 }`. Use one shared filter or put filters inside the platform sections. Combining both forms rejects with `invalid_cookie`. Each route without a filter copies **all cookies matching the URL**, including HttpOnly cookies.

```ts
await CookieManager.copyCookies(url, {
  ios: { from: 'webKit', to: 'foundation', filter: { name: 'web_session' } },
  android: {
    from: { profile: 'work' },
    to: { profile: 'review' },
    filter: { name: 'app_session' },
  },
});
```

- **iOS** uses Foundation and the default persistent WebKit store. Disable WebView's `sharedCookiesEnabled` for selective copying, since it can independently copy other cookies.
- **Android** requires `MULTI_PROFILE` and `GET_COOKIE_INFO`. Use `'default'` or `{ profile: 'name' }` with distinct endpoints. Named profiles are created on access. Copying into `'default'` can replace the session used by Fetch/Axios.
- **Result** counts completed writes, including replacements. The source and unrelated destination cookies remain intact. Changes and deletions do not propagate. Android flushes once after writing. A `storage_error` can leave earlier writes in place.
- **Partitioned cookies** require context that native stores may omit. Avoid copying them. A detectable partition marker rejects the selection with `not_supported` before writing. A successful copy does not guarantee that a WebView will send a cookie in a particular request context.

### Android profiles and deletion

Use `profile` with a `react-native-webview` version that supports `<WebView profile={name} />` on Android. CookieManager and the WebView must use the same name. The installed System WebView must support `MULTI_PROFILE`; an explicit profile request rejects with `not_supported` otherwise. A cookie-store operation on a named profile creates it if it does not yet exist, including on reads. Omitting `profile` or passing an empty string selects the default profile. iOS ignores the option.

Use named profiles for isolated WebView sessions, such as separate accounts inside WebViews. For a shared WebView + native networking cookie session, keep the default profile. Fetch/Axios use the default Android cookie store, including when called through TanStack Query or RTK Query; existing cookies are not copied into a named profile.

Named-profile native requests require integration in the HTTP transport. Attaching `getCookieHeader(url, { profile })` alone is insufficient: the transport must also isolate default-store cookies, preserve all `Set-Cookie` headers, and handle cookies throughout redirects. This library provides cookie-store access, not a Fetch/Axios profile adapter. Avoid temporarily copying profile cookies into the default store: concurrent requests can mix sessions.

After unmounting all WebViews using a profile, request deletion by name, or attempt all named profiles:

```ts
// Android only. true: deletion accepted; false: profile did not exist.
const deleted = await CookieManager.deleteProfile('account-a');

// Alternative: attempt all named profiles and inspect every result.
const result = await CookieManager.deleteAllProfiles();
console.log('Deletion accepted:', result.deleted);
for (const failure of result.failed) {
  console.warn(failure.profile, failure.code, failure.message);
}
```

The default profile cannot be deleted. Use `clearAll()` to clear its cookies. Profile deletion includes profile-scoped data beyond cookies, while `clearAllStores()` only clears cookies and preserves profile definitions.

`deleteAllProfiles()` resolves even when individual profiles fail; each attempted name appears exactly once in `deleted` or `failed`. An empty store returns `{ deleted: [], failed: [] }`. Platform/feature errors or failure to enumerate profiles reject the Promise. On iOS both deletion methods reject with `not_supported`. Deletion accepted by AndroidX may finish on disk asynchronously.

AndroidX can refuse to delete profiles with live WebViews or profiles loaded into memory. Unmounting is required but may not be sufficient. Persist the failed names and retry `deleteProfile(name)` after a cold launch **before** accessing those profiles. Reading, writing, and `clearAllStores()` can load profiles into memory, so do not clear their cookies first solely as a prerequisite for deletion.

If a profile operation waits in the UI queue for 15 seconds, it is cancelled and rejects with `storage_error`; the cancelled work will not run later. Once the native profile operation starts, CookieManager waits for its actual result instead of reporting a timeout while deletion is still in progress.

### Observe iOS cookie-store changes

Use the change listener to invalidate application state after Foundation or the WebKit store changes—for example, when a login completes inside a WebView:

```ts
import CookieManager, {
  type IOSCookieStore,
} from '@preeternal/react-native-cookie-manager';
import { useEffect } from 'react';
import { Platform } from 'react-native';

const url = 'https://example.com/account';

useEffect(() => {
  if (Platform.OS !== 'ios') {
    return;
  }

  const subscription = CookieManager.addCookieChangeListener(
    ({ iosCookieStore }) => {
      refreshCookies(iosCookieStore)
        .then((snapshot) => {
          updateAuthState(snapshot);
        })
        .catch((error) => {
          console.error('Failed to refresh cookies after invalidation', error);
        });
    }
  );

  return () => subscription.remove();
}, []);

async function refreshCookies(iosCookieStore: IOSCookieStore) {
  // Read cookies matching one URL from the store that changed.
  const matchingCookies = await CookieManager.get(url, { iosCookieStore });
  const sessionCookie = matchingCookies.session;

  // Or read every cookie in that store.
  const allCookiesInChangedStore = await CookieManager.getAll({
    iosCookieStore,
  });

  // When application state depends on both stores, read them separately.
  const [allFoundationCookies, allWebKitCookies] = await Promise.all([
    CookieManager.getAll({ iosCookieStore: 'foundation' }),
    CookieManager.getAll({ iosCookieStore: 'webKit' }),
  ]);

  return {
    sessionCookie,
    allCookiesInChangedStore,
    allFoundationCookies,
    allWebKitCookies,
  };
}
```

The event payload is only `{ iosCookieStore: 'foundation' | 'webKit' }`. It is an invalidation signal: native stores may coalesce notifications, so one event is not guaranteed for every cookie mutation and no cookie delta is provided. Choose the narrowest useful follow-up read: select one cookie from `get()`, preserve same-name variants with `getAsArray()`, read the changed store with `getAll()` / `getAllAsArray()`, or call those methods once per store when both snapshots are required. Results from Foundation and WebKit remain separate. The listener observes Foundation and the default persistent WebKit store; custom or non-persistent `WKWebsiteDataStore` instances are outside its scope.

Cookie change subscriptions are iOS-only. Calling `addCookieChangeListener()` on Android throws an error with `code: 'not_supported'` because the public Android WebView cookie store has no global change observer.

### Structured validation and v6 migration

`set()` and `setMany()` validate structured cookies before touching a native store. For `setMany()`, the complete array is validated and prepared before the first write, and cookies are written in input order. Validation is enabled by default on both platforms. It rejects malformed names, paths, and expiry dates, together with control characters or field delimiters that could change the cookie's structure. Printable values do not require percent-encoding or base64url merely because they contain spaces, Unicode, quotes, commas, backslashes, or `=`.

An empty `setMany()` array resolves successfully without writing. If a native write fails after an earlier item was accepted, the Promise rejects with `storage_error`; its diagnostic message includes the failing index and cookie name when available, and earlier cookies may already be stored. The error message is diagnostic text, so application branching should use the stable error code rather than parse the message.

During migration from v6, `{ validate: false }` temporarily restores native-store handling for compatibility-sensitive input. For example, v6 treated an unparseable `expires` value as a session cookie:

```ts
import CookieManager, {
  isCookieManagerError,
  type Cookie,
} from '@preeternal/react-native-cookie-manager';

const cookieFromBackend: Cookie = {
  name: 'session',
  value: '<token supplied by the backend>',
  path: '/',
  // set() requires an ISO 8601 expiry date.
  expires: '2032-06-09 10:18:14 UTC',
};

try {
  await CookieManager.set('https://example.com', cookieFromBackend);
} catch (error) {
  if (isCookieManagerError(error) && error.code === 'invalid_cookie') {
    console.warn('Structured cookie rejected', {
      code: error.code,
      cookieName: cookieFromBackend.name,
      path: cookieFromBackend.path,
      hasExpires: cookieFromBackend.expires !== undefined,
      backendOperation: 'create-session',
    });
  }
}

// Use only after confirming that validation caused the migration failure.
await CookieManager.set('https://example.com', cookieFromBackend, {
  validate: false,
});
```

The `validate` field is deprecated and will be removed in the next major version, when validation becomes unconditional. Do not automatically retry every `invalid_cookie` rejection with validation disabled. Log the stable code and safe source context, fix the producer or backend, and then remove the escape hatch. Never log a cookie value, raw `Set-Cookie` header, authentication token, or session identifier. Messages are diagnostic text and must not be used for branching.

Structural safety checks remain active when `validate: false`. CR, LF, NUL, other ASCII controls, and `;` in a structured value still reject. Android WebView accepts only a raw `Set-Cookie` string and treats the first `;` as an attribute separator, even inside quotes. A literal semicolon therefore cannot be preserved without encoding agreed by the application and backend; the library never encodes values implicitly.

### Import a Set-Cookie header

`setFromResponse()` is an advanced API for importing a raw `Set-Cookie` header from a custom HTTP client that does not share React Native's cookie store. It is normally unnecessary with Fetch or Axios. Call it once for each `Set-Cookie` header value.

```ts
await CookieManager.setFromResponse(
  'https://example.com',
  'session=abc123; Path=/; Secure; HttpOnly'
);
```

Semicolons in this raw API delimit real attributes; they do not escape a literal semicolon inside a value. Empty headers and headers containing CR, LF, or NUL reject before reaching the native store.

## API

Legacy method names and positional boolean overloads remain source-compatible with `@react-native-cookies/cookies`. The New Architecture requirement, default validation, and stable error taxonomy are intentional v7 behavior changes.

| Method                                                                 | Platforms    | Description                                                                                                                                                                                          |
| ---------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`addCookieChangeListener(listener)`**: `EventSubscription`           | iOS          | Subscribes to invalidations from Foundation and the WebKit store. Native observers are shared across JS subscribers and stop after the last subscription is removed. Android throws `not_supported`. |
| **`set(url, cookie, options?)`**: `Promise<boolean>`                   | iOS, Android | Validates and stores a cookie. On Android, `{ profile: name }` targets the same named profile as `<WebView profile={name} />`.                                                                       |
| **`copyCookies(url, options)`**: `Promise<CookieCopyResult>` | iOS, Android | [Copy URL-matching cookies](#copy-cookies-between-stores) between iOS stores or Android profiles. |
| **`setMany(url, cookies, options?)`**: `Promise<boolean>`               | iOS, Android | Validates the complete array before writing, stores cookies in input order, and resolves after all native writes complete. A later failure may leave earlier cookies stored and reports its index/name diagnostically. |
| **`get(url, options?)`**: `Promise<Cookies>`                           | iOS, Android | Reads matching cookies, applies the optional `filter`, then collapses duplicate names.                                                                                                               |
| **`getAsArray(url, options?)`**: `Promise<ReadonlyArray<Cookie>>`      | iOS, Android | Reads matching cookies without collapsing same-name variants, then applies the optional `filter`.                                                                                                    |
| **`getCookieHeader(url, options?)`**: `Promise<string>`                | iOS, Android | Applies the optional `filter`, preserves duplicate names in the `Cookie` request-header value, and returns `''` when no cookies match.                                                               |
| **`clearAll(options?)`**: `Promise<boolean>`                           | iOS, Android | Clears the selected iOS store, the default Android profile, or the named Android profile in `options.profile`.                                                                                       |
| **`clearAllStores()`**: `Promise<boolean>`                             | iOS, Android | Clears Foundation and WebKit on iOS; on Android clears the default profile and every named profile. It does not delete profiles or their non-cookie data.                                            |
| **`getAll(options?)`**: `Promise<Cookies>`                             | iOS          | Reads all cookies from the selected iOS store, then applies the optional `filter`.                                                                                                                   |
| **`getAllAsArray(options?)`**: `Promise<ReadonlyArray<Cookie>>`        | iOS          | Reads the selected iOS store without collapsing names, then applies the optional `filter`.                                                                                                           |
| **`clearByName(url, name, options?)`**: `Promise<boolean>`             | iOS, Android | Clears same-name cookies from the selected iOS store or Android profile.                                                                                                                             |
| **`clearCookies(url, filter, options?)`**: `Promise<void>`             | iOS, Android | Clears cookies matching optional `name`, `domain`, `hostOnly`, `path`, and `secure` fields. On iOS, `iosCookieStore: 'both'` targets Foundation and default WebKit.                                          |
| **`flush(options?)`**: `Promise<void>`                                 | iOS, Android | Explicit Android persistence barrier for the selected profile or default store. Mutations already flush automatically; this method is a no-op on iOS.                                                |
| **`removeSessionCookies(options?)`**: `Promise<boolean>`               | iOS, Android | Removes session cookies from the selected Android profile or default store; includes both iOS stores by default.                                                                                     |
| **`setFromResponse(url, cookieHeader, options?)`**: `Promise<boolean>` | iOS, Android | Imports one raw `Set-Cookie` header value; `{ profile }` selects the Android profile.                                                                                                                |
| **`getFromResponse(url, options?)`**: `Promise<Cookies>`               | iOS, Android | Deprecated compatibility GET. Android rejects with `storage_error` if WebView rejects a redirect or final-response cookie, or its callback times out. Earlier writes may persist. Uses the selected Android profile or iOS Foundation store. Returns final-response cookies; calling it after another request makes a second request.                    |
| **`deleteProfile(profile)`**: `Promise<boolean>`                       | Android      | Deletes one named profile and its profile-scoped data. The profile's WebViews must be unmounted first.                                                                                               |
| **`deleteAllProfiles()`**: `Promise<DeleteAllProfilesResult>`          | Android      | Attempts every named profile and reports `deleted` and per-profile `failed` results. The default profile is preserved.                                                                               |

`set()`, `setMany()`, `get()`, `getAsArray()`, `getCookieHeader()`, `clearAll()`, and `clearByName()` accept `{ iosCookieStore, profile }`. `clearCookies()` accepts the same `profile` field and additionally allows `iosCookieStore: 'both'`. On iOS, omitting `iosCookieStore` selects Foundation and `profile` is ignored; for `clearCookies()`, `'both'` applies the filter to Foundation and the default WebKit store. On Android, `iosCookieStore` is ignored and `profile` selects the named WebView store; omission selects default, including when `'both'` is passed to `clearCookies()`. `setFromResponse()`, `getFromResponse()`, and `flush()` accept `{ profile }`; their existing iOS behavior is unchanged. `getAll()` and `getAllAsArray()` remain iOS-only. `clearAllStores()` always targets all accessible stores and accepts no selector.

`clearAll()` resolves to `true` after successful completion on iOS. On Android, it resolves to `true` if it removed any cookies and `false` otherwise. `clearAllStores()` resolves to `true` on both platforms after successful completion, even if all targeted stores were empty. `clearByName()` and `removeSessionCookies()` resolve to `true` if they removed any cookies and `false` if none matched. `clearCookies()` resolves without a value, including when none matched.

`clearCookies(url, filter, options?)` accepts any non-empty combination of `name`, `domain`, `hostOnly`, `path`, and `secure`. A field that is not provided does not restrict the search: `{ domain: 'example.com' }` means any cookie name and any path for that domain. An empty filter is rejected.

**Deletion scope differs by platform.** On iOS, `clearCookies('https://example.com', { name: 'session' })` removes every `session` cookie in the selected store, even for other sites. Add `domain: 'example.com'` to limit deletion to that stored domain. Android first limits candidates to cookies visible at the supplied URL.

On iOS, `clearCookies()` with `{ iosCookieStore: 'both' }` applies the same filter to Foundation and the default WebKit store and waits for both operations. If either operation fails, the Promise rejects with a native error. Cookies already removed from either store stay removed.

Android requires `GET_COOKIE_INFO` to inspect filter metadata and rejects with `not_supported` when the installed provider lacks this feature.

**Does the cookie cover subdomains?** With `domain: 'example.com'`, add `hostOnly: true` for cookies limited to example.com or `hostOnly: false` for cookies that also cover shop.example.com. Omit `hostOnly` to match both.

The same `CookieFilter` is available as `options.filter` on `get()`, `getAsArray()`, `getCookieHeader()`, `getAll()`, and `getAllAsArray()`. Filtering happens after the method's normal URL/store selection, before duplicate-name collapsing or header construction. `name` and `path` compare exactly; `secure` compares the stored Secure attribute, including `false`; `domain` comparison ignores case and one leading dot. A filter never expands the method's URL or store scope: a URL matching both `/` and `/account` cookies still returns only `/account` with `{ filter: { path: '/account' } }`. On Android, a name-only filter works with legacy providers; filters using `domain`, `hostOnly`, `path`, or `secure` reject with `not_supported` unless the installed provider exposes `GET_COOKIE_INFO`. `getAll()` and `getAllAsArray()` remain unsupported on Android.

The deprecated positional `useWebKit` argument remains available throughout v7. On iOS, it selects one store. Replace `true` with `{ iosCookieStore: 'webKit' }` and `false` with `{ iosCookieStore: 'foundation' }` or omitted options.

`removeSessionCookies()` clears both iOS stores by default. Pass `{ iosCookieStore: 'both' }` to state that scope explicitly, or select `'foundation'` / `'webKit'` to limit cleanup to one store. On Android, pass `{ profile }` to target a named profile.

For profile deletion results, unmounting requirements, and retries after a cold launch, see [Android profiles and deletion](#android-profiles-and-deletion).

On Android, `clearByName()` relies on `GET_COOKIE_INFO` support in the device's Android System WebView provider. It rejects with `not_supported` on devices with an older provider. The method clears every same-name domain/path variant visible to the supplied URL. A cookie restricted to `/account` is not visible from a `/` URL, so use a matching path (and multiple calls for unrelated paths). On iOS, the method clears same-domain variants across all paths in the selected store.

`clearCookies()` is the filter form for broader or narrower cleanup. Use `name`, `domain`, and `path` to narrow the scope. Domain matching ignores case and a leading dot, so a filter can match both a host-only cookie and a domain cookie with the same name and path. Use a partial filter deliberately: iOS can remove every matching cookie in the selected store, while Android only affects matching cookies visible to the supplied URL. The `secure` field matches the cookie's `Secure` attribute.

The filter does not include a partition key. For `Partitioned` cookies, a URL alone may not identify the same partition context as the WebView request that created the cookie. Do not treat a successful cleanup as proof that every partitioned copy was removed; use the same WebView context or server-side logout when partition-aware cleanup is required.

### Error handling

Native failures use a small platform-neutral set of stable codes. Use `isCookieManagerError()` before reading `code`:

```ts
import CookieManager, {
  isCookieManagerError,
} from '@preeternal/react-native-cookie-manager';

try {
  await CookieManager.set(url, cookie);
} catch (error) {
  if (isCookieManagerError(error)) {
    switch (error.code) {
      case 'domain_mismatch':
        // The cookie domain cannot be set from this URL.
        break;
      case 'invalid_cookie':
        // Fix the structured cookie input.
        break;
    }
  }
}
```

| Code              | Meaning                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `invalid_url`     | The supplied URL failed the parsing or host check required by that operation.                 |
| `invalid_cookie`  | Cookie input cannot be represented or accepted as a cookie.                                   |
| `domain_mismatch` | The cookie domain does not match the URL host or one of its parent domains.                   |
| `not_supported`   | The requested capability is unavailable on this platform or native provider.                  |
| `storage_error`   | The native cookie store could not complete a read, write, deletion, or persistence operation. |
| `network_error`   | The `getFromResponse()` request failed. No other method performs network I/O.                 |

The human-readable `message` and any native `cause` are diagnostic details and are not stable API. Do not branch on their contents.

v7 does not add a global HTTP(S)-only check to every store operation. URL acceptance otherwise remains delegated to the platform store for compatibility with v6. `getFromResponse()` requires an HTTP(S) URL.

### Cookie shape

```ts
type Cookie = {
  name: string;
  value: string;
  path?: string;
  domain?: string;
  version?: string;
  expires?: string; // ISO 8601 string, e.g. 2015-05-30T12:30:00.00-05:00
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: 'lax' | 'strict' | 'none';
  maxAge?: number; // set() / setMany(): relative lifetime in whole seconds
};

type IOSCookieStore = 'foundation' | 'webKit';

type IOSCookieStoreOptions = {
  /** iOS-only cookie store: `foundation` or `webKit`; Android ignores it. */
  iosCookieStore?: IOSCookieStore;
  /** Android-only; use the same name as `<WebView profile={name} />`. */
  profile?: string;
};

type ClearCookiesOptions = {
  /** `foundation` by default, `webKit`, or both iOS stores; Android ignores it. */
  iosCookieStore?: IOSCookieStore | 'both';
  /** Android-only; use the same name as `<WebView profile={name} />`. */
  profile?: string;
};

type CookieFilter = {
  name?: string;
  domain?: string;
  path?: string;
  secure?: boolean;
};

type CookieReadOptions = IOSCookieStoreOptions & {
  filter?: CookieFilter;
};

type ProfileDeletionFailure = {
  profile: string;
  code: string;
  message: string;
};

type DeleteAllProfilesResult = {
  deleted: ReadonlyArray<string>;
  failed: ReadonlyArray<ProfileDeletionFailure>;
};

type GetCookieOptions = IOSCookieStoreOptions & {
  /** Match against the complete URL; Foundation and Android already do this. */
  match?: 'url';
  /** Further restrict the URL-selected result by cookie attributes. */
  filter?: CookieFilter;
};

type SetCookieOptions = IOSCookieStoreOptions & {
  /** @deprecated Temporary v7 migration escape hatch. */
  validate?: boolean;
};

type RemoveSessionCookiesOptions = {
  // Defaults to 'both'.
  iosCookieStore?: IOSCookieStore | 'both';
  /** Android-only named profile. */
  profile?: string;
};
```

`maxAge` takes precedence over `expires`; `0` or a negative value expires the cookie immediately. Native stores expose the resulting absolute `expires` date when reading, not the original `maxAge`. `sameSite: 'none'` requires `secure: true`. The iOS `HTTPCookie` model represents this unrestricted policy as no explicit SameSite value, so reads may omit `sameSite` after setting `'none'`.

`partitioned` is intentionally not a structured field: creating a partitioned cookie requires top-level site context that this API's cookie URL cannot express consistently across Android and iOS. Prefer receiving it from the server or setting it inside the relevant WebView context.

`Cookies` is keyed by cookie name, so `get()` and `getAll()` retain only the last item when multiple cookies share a name. This legacy behavior is preserved for upstream compatibility. Use `getAsArray()` or `getAllAsArray()` when `domain`/`path` variants must remain separate.

On Android, metadata is populated when the device's Android System WebView provider supports `GET_COOKIE_INFO`. Devices with an older provider fall back to legacy name/value parsing, so `domain`, `path`, `expires`, and `sameSite` may be unavailable, while `secure` and `httpOnly` should not be treated as authoritative.

### WebKit on iOS

- iOS has two stores: `NSHTTPCookieStorage` (used by URLSession) and `WKHTTPCookieStore` (used by WKWebView / `react-native-webview`).
- Pass `{ iosCookieStore: 'webKit' }` to `set()` to use the default WKWebView cookie store. For network-only flows, omit options or select `'foundation'` to use `NSHTTPCookieStorage`.
- To apply a single-store method other than `clearCookies()` to both stores, call it once with `{ iosCookieStore: 'foundation' }` (or omitted options) and once with `{ iosCookieStore: 'webKit' }`. Results are returned separately and are not merged.
- When `sharedCookiesEnabled` copies a cookie between Foundation and the default WebKit store, deleting it from one store can leave a copy in the other. To clear both copies by filter, call `clearCookies()` once with `{ iosCookieStore: 'both' }`; the Promise waits for Foundation and WebKit and rejects if either operation fails.
- `getCookieHeader(url, { iosCookieStore: 'webKit' })` filters cookies from the WebKit store by domain, path, `Secure`, and expiry. A URL alone cannot reproduce WebKit's `SameSite`, partition, or third-party request context, so do not treat it as the exact header of an embedded WebView request.
- `get()` and `getAsArray()` keep their existing WebKit domain-based behavior by default. Pass `{ iosCookieStore: 'webKit', match: 'url' }` to read cookies applicable to the supplied URL, including domain, path, `Secure`, and expiry matching. On iOS 27 and newer, builds made with Xcode 27 or newer use WebKit's native URL lookup. Older iOS versions or builds made with Xcode 26 use the compatible local filter, including when such a build runs on iOS 27. Foundation and Android already use URL-scoped reads, so the option does not change their behavior.
- `match: 'url'` is a specialized option and is usually unnecessary. Omit it for ordinary store inspection; use it when you need to know which WebKit cookies are applicable to one exact URL before a request or WebView navigation.
- Use `clearAllStores()` when logout must remove all cookies from both iOS stores. The library cannot access a non-persistent or custom store owned by a specific WebView.

### Android incognito and authenticated requests

> [!WARNING]
> On Android, an unprofiled `react-native-webview` with `incognito` can clear the default cookie store, including cookies used by React Native Fetch/Axios. Avoid unprofiled `incognito` when native requests depend on those cookies. See [react-native-webview#3988](https://github.com/react-native-webview/react-native-webview/issues/3988).

Named profiles can isolate WebView cookies from unprofiled incognito cleanup when `MULTI_PROFILE` is supported and the profile is successfully assigned. They do not protect default-store cookies used by Fetch/Axios. For a shared session, keep the default profile and avoid unprofiled `incognito`. Also avoid `incognito` on a named profile whose cookies must survive. On unsupported providers, `react-native-webview` may fall back to default; CookieManager rejects explicit profiles with `not_supported`.

### AndroidX WebKit version

Android uses `androidx.webkit:webkit:1.18.0` by default. Most applications do not need to configure it. Bare React Native apps can override the requested version in `android/gradle.properties`:

```properties
react_native_cookie_manager_webkit_version=1.18.0
```

An existing shared override in the root `android/build.gradle` is also honored, including when it configures `react-native-webview`:

```gradle
rootProject.ext.webkitVersion = "1.18.0"
```

The package-specific `gradle.properties` value takes precedence when both are present. Expo apps can set it during prebuild:

```json
{
  "expo": {
    "plugins": [
      [
        "@preeternal/react-native-cookie-manager",
        { "androidWebkitVersion": "1.18.0" }
      ]
    ]
  }
}
```

Versions older than `1.9.0` are unsupported because Android profile APIs such as `ProfileStore` and `Profile.getCookieManager()` were added in AndroidX WebKit `1.9.0`. Gradle may select a higher compatible version when another dependency requires it.

The AndroidX WebKit dependency supplies the compatibility API at compile time; it does not upgrade the Android System WebView installed on the device. At runtime, the installed WebView provider decides whether `GET_COOKIE_INFO` is available. Without it, `get()` and `getAsArray()` still return cookie names and values, but fields such as `domain`, `path`, `expires`, and `sameSite` may be missing from the returned objects. `clearByName()` requires `GET_COOKIE_INFO` and returns `not_supported` when the provider does not expose it. Test the app with the stable provider used in production, and separately with a beta provider when provider changes are part of the release plan.

### Persistence and expiration

- A cookie is persistent only when the server supplies `Expires`/`Max-Age`, or when `set()` receives `expires`/`maxAge`. Native stores enforce expiration; `flush()` does not extend a cookie's lifetime or turn a session cookie into a persistent one.
- On iOS, Foundation persistent cookies survive without a WebView. There is no public iOS flush API, so `flush()` is a no-op.
- On Android, the library automatically flushes the selected WebView profile's cookie store after its mutations. Current WebView implementations may also restore session cookies—cookies without an expiry—after a process restart.

A persistent cookie written with `{ iosCookieStore: 'webKit' }` uses WebKit's default persistent data store. The library keeps a lazy `WKWebView` on that store alive even before the app mounts a WebView. iOS controls when cookie data reaches disk; there is no public WebKit flush API or guarantee against immediate process termination.

On a cold start, the library lazily creates a zero-size `WKWebView` backed by the default data store before WebKit callbacks. Therefore `copyCookies()`, `set()`, `get()`, `getAsArray()`, `getCookieHeader()`, `getAll()`, `getAllAsArray()`, `clearByName()`, `clearCookies()`, and `clearAll()` can be awaited before the app mounts its first WebView. A stalled WebKit callback rejects with `storage_error` after 15 seconds; a callback arriving later is ignored.

A timeout stops waiting; it does not cancel or roll back the native operation. A write or deletion may still take effect later. Reconcile the store before deciding whether to retry. Session cleanup also rejects with `storage_error` if WebKit reading or deletion times out; cookies already removed from either store are not restored.

Await the write before loading a protected page in a normal WebView using the same default data store. Custom or non-persistent stores are outside this API's scope.

Full cleanup with `clearAll({ iosCookieStore: 'webKit' })` or `clearAllStores()` can run before a WebView is mounted because it clears WebKit website data directly. `removeSessionCookies()` can also run before mounting; iOS session cookies are process-scoped and are not expected to survive a restart.

If the app never creates a WebView, use the Foundation store instead by omitting options or selecting `{ iosCookieStore: 'foundation' }`.

On Android, mutation methods automatically flush before their Promises resolve. Calling `flush()` immediately after awaiting `copyCookies()`, `set()`, `setFromResponse()`, `getFromResponse()`, `clearByName()`, `clearCookies()`, `clearAll()`, `clearAllStores()`, or `removeSessionCookies()` is redundant. Pass `{ profile }` to `flush()` only when an external native operation changed that named profile.

Android operations do not change the app-wide `CookieManager.setAcceptCookie()` policy. This flag controls whether WebView instances send and accept cookies; it does not prevent direct cookie-store access. `set()` and `setFromResponse()` can still store or expire cookies while the flag is `false`, and report the native write result after flushing.

The library intentionally does not maintain a separate cookie backup or silently replay cookies on startup. That could resurrect expired or logged-out authentication state and would require the application to choose appropriate secure storage. Prefer server-defined persistent cookies; call `removeSessionCookies()` before the first request or WebView load when the application requires a clean session on launch.

## Examples

- [`example/`](example/) is the Android example and supports both CocoaPods and
  React Native 0.88.2 SwiftPM builds on iOS.

The app demonstrates store selection, iOS invalidations, stable errors,
structured validation, native smoke checks, and persistence across an app
restart.

## Contributing

- [Development workflow](CONTRIBUTING.md#development-workflow)
- [Sending a pull request](CONTRIBUTING.md#sending-a-pull-request)
- [Code of conduct](CODE_OF_CONDUCT.md)

## License

MIT

---

Made with [create-react-native-library](https://github.com/callstack/react-native-builder-bob)
