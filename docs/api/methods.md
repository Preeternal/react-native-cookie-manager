[Documentation](../README.md) / API reference

# CookieManager methods

Import the default object and call its methods inside an async function. Use the setup below for each example. Choose an individual operation to try. The cleanup and profile deletion examples remove data.

```ts
import CookieManager from '@preeternal/react-native-cookie-manager';

const url = 'https://example.com/account';
```

## Find a method

| Task | Methods |
| --- | --- |
| Reading | [get](#get), [getAsArray](#getasarray), [getCookieHeader](#getcookieheader), [getAll](#getall), [getAllAsArray](#getallasarray) |
| Writing and copying | [set](#set), [setMany](#setmany), [copyCookies](#copycookies), [setFromResponse](#setfromresponse) |
| Cleanup | [clearByName](#clearbyname), [clearCookies](#clearcookies), [removeSessionCookies](#removesessioncookies), [clearAll](#clearall), [clearAllStores](#clearallstores) |
| Profiles and persistence | [flush](#flush), [deleteProfile](#deleteprofile), [deleteAllProfiles](#deleteallprofiles) |
| Change notifications | [addCookieChangeListener](#addcookiechangelistener) |
| Legacy networking | [getFromResponse](#getfromresponse) |

The named export [isCookieManagerError](errors.md#iscookiemanagererror) narrows caught errors. See [stable codes](errors.md#stable-codes).

## Conventions

- Omitted selectors use Foundation on iOS and the default WebView profile on Android, except where noted. [Choose a store](../guides/cookie-stores.md).
- Signatures show the preferred options overloads from the [TypeScript API](../../src/index.tsx). Where available, the deprecated positional boolean selects WebKit (`true`) or Foundation (`false`) throughout v7. See [migration](../guides/migration.md).
- A completed write does not guarantee that a server will accept the session. Check boolean results and avoid logging cookie values.

## Reading

### get

[JSDoc](jsdoc.md#get) · **iOS and Android** · [`GetCookieOptions`](types.md#getcookieoptions) · [`Cookies`](types.md#cookies)

`get(url: string, options?: GetCookieOptions): Promise<Cookies>`

Returns cookies keyed by name, or `{}` for no matches. The last selected cookie wins when names repeat. On iOS WebKit, set `match: 'url'` for path, Secure and expiry checks. The default WebKit lookup matches by domain.

```ts
const cookies = await CookieManager.get(url, { filter: { name: 'theme' } });
const theme = cookies.theme?.value;
```

### getAsArray

[JSDoc](jsdoc.md#getasarray) · **iOS and Android** · [`GetCookieOptions`](types.md#getcookieoptions) · [`Cookie`](types.md#cookie)

`getAsArray(url: string, options?: GetCookieOptions): Promise<ReadonlyArray<Cookie>>`

Returns all selected entries including same-name variants, or `[]`. The [filter](../guides/filtering-and-deletion.md) runs after URL or domain selection. Metadata availability depends on the Android WebView provider.

```ts
const sessions = await CookieManager.getAsArray(url, {
  iosCookieStore: 'webKit',
  match: 'url',
  filter: { name: 'session' },
});
```

### getCookieHeader

[JSDoc](jsdoc.md#getcookieheader) · **iOS and Android** · [`CookieReadOptions`](types.md#cookiereadoptions)

`getCookieHeader(url: string, options?: CookieReadOptions): Promise<string>`

Builds a `Cookie` request-header value for the URL. Preserves duplicate names and returns `''` for no matches. Filtering happens before assembly. The result cannot reproduce a WebView's third-party, SameSite or partition context. See [custom HTTP clients](../guides/networking.md#build-a-cookie-request-header).

```ts
const header = await CookieManager.getCookieHeader(url, {
  filter: { name: 'session' },
});
```

### getAll

[JSDoc](jsdoc.md#getall) · **iOS only** · [`CookieReadOptions`](types.md#cookiereadoptions) · [`Cookies`](types.md#cookies)

`getAll(options?: CookieReadOptions): Promise<Cookies>`

Reads every domain in one store. Returns a map keyed by name, or `{}`. Filtering happens before duplicate names collapse. Android rejects with `not_supported`.

```ts
const preferences = await CookieManager.getAll({
  filter: { domain: 'example.com' },
});
```

### getAllAsArray

[JSDoc](jsdoc.md#getallasarray) · **iOS only** · [`CookieReadOptions`](types.md#cookiereadoptions) · [`Cookie`](types.md#cookie)

`getAllAsArray(options?: CookieReadOptions): Promise<ReadonlyArray<Cookie>>`

Returns a snapshot of one store across all domains, preserving same-name cookies. No matches yield `[]`. Android rejects with `not_supported`.

```ts
const rows = await CookieManager.getAllAsArray({
  iosCookieStore: 'webKit',
  filter: { domain: 'example.com', path: '/' },
});
```

## Writing and copying

### set

[JSDoc](jsdoc.md#set) · **iOS and Android** · [`Cookie`](types.md#cookie) · [`SetCookieOptions`](types.md#setcookieoptions)

`set(url: string, cookie: Cookie, options?: SetCookieOptions): Promise<boolean>`

[Validates](validation.md) one cookie and writes it in the context of `url`. iOS returns `true` after completion. Android returns the provider's acceptance result after flushing. A resolved `false` means the provider refused the write.

```ts
const accepted = await CookieManager.set(url, {
  name: 'theme',
  value: 'dark',
  path: '/',
  secure: true,
});
```

### setMany

[JSDoc](jsdoc.md#setmany) · **iOS and Android** · [`Cookie`](types.md#cookie) · [`SetCookieOptions`](types.md#setcookieoptions)

```text
setMany(
  url: string,
  cookies: ReadonlyArray<Cookie>,
  options?: SetCookieOptions
): Promise<boolean>
```

Prepares the whole batch before the first write and stores items in order. Resolves to `true` on completion, including for an empty array. Android flushes once for a non-empty batch. A storage failure can leave earlier cookies in place. Diagnostics include the index and name when available.

```ts
await CookieManager.setMany(url, [
  { name: 'theme', value: 'dark', path: '/' },
  { name: 'layout', value: 'compact', path: '/account' },
]);
```

### copyCookies

[JSDoc](jsdoc.md#copycookies) · **iOS and Android · v7.2.0** · [`CookieCopyOptions`](types.md#cookiecopyoptions) · [`CookieCopyResult`](types.md#cookiecopyresult)

`copyCookies(url: string, options: CookieCopyOptions): Promise<CookieCopyResult>`

Copies cookies matching one HTTP(S) URL between distinct native stores. Configure at least one platform. Returns `{ copied }` counting completed writes, including replacements. No matches or an omitted active platform yields zero. The source remains intact.

Choose **one** filter layout per call. A top-level `filter` applies to every configured platform. Alternatively, use `ios.filter` and `android.filter` independently. A configured platform without an applicable filter copies **all URL matches**. [Compare filter examples](../guides/copying-cookies.md#different-filters-by-platform).

Android requires `MULTI_PROFILE` and `GET_COOKIE_INFO`. Detectable partitioned cookies reject with `not_supported`. A write failure can leave a partial copy. See [directions, conflicts and limitations](../guides/copying-cookies.md).

```ts
const { copied } = await CookieManager.copyCookies(url, {
  ios: { from: 'foundation', to: 'webKit' },
  android: { from: 'default', to: { profile: 'work' } },
  filter: { name: 'session', secure: true },
});
```

For different session names, move the filters inside the platform objects.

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

### setFromResponse

[JSDoc](jsdoc.md#setfromresponse) · **iOS and Android** · [`AndroidProfileOptions`](types.md#androidprofileoptions)

```text
setFromResponse(
  url: string,
  cookieHeader: string,
  options?: AndroidProfileOptions
): Promise<boolean>
```

Parses one raw `Set-Cookie` header value. Pass the response URL and call once per header. iOS uses Foundation and resolves to `true` after processing. Android returns the selected profile's acceptance result after flushing. See [header validation](validation.md#raw-headers).

```ts
const accepted = await CookieManager.setFromResponse(
  url,
  'theme=dark; Path=/; Secure; SameSite=Lax'
);
```

## Cleanup

### clearByName

[JSDoc](jsdoc.md#clearbyname) · **iOS and Android** · [`IOSCookieStoreOptions`](types.md#ioscookiestoreoptions)

```text
clearByName(
  url: string,
  name: string,
  options?: IOSCookieStoreOptions
): Promise<boolean>
```

Removes cookies with the exact name. Returns whether any were removed. iOS searches matching domains across paths. Android requires `GET_COOKIE_INFO` and only removes variants visible at the URL. Use a path that reaches the cookie.

```ts
const removed = await CookieManager.clearByName(url, 'theme');
```

### clearCookies

[JSDoc](jsdoc.md#clearcookies) · **iOS and Android** · [`CookieFilter`](types.md#cookiefilter) · [`ClearCookiesOptions`](types.md#clearcookiesoptions)

```text
clearCookies(
  url: string,
  filter: CookieFilter,
  options?: ClearCookiesOptions | boolean
): Promise<void>
```

Removes all entries matching a non-empty filter. Resolves without a value even when nothing matches. **On iOS, the URL is validated but every domain in the selected store is searched.** Include `domain` for site-specific cleanup. The `'both'` option awaits both iOS stores and rejects if either fails.

Android requires `GET_COOKIE_INFO`, searches only URL-visible cookies and flushes removals. See [deletion scope](../guides/filtering-and-deletion.md#remove-a-session).

```ts
await CookieManager.clearCookies(
  url,
  { name: 'session', domain: 'example.com', path: '/account' },
  { iosCookieStore: 'both' }
);
```

### removeSessionCookies

[JSDoc](jsdoc.md#removesessioncookies) · **iOS and Android** · [`RemoveSessionCookiesOptions`](types.md#removesessioncookiesoptions)

`removeSessionCookies(options?: RemoveSessionCookiesOptions): Promise<boolean>`

Removes session cookies while preserving persistent ones. Returns whether any were removed. The default includes **both iOS stores** and only the default Android profile. Narrow the iOS selection or choose a named Android profile explicitly.

```ts
const removed = await CookieManager.removeSessionCookies({
  iosCookieStore: 'webKit',
  profile: 'work',
});
```

### clearAll

[JSDoc](jsdoc.md#clearall) · **iOS and Android** · [`IOSCookieStoreOptions`](types.md#ioscookiestoreoptions)

`clearAll(options?: IOSCookieStoreOptions): Promise<boolean>`

Removes cookies for **all sites** in one store. Defaults to Foundation or the default Android profile. iOS returns `true` on completion. Android returns whether the store contained cookies to remove.

```ts
const result = await CookieManager.clearAll({ iosCookieStore: 'webKit' });
```

### clearAllStores

[JSDoc](jsdoc.md#clearallstores) · **iOS and Android**

`clearAllStores(): Promise<boolean>`

Clears cookies for **all sites and accounts** in both accessible iOS stores or every accessible Android profile, including the default. Profile definitions remain. Resolves to `true` even for empty stores. A failure can leave some stores cleared.

```ts
await CookieManager.clearAllStores();
```

## Profiles and persistence

### flush

[JSDoc](jsdoc.md#flush) · **Android · no-op on iOS** · [`AndroidProfileOptions`](types.md#androidprofileoptions)

`flush(options?: AndroidProfileOptions): Promise<void>`

Waits for the selected Android profile to flush its cookies to persistent storage. Resolves without a value. Library writes already flush. Use after external native changes. See [persistence](../guides/persistence.md).

```ts
await CookieManager.flush({ profile: 'work' });
```

### deleteProfile

[JSDoc](jsdoc.md#deleteprofile) · **Android only**

`deleteProfile(profile: string): Promise<boolean>`

Deletes a named WebView profile **including data beyond cookies**. Unmount its WebViews first. Returns `true` if deletion was accepted or `false` if absent. Disk cleanup may continue. The default profile cannot be deleted. [Loaded profiles](../platforms/android.md#delete-profiles) may require a retry after restart.

```ts
const accepted = await CookieManager.deleteProfile('work');
```

### deleteAllProfiles

[JSDoc](jsdoc.md#deleteallprofiles) · **Android only** · [`DeleteAllProfilesResult`](types.md#deleteallprofilesresult)

`deleteAllProfiles(): Promise<DeleteAllProfilesResult>`

Attempts deletion of every named profile. Preserves the default. Each name appears once in `deleted` or `failed`. With no named profiles both arrays are empty. Enumeration failures and missing platform support reject the operation.

```ts
const { deleted, failed } = await CookieManager.deleteAllProfiles();
const retryNames = failed.map((item) => item.profile);
```

## Change notifications

### addCookieChangeListener

[JSDoc](jsdoc.md#addcookiechangelistener) · **iOS only** · [`CookieChangeListener`](types.md#cookiechangelistener)

`addCookieChangeListener(listener: CookieChangeListener): EventSubscription`

Subscribes to Foundation and default WebKit changes. Returns a React Native subscription synchronously. The callback identifies the store. Read it again for current values. Notifications may be coalesced. Call `remove()` when finished. Android throws `not_supported` synchronously. See the [listener examples for WebView and native requests](../guides/change-listeners.md).

```ts
const subscription = CookieManager.addCookieChangeListener(
  ({ iosCookieStore }) => {
    console.info('Cookie store changed', iosCookieStore);
  }
);
// When the listener is no longer needed
subscription.remove();
```

## Legacy networking

### getFromResponse

[JSDoc](jsdoc.md#getfromresponse) · **iOS and Android · deprecated** · [`AndroidProfileOptions`](types.md#androidprofileoptions) · [`Cookies`](types.md#cookies)

`getFromResponse(url: string, options?: AndroidProfileOptions): Promise<Cookies>`

Performs a new HTTP(S) GET and returns final-response cookies keyed by name. It uses Foundation or the selected Android profile. Calling it after an existing request makes a second request. Prefer [Fetch followed by a store read](../guides/networking.md#after-a-fetch-or-axios-request).

Android v7.2.0 rejects with `storage_error` on refused or timed-out writes, including redirect cookies. Earlier writes may remain. Request failures use `network_error`.

```ts
const responseCookies = await CookieManager.getFromResponse(url);
```

## Related documentation

- [Type reference](types.md)
- [Validation](validation.md)
- [Errors](errors.md)
