[Documentation](../README.md) / Guides

# Cookie stores

Choose the store used by the next consumer of the cookie. An identical URL can have different sessions in different stores.

| Consumer | iOS | Android |
| --- | --- | --- |
| React Native Fetch or Axios | Foundation | Default profile |
| Regular WebView | Default persistent WebKit | Default profile |
| WebView with an Android profile | iOS ignores `profile` | Named profile when supported and bound |
| Custom or ephemeral iOS WebView | Outside CookieManager's scope | See [Android incognito](../platforms/android.md#incognito) |

## Select a store

Omit options for the default networking store. Use `iosCookieStore: 'webKit'` to address a regular iOS WebView, and use the exact `profile` name from an Android WebView. Each platform ignores the other platform's selector.

```ts
const options = { iosCookieStore: 'webKit', profile: 'work' } as const;
const rows = await CookieManager.getAsArray(url, { ...options, match: 'url' });
```

On Android, reading an unknown profile creates it. A spelling mistake can look like a missing session. If explicit profile support is unavailable, CookieManager rejects with `not_supported`.

## Choose the operation

| Goal | Operation |
| --- | --- |
| Inspect one session | [getAsArray](../api/methods.md#getasarray) with the store selector |
| Transfer selected cookies once | [copyCookies](copying-cookies.md) with explicit source and destination |
| React to store changes | [iOS change notifications](../platforms/ios.md#change-notifications) |
| Remove matching cookies in both iOS stores | [clearCookies](filtering-and-deletion.md#remove-a-session) with `iosCookieStore: 'both'` |
| Remove session cookies only | [removeSessionCookies](../api/methods.md#removesessioncookies) |
| Clear every accessible store | [clearAllStores](../api/methods.md#clearallstores) |

Foundation and WebKit can contain separate copies. Reading one store does not merge their results. WebView's `sharedCookiesEnabled` may copy values independently of CookieManager. A change in one store can therefore appear later in another.

## Related documentation

- [Networking](networking.md)
- [WebView integration](webview.md)
- [Store options](../api/types.md#ioscookiestoreoptions)
