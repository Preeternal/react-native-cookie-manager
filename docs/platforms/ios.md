[Documentation](../README.md) / Platforms

# iOS

## Foundation and WebKit

- `'foundation'` selects `HTTPCookieStorage.shared`, the default for React Native networking. Omit the selector for this store.
- `'webKit'` selects `WKWebsiteDataStore.default().httpCookieStore`. A WebView using a custom or non-persistent store is outside the module's scope.
- `'both'` is available for [clearCookies](../api/methods.md#clearcookies) and [removeSessionCookies](../api/methods.md#removesessioncookies). To compare contents, read each store separately.

## URL matching

For compatibility, WebKit `get()` and `getAsArray()` default to domain matching. A cookie stored for `/admin` may appear when inspecting `/account`. For a request-specific selection, opt in to URL matching.

```ts
const rows = await CookieManager.getAsArray('https://example.com/account', {
  iosCookieStore: 'webKit',
  match: 'url',
  filter: { name: 'session' },
});
```

On iOS 27+ with Xcode 27+, WebKit performs the URL lookup. Older systems or builds use a local domain, path, Secure and expiry check. Foundation already selects by URL. WebKit `getCookieHeader()` and `copyCookies()` use URL matching automatically. A URL alone cannot reproduce SameSite, top-level partition or third-party request context.

## Change notifications

[addCookieChangeListener](../api/methods.md#addcookiechangelistener) watches both Foundation and the default WebKit store. The [event](../api/types.md#cookiechangeevent) tells you **which store changed**. It carries no cookie names or values. Several changes can produce one event.

Subscribe before reading the initial state and call `subscription.remove()` on cleanup. Android throws `not_supported` synchronously when subscribing.

See [React to cookie changes](../guides/change-listeners.md) for a WebView pickup selector, sign-in, Foundation cache invalidation and logout. Use [getAsArray](../api/methods.md#getasarray) for a URL or [getAllAsArray](../api/methods.md#getallasarray) for a store-wide snapshot.

## Cold start

The library lazily keeps a zero-size WebView alive on the default store. You can await reads, writes, copies and cleanup before mounting your first WebView. A stalled WebKit callback rejects with `storage_error` after 15 seconds. A late callback cannot settle the promise twice.

The native change can still take effect after a timeout. Read back the affected cookies before retrying. Full WebKit cleanup removes cookie data directly. If session cleanup fails midway, earlier removals remain in effect.

iOS controls when [persistent cookies reach disk](../guides/persistence.md#when-to-flush). `flush()` is a no-op. Immediate termination can interrupt persistence.

## Related documentation

- [CocoaPods and SwiftPM](../guides/installation.md)
- [WebView integration](../guides/webview.md)
- [CookieChangeEvent](../api/types.md#cookiechangeevent)
