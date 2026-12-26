[Documentation](../README.md) / Guides

# Filtering and deletion

Use [CookieFilter](../api/types.md#cookiefilter) to narrow a read, a copy or a deletion. Every supplied field must match. An empty filter rejects with `invalid_cookie`.

## Find same-name cookies

A request to `/account/profile` can match two cookies called `session`, one stored at `/` and one at `/account`. Inspect the array before deciding which one to remove.

```ts
const url = 'https://example.com/account/profile';
const sessions = await CookieManager.getAsArray(url, {
  match: 'url',
  filter: { name: 'session' },
});
const account = sessions.find((cookie) => cookie.path === '/account');
```

Filtering happens after store or URL selection and before a map collapses duplicate names or a header is assembled. `get()` retains the last matching entry per name. The array preserves both. If you need the stored path on Android, check [provider support](../platforms/android.md#provider-capabilities).

## Exact host or subdomains

For a stored domain of `example.com`, the following filters select different scopes.

| Filter | Selected cookies |
| --- | --- |
| `{ domain: 'example.com' }` | Both host-only and domain cookies for that stored domain |
| `{ domain: 'example.com', hostOnly: true }` | Only cookies limited to example.com |
| `{ domain: 'example.com', hostOnly: false }` | Only cookies that also cover subdomains such as shop.example.com |

The domain comparison ignores case and one leading dot. It does not select entries stored specifically for `shop.example.com`. The `hostOnly` field was added in v7.2.0. It describes a stored cookie's scope. The independent `match: 'url'` option changes how WebKit selects candidates for reads.

## Remove a session

**On iOS the URL does not limit `clearCookies()`.** A filter containing only `{ name: 'session' }` can delete that name for every site in the selected store. Include the stored domain to limit cleanup. Android first narrows the search to cookies visible at the supplied URL.

```ts
await CookieManager.clearCookies(
  'https://example.com/account/profile',
  { name: 'session', domain: 'example.com', path: '/account', hostOnly: true },
  { iosCookieStore: 'both', profile: 'work' }
);
```

This targets both iOS stores and only the Android `work` profile. Omit `profile` for the default Android store. For Android, a root URL cannot reach an `/account` cookie. Use an HTTPS URL for Secure cookies. Both iOS operations finish before the promise settles. If either fails, earlier deletions remain in effect.

## Choose the smallest cleanup

| Method | Scope |
| --- | --- |
| [clearByName](../api/methods.md#clearbyname) | All matching paths for the host on iOS, URL-visible variants on Android |
| [clearCookies](../api/methods.md#clearcookies) | All supplied filter fields |
| [removeSessionCookies](../api/methods.md#removesessioncookies) | Session cookies, both iOS stores by default |
| [clearAll](../api/methods.md#clearall) | All sites in one store or profile |
| [clearAllStores](../api/methods.md#clearallstores) | Both iOS stores or all accessible Android profiles |
| [deleteProfile](../api/methods.md#deleteprofile) | A named Android profile including its other data |

Android requires `GET_COOKIE_INFO` for both selective deletion methods. A name-only read can still work without it.

## Partitioned cookies

The filter has no partition key. A URL alone may not identify the top-level site that created a partitioned cookie. For partition-aware logout, use the original WebView context and invalidate the session on the server. A successful cleanup cannot establish that all partitioned copies were removed.

## Related documentation

- [CookieFilter](../api/types.md#cookiefilter)
- [WebView logout](webview.md#logout)
- [Android profile deletion](../platforms/android.md#delete-profiles)
