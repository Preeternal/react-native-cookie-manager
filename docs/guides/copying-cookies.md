[Documentation](../README.md) / Guides

# Copying cookies

Requires v7.2.0. Check the [release notes](../../CHANGELOG.md) for availability. Use a one-time copy to transfer a session between native stores for the **same request URL**. The method leaves the source intact and keeps values out of JavaScript.

Choose where to put the [CookieFilter](../api/types.md#cookiefilter) before copying.

| Selection | Where to put the filter |
| --- | --- |
| [Same rules on both platforms](#shared-filter) | One top-level `filter` alongside `ios` and `android` |
| [Different rules by platform](#different-filters-by-platform) | `ios.filter` and/or `android.filter` inside the platform objects |

**A filter on one platform never applies to the other.** If both platforms are configured and only `ios.filter` is set, Android copies **all URL matches**, including HttpOnly cookies. To skip Android entirely, omit `android`.

Supply at least one platform. Only the current platform runs. An omitted current platform or no matching cookies yields `{ copied: 0 }`. TypeScript rejects mixing shared and platform filters. At runtime the same mistake rejects with `invalid_cookie`.

## Shared filter

After native sign-in, copy just the session needed by the first WebView request. Use the actual destination URL so the path matches.

```ts
const { copied } = await CookieManager.copyCookies(
  'https://example.com/account',
  {
    ios: { from: 'foundation', to: 'webKit' },
    android: { from: 'default', to: { profile: 'work' } },
    filter: { name: 'session', secure: true, hostOnly: true },
  }
);
```

The example expects a host-only session. Omit `hostOnly` if the server can also issue a domain cookie. Wait for the copy before [mounting the WebView](webview.md#first-authenticated-request). On Android, bind it to `profile="work"`. For a default Android WebView, omit the Android route since it already shares the networking store.

## Different filters by platform

Suppose the server issues `ios_session` on iOS and `android_session` on Android. Keep the same stores and put a filter inside each platform. Repeat `secure: true` in both filters because there is no shared base filter.

```ts
await CookieManager.copyCookies(url, {
  ios: {
    from: 'foundation',
    to: 'webKit',
    filter: { name: 'ios_session', secure: true },
  },
  android: {
    from: 'default',
    to: { profile: 'work' },
    filter: { name: 'android_session', secure: true },
  },
});
```

## Completion and conflicts

Matching destination cookies are replaced under the destination store's identity rules. No later changes or deletions propagate. An existing destination cookie can remain after a zero-count copy, so check the count before assuming a session was transferred.

- **iOS** uses Foundation and the default persistent WebKit store. Disable WebView's `sharedCookiesEnabled` for selective copying, since it can independently copy other cookies.
- **Android** requires [`MULTI_PROFILE` and `GET_COOKIE_INFO`](../platforms/android.md#provider-capabilities). Use `'default'` or `{ profile: 'name' }` with distinct endpoints. Named profiles are created on access. Copying into `'default'` can replace the session used by Fetch/Axios.
- **Result** counts completed writes, including replacements. Unrelated destination cookies remain intact. Android flushes once after writing. A `storage_error` can leave earlier writes in place.
- **Partitioned cookies** require context that native stores may omit. Avoid copying them. A detectable partition marker rejects the selection with `not_supported` before writing. A successful copy does not guarantee that a WebView will send a cookie in a particular request context.

## Scope and limits

- The source must match the HTTP(S) URL, including its path. WebKit uses [full URL matching](../platforms/ios.md#url-matching) even though ordinary WebKit reads default to domain matching.
- Use distinct stores. Identical named profiles and empty profile names reject with `invalid_cookie`. Use the literal `'default'` for the shared Android store.
- Keep the original domain and path. Host-only cookies remain limited to the exact host. Copying does not rename a cookie or transfer credentials to a different domain.
- A copy into Android's default profile can affect concurrent requests. Avoid using it as a temporary account switch.
- After a failure, inspect the destination before retrying. Native completion cannot guarantee inclusion in a later third-party request.

## Related documentation

- [copyCookies method](../api/methods.md#copycookies)
- [CookieCopyOptions](../api/types.md#cookiecopyoptions)
- [Filter rules](filtering-and-deletion.md)
