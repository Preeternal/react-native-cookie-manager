[Documentation](../README.md) / Guides

# Networking

## After a Fetch or Axios request

Standard React Native networking stores response cookies in Foundation on iOS and the default WebView profile on Android. The same store selection applies when TanStack Query or RTK Query calls these clients. Check the client's credential settings if your app disables cookies.

```ts
import CookieManager from '@preeternal/react-native-cookie-manager';

const url = 'https://example.com/account';
await fetch(url);
const sessions = await CookieManager.getAsArray(url, {
  filter: { name: 'session' },
});
```

Read with the URL of the next request. A cookie scoped to `/account` can be absent when reading `/login`, even if the login response set it. A store read can also include cookies from earlier responses.

## Build a Cookie request header

For a custom client that needs an explicit header, use [getCookieHeader](../api/methods.md#getcookieheader). It preserves duplicate names and returns an empty string when nothing matches.

```ts
const header = await CookieManager.getCookieHeader(url);
const headers = header ? { Cookie: header } : {};
```

Recalculate the header for each redirect target. Forwarding an existing header to another host can disclose the session. Keep request credentials out of logs.

## Import a Set-Cookie response header

`setFromResponse()` is an advanced API for importing a raw `Set-Cookie` header from a custom HTTP client that does not share React Native's cookie store. It is normally unnecessary with Fetch or Axios. Call it once for each `Set-Cookie` header value.

```ts
await CookieManager.setFromResponse(
  'https://example.com',
  'session=abc123; Path=/; Secure; HttpOnly'
);
```

Semicolons delimit attributes. They cannot escape a semicolon inside a value. Empty headers and headers containing CR, LF, or NUL reject before reaching the native store.

Use the URL that produced each response, including intermediate redirects. Preserve separate header lines. An `Expires` date can itself contain a comma.

See [raw header validation](../api/validation.md#raw-headers) and [setFromResponse](../api/methods.md#setfromresponse) for input requirements.

## Android profile isolation

A [named WebView profile](../platforms/android.md#profiles) does not reconfigure Fetch or Axios. To keep requests isolated, the transport must avoid default cookies, import every response cookie into the chosen profile and repeat URL selection across redirects. Passing one custom header alone cannot provide this isolation. Copying temporary credentials into the default profile can mix sessions with concurrent requests.

## Legacy getFromResponse

[`getFromResponse(url)`](../api/methods.md#getfromresponse) performs its own GET. Calling it after Fetch makes a second request. The result contains final-response cookies only, with no status, body, custom headers, cancellation or choice of HTTP method.

On Android, redirect cookies are applied before the next request. A rejected or timed-out write stops processing with `storage_error`. A timeout cancels queued writes. Writes already submitted to WebView can still complete.

## Related documentation

- [Refresh a cached account with TanStack Query on iOS](change-listeners.md#refresh-a-cached-account-after-native-requests)
- [Cookie stores](cookie-stores.md)
- [WebView integration](webview.md)
- [Response errors](../api/errors.md)
