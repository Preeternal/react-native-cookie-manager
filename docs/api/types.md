[Documentation](../README.md) / API reference

# TypeScript types

Types are named exports from `@preeternal/react-native-cookie-manager`. Use `import type` for type-only imports. The examples below show the published TypeScript shapes.

| Topic | Types |
| --- | --- |
| Cookies and filters | [Cookie](#cookie), [Cookies](#cookies), [CookieSameSite](#cookiesamesite), [CookieFilter](#cookiefilter) |
| Stores and operation options | [IOSCookieStore](#ioscookiestore), [IOSCookieStoreOptions](#ioscookiestoreoptions), [AndroidProfileOptions](#androidprofileoptions), [CookieReadOptions](#cookiereadoptions), [GetCookieOptions](#getcookieoptions), [SetCookieOptions](#setcookieoptions), [ClearCookiesOptions](#clearcookiesoptions), [RemoveSessionCookiesOptions](#removesessioncookiesoptions) |
| Copy options and results | [CookieCopyOptions](#cookiecopyoptions), [IOSCookieCopyOptions](#ioscookiecopyoptions), [AndroidCookieCopyOptions](#androidcookiecopyoptions), [AndroidNamedCookieStore](#androidnamedcookiestore), [CookieCopyResult](#cookiecopyresult) |
| Events and profile deletion | [CookieChangeEvent](#cookiechangeevent), [CookieChangeListener](#cookiechangelistener), [DeleteAllProfilesResult](#deleteallprofilesresult), [ProfileDeletionFailure](#profiledeletionfailure) |
| Errors | [CookieManagerError](#cookiemanagererror), [CookieManagerErrorCode](#cookiemanagererrorcode) |

## Cookies and filters

[TypeScript declarations and JSDoc](../../src/NativeCookieManager.ts)

### Cookie

[JSDoc](jsdoc.md#cookie)

Structured input to [set](methods.md#set) and [setMany](methods.md#setmany). Also used for read results. Only `name` and `value` are required.

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | `string` | Exact name, case-sensitive |
| `value` | `string` | Empty string allowed. Can include HttpOnly values on native reads. |
| `domain` | `string` | URL host when omitted. The native write may still produce a domain cookie. |
| `path` | `string` | Scope such as `/` or `/account` |
| `version` | `string` | Legacy version when exposed |
| `expires` | `string` | Absolute ISO 8601 date |
| `maxAge` | `number` | Relative lifetime in whole seconds for writes. Overrides `expires`. |
| `secure` | `boolean` | Secure attribute |
| `httpOnly` | `boolean` | Restricts browser script access. Native reads can still return the value. |
| `sameSite` | [CookieSameSite](#cookiesamesite) | Cross-site policy when exposed |

Read results can contain a calculated `expires` rather than the original `maxAge`. Android [provider capabilities](../platforms/android.md#provider-capabilities) affect read metadata. See [validation](validation.md) for input rules.

`hostOnly` belongs to [CookieFilter](#cookiefilter). It is not a structured write field. There is no structured `partitioned` field because a URL alone cannot identify the partition. Prefer a server response in the relevant WebView context.

### Cookies

[JSDoc](jsdoc.md#cookies)

```ts
type Cookies = Record<string, Cookie>;
```

A map keyed by cookie name. Missing names yield `undefined` at runtime. If several entries share a name, the last selected entry wins. Use [getAsArray](methods.md#getasarray) to preserve them all.

### CookieSameSite

[JSDoc](jsdoc.md#cookiesamesite)

```ts
type CookieSameSite = 'lax' | 'strict' | 'none';
```

Writing `'none'` requires `secure: true`. Foundation may represent an unrestricted cookie without an explicit SameSite policy, so a read can omit this field.

### CookieFilter

[JSDoc](jsdoc.md#cookiefilter)

```ts
type CookieFilter = {
  name?: string;
  domain?: string;
  hostOnly?: boolean;
  path?: string;
  secure?: boolean;
};
```

Supply at least one field. Every supplied field must match. Omitted fields impose no restriction.

| Field | Comparison |
| --- | --- |
| `name` | Exact, non-empty name |
| `domain` | Exact stored domain ignoring case and one leading dot |
| `hostOnly` | v7.2.0. With `domain: 'example.com'`, `true` selects cookies limited to example.com and `false` selects those shared with subdomains. |
| `path` | Exact stored path starting with `/` |
| `secure` | `true` requires Secure. `false` requires its absence. |

On iOS, [clearCookies](methods.md#clearcookies) searches across domains. Include `domain` to target a site. Android permits a name-only read filter on legacy providers. Attribute filters, selective cleanup and copying require `GET_COOKIE_INFO`. See [filtering and deletion](../guides/filtering-and-deletion.md).

## Stores and operation options

[Option declarations](../../src/index.tsx) · [Native store names](../../src/NativeCookieManager.ts)

### IOSCookieStore

[JSDoc](jsdoc.md#ioscookiestore)

```ts
type IOSCookieStore = 'foundation' | 'webKit';
```

Selects Foundation shared storage or the default persistent WebKit store. See [iOS](../platforms/ios.md#foundation-and-webkit).

### IOSCookieStoreOptions

[JSDoc](jsdoc.md#ioscookiestoreoptions)

```ts
type IOSCookieStoreOptions = {
  iosCookieStore?: IOSCookieStore;
  profile?: string;
};
```

Shared store selector. iOS uses `iosCookieStore` and defaults to Foundation. Android uses `profile` and defaults to the shared profile. Both fields are optional. The other platform's selector is ignored.

### AndroidProfileOptions

[JSDoc](jsdoc.md#androidprofileoptions)

```ts
type AndroidProfileOptions = Pick<IOSCookieStoreOptions, 'profile'>;
```

Omit `profile` or pass `''` for the default Android store. Accessing a named profile creates it if absent. iOS ignores this option. See [Android profiles](../platforms/android.md#profiles).

### CookieReadOptions

[JSDoc](jsdoc.md#cookiereadoptions)

```ts
type CookieReadOptions = IOSCookieStoreOptions & { filter?: CookieFilter };
```

Options for [getCookieHeader](methods.md#getcookieheader), [getAll](methods.md#getall) and [getAllAsArray](methods.md#getallasarray). The optional [filter](#cookiefilter) narrows the selected results.

### GetCookieOptions

[JSDoc](jsdoc.md#getcookieoptions)

```ts
type GetCookieOptions = IOSCookieStoreOptions & {
  match?: 'url';
  filter?: CookieFilter;
};
```

Options for [get](methods.md#get) and [getAsArray](methods.md#getasarray). Set `match: 'url'` to apply full [WebKit URL selection](../platforms/ios.md#url-matching). Foundation and Android already use URL selection. Filtering follows selection.

### SetCookieOptions

[JSDoc](jsdoc.md#setcookieoptions)

```ts
type SetCookieOptions = IOSCookieStoreOptions & { validate?: boolean };
```

For structured writes, validation defaults to enabled. The deprecated `validate: false` option is a [v6 migration aid](validation.md#migrating-v6-input). Structural checks still apply.

### ClearCookiesOptions

[JSDoc](jsdoc.md#clearcookiesoptions)

```ts
type ClearCookiesOptions = Omit<IOSCookieStoreOptions, 'iosCookieStore'> & {
  iosCookieStore?: IOSCookieStore | 'both';
};
```

Defaults to Foundation on iOS. `'both'` targets Foundation and default WebKit for [clearCookies](methods.md#clearcookies). Android clears only the selected profile.

### RemoveSessionCookiesOptions

[JSDoc](jsdoc.md#removesessioncookiesoptions)

```ts
type RemoveSessionCookiesOptions = AndroidProfileOptions & {
  iosCookieStore?: IOSCookieStore | 'both';
};
```

Defaults to **both** stores on iOS. Select a single store if needed. On Android, [removeSessionCookies](methods.md#removesessioncookies) defaults to the default profile.

## Copy options and results

[TypeScript declarations and JSDoc](../../src/copyOptions.ts)

### CookieCopyOptions

[JSDoc](jsdoc.md#cookiecopyoptions)

[copyCookies](methods.md#copycookies) requires at least one route. The current platform runs its matching route. If omitted, it resolves with zero writes.

| Field | Type | Rule |
| --- | --- | --- |
| `ios` | [IOSCookieCopyOptions](#ioscookiecopyoptions) | Required when `android` is absent |
| `android` | [AndroidCookieCopyOptions](#androidcookiecopyoptions) | Required when `ios` is absent |
| `filter` | [CookieFilter](#cookiefilter) | Optional shared selection. Excludes route-level filters. |

Use either `filter` or [`ios.filter` and `android.filter`](../guides/copying-cookies.md#different-filters-by-platform). If you configure both platforms and specify only `ios.filter`, Android copies all cookies matching the URL.

```ts
import type { CookieCopyOptions } from '@preeternal/react-native-cookie-manager';

const routes = {
  ios: { from: 'foundation', to: 'webKit' },
  android: { from: 'default', to: { profile: 'work' } },
  filter: { name: 'session', secure: true },
} satisfies CookieCopyOptions;
```

### IOSCookieCopyOptions

[JSDoc](jsdoc.md#ioscookiecopyoptions)

Set `from` and `to` to opposite [IOSCookieStore](#ioscookiestore) values, either `'foundation'` → `'webKit'` or the reverse. Optional `filter` accepts [CookieFilter](#cookiefilter) when no shared filter is present.

### AndroidCookieCopyOptions

[JSDoc](jsdoc.md#androidcookiecopyoptions)

Set `from` and `to` to distinct endpoints. Each accepts `'default'` or an [AndroidNamedCookieStore](#androidnamedcookiestore). At least one must be named. Optional `filter` accepts [CookieFilter](#cookiefilter) when no shared filter is present. See [copying cookies](../guides/copying-cookies.md).

### AndroidNamedCookieStore

[JSDoc](jsdoc.md#androidnamedcookiestore)

```ts
type AndroidNamedCookieStore = { profile: string };
```

A named copy endpoint. Use a non-blank profile name. Android reserves `"Default"`. To target the shared store, pass the literal `'default'` instead of an object.

### CookieCopyResult

[JSDoc](jsdoc.md#cookiecopyresult)

```ts
type CookieCopyResult = { copied: number };
```

Number of completed native writes, including replacements. A copy does not remove the source or synchronize subsequent changes.

## Events and profile deletion

[Event and profile types](../../src/NativeCookieManager.ts) · [Listener declaration](../../src/index.tsx)

### CookieChangeEvent

[JSDoc](jsdoc.md#cookiechangeevent)

```ts
type CookieChangeEvent = { iosCookieStore: IOSCookieStore };
```

An iOS invalidation identifying the changed store. Events may be coalesced. [Read the affected store and update the UI](../guides/change-listeners.md#show-the-pickup-location-selected-in-a-webview).

### CookieChangeListener

[JSDoc](jsdoc.md#cookiechangelistener)

```ts
type CookieChangeListener = (event: CookieChangeEvent) => void;
```

Passed to [addCookieChangeListener](methods.md#addcookiechangelistener). The method returns a React Native `EventSubscription`. Call `remove()` during cleanup.

### DeleteAllProfilesResult

[JSDoc](jsdoc.md#deleteallprofilesresult)

```ts
type DeleteAllProfilesResult = {
  deleted: ReadonlyArray<string>;
  failed: ReadonlyArray<ProfileDeletionFailure>;
};
```

[deleteAllProfiles](methods.md#deleteallprofiles) reports accepted profile names in `deleted` and individual failures in `failed`. The default profile is excluded from both lists.

### ProfileDeletionFailure

[JSDoc](jsdoc.md#profiledeletionfailure)

```ts
type ProfileDeletionFailure = {
  profile: string;
  code: string;
  message: string;
};
```

The profile name, failure code and diagnostic message for one unsuccessful deletion. See [retrying profile deletion](../platforms/android.md#delete-profiles).

## Errors

[TypeScript declarations and JSDoc](../../src/errors.ts)

### CookieManagerError

[JSDoc](jsdoc.md#cookiemanagererror)

```ts
type CookieManagerError = Error & { readonly code: CookieManagerErrorCode };
```

Use [isCookieManagerError](errors.md#iscookiemanagererror) to narrow a caught value. Branch on `code`. Messages can change.

### CookieManagerErrorCode

[JSDoc](jsdoc.md#cookiemanagererrorcode)

```ts
type CookieManagerErrorCode =
  | 'invalid_url'
  | 'invalid_cookie'
  | 'domain_mismatch'
  | 'not_supported'
  | 'storage_error'
  | 'network_error';
```

The six stable values are listed in the [error reference](errors.md#stable-codes).

## Related documentation

- [Methods](methods.md)
- [Filter rules](../guides/filtering-and-deletion.md)
- [Error handling](errors.md)
