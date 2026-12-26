[Documentation](../README.md) / Guides

# WebView integration

Choose the session the page should see **before** mounting the WebView. These examples assume a regular persistent WebView and a successful native login.

## First authenticated request

For a standard Android WebView, the default cookie store is already shared with Fetch and Axios. For iOS, copy the session from Foundation to WebKit and wait for completion. This example uses v7.2.0 and assumes the session is named `session`.

```ts
import CookieManager from '@preeternal/react-native-cookie-manager';
import { Platform } from 'react-native';

async function prepareAccountPage() {
  const url = 'https://example.com/account';
  if (Platform.OS === 'ios') {
    const { copied } = await CookieManager.copyCookies(url, {
      ios: { from: 'foundation', to: 'webKit' },
      filter: { name: 'session' },
    });
    if (!copied) throw new Error('No session matches the account URL');
  }
  return { uri: url };
}
```

Call `await prepareAccountPage()` in your sign-in handler. Save the returned object in component state and render the WebView only when that state is ready. Handle failures before navigation. A completed write does not prove the server will accept the session.

If you already have a structured cookie, you can instead [write it](../api/methods.md#set) with `{ iosCookieStore: 'webKit' }`. Android ignores that selector. Use [setMany](../api/methods.md#setmany) if the page needs several cookies.

## Choose how to share cookies

| Scenario | Approach |
| --- | --- |
| Let an iOS WebView handle broad sharing | Enable `sharedCookiesEnabled` in react-native-webview. It can copy other cookies between Foundation and WebKit. |
| Transfer only a specific session | Leave automatic sharing off and [copy matching cookies](copying-cookies.md) once. |
| Use a separate Android account | Bind `<WebView profile="work" />` and pass `{ profile: 'work' }` to CookieManager. See [profile support](../platforms/android.md#profiles). |
| Use a private or custom iOS data store | CookieManager cannot address that WebView's private store. |

## Login inside a WebView

After your app confirms login, transfer the session back to the store used by native requests. This example assumes the Android WebView uses the named profile `work`. Omit that route if it uses the default store.

```ts
await CookieManager.copyCookies('https://example.com/account', {
  ios: { from: 'webKit', to: 'foundation' },
  android: { from: { profile: 'work' }, to: 'default' },
  filter: { name: 'session' },
});
```

On iOS, [change notifications during sign-in](change-listeners.md#finish-sign-in-inside-a-webview) can prompt a fresh read. Notifications can be coalesced and do not establish that login succeeded.

## Logout

If the user [signs out inside a WebView](change-listeners.md#handle-logout-from-a-web-account-page), check whether the native session should end too.

End the server session first. Stop automatic sharing or unmount the WebView before clearing credentials so a surviving copy cannot repopulate a store. [Remove the specific session](filtering-and-deletion.md#remove-a-session) from every store that received it. Check [Android incognito behavior](../platforms/android.md#incognito) before using it for a fresh browsing session.

## Related documentation

- [Store selection](cookie-stores.md)
- [Missing WebView cookies](troubleshooting.md#the-webview-opens-the-login-page)
- [Persistence](persistence.md)
