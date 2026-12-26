[Documentation](../README.md) / Guides

# Persistence and expiration

## Choose a lifetime

A session cookie has no explicit expiry. For a persistent cookie, let the server supply `Expires` or `Max-Age`, or provide `expires` or `maxAge` in a structured write.

```ts
await CookieManager.set(url, {
  name: 'theme',
  value: 'dark',
  path: '/',
  maxAge: 7 * 24 * 60 * 60,
});
```

`maxAge` is measured in whole seconds and takes precedence over `expires`. Zero or a negative value expires a matching cookie immediately. Use the same name, domain scope and path as the original. Reads can expose the resulting absolute expiry instead of the original lifetime.

## What survives a restart?

| Store | Behavior |
| --- | --- |
| iOS Foundation | Persistent cookies can survive without a WebView. Session cookies are process-scoped. |
| Default WebKit | iOS controls disk writes. Immediate termination can interrupt persistence. See [cold start](../platforms/ios.md#cold-start). |
| Android WebView | The provider can restore even session cookies after a process restart. Profiles have separate stores. |

CookieManager keeps no separate backup and never replays cookies at startup. The native store controls expiration and eviction.

## When to flush

Library mutations already wait for Android persistence. Use [flush](../api/methods.md#flush) after an external native write to the same profile. iOS exposes no public flush operation. Flushing never extends a lifetime or makes a session cookie persistent.

## Start with a clean session

If the app requires a fresh session at launch, run this before the first request or WebView load.

```ts
const removed = await CookieManager.removeSessionCookies();
```

This clears both iOS stores and the default Android profile. Repeat with `{ profile: 'work' }` on Android for another account. Persistent cookies are retained. To end a persistent session, [clear it explicitly](filtering-and-deletion.md#remove-a-session) after server logout.

## Related documentation

- [Cookie attributes](../api/types.md#cookie)
- [Store selection](cookie-stores.md)
- [Troubleshooting](troubleshooting.md)
