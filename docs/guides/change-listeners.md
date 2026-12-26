[Documentation](../README.md) / Guides

# React to cookie changes on iOS

Use [addCookieChangeListener](../api/methods.md#addcookiechangelistener) when another part of the app can change cookies while your screen stays open. If your own code just called `set()`, await that call directly.

Each [event](../api/types.md#cookiechangeevent) identifies a store. It cannot tell you which site changed, which cookie changed or whether it was added or removed. Several changes can produce a single notification. Subscribe before the first read and unsubscribe when the screen closes. On Android, subscribing throws `not_supported` synchronously.

## Show the pickup location selected in a WebView

A shop lets customers choose a pickup location on a web map. The checkout screen has a native order summary above the map. The site saves the selected location in a single `pickup_store` cookie visible at `/checkout`.

Mount this label in the native summary. It reads the existing selection, follows changes while the map is open and resets when the customer clears the selection.

```tsx
import { useEffect, useState } from 'react';
import { Platform, Text } from 'react-native';
import CookieManager from '@preeternal/react-native-cookie-manager';

const url = 'https://shop.example.com/checkout';
const locations = new Map([
  ['101', 'Central Station'],
  ['205', 'West Market'],
]);

export function PickupLocation() {
  const [label, setLabel] = useState('Checking pickup location…');

  useEffect(() => {
    if (Platform.OS !== 'ios') return;

    async function refresh() {
      try {
        const [store] = await CookieManager.getAsArray(url, {
          iosCookieStore: 'webKit',
          match: 'url',
          filter: { name: 'pickup_store' },
        });
        const location = store && locations.get(store.value);
        setLabel(location ?? 'Choose a pickup location');
      } catch {
        setLabel('Pickup location unavailable');
      }
    }

    const subscription = CookieManager.addCookieChangeListener(
      ({ iosCookieStore }) => {
        if (iosCookieStore === 'webKit') void refresh();
      }
    );
    void refresh();

    return () => subscription.remove();
  }, []);

  return Platform.OS === 'ios' ? <Text>{label}</Text> : null;
}
```

Use the URL where the site consumes the preference. [URL matching](../platforms/ios.md#url-matching) excludes cookies scoped to other paths. If reads can overlap, serialize them or discard stale results in your data layer.

## Finish sign-in inside a WebView

A customer signs in during checkout. The native app needs the same session for its next API request.

1. During sign-in, listen for `'webKit'` changes. In the example above, change the filter to `{ name: 'session' }` and use the protected account URL. A matching cookie means the app can check the session. An old cookie may already exist when the screen opens.
2. Wait for the site's successful login callback or verify the account in the WebView. If the site provides a reliable completion callback, you can skip the listener entirely.
3. Stop listening and [copy the confirmed session to Foundation](webview.md#login-inside-a-webview) once. Check that the copy wrote a cookie, then request the current account through [native networking](networking.md#after-a-fetch-or-axios-request). Show the signed-in screen only after the server confirms the expected account.

Avoid copying on every notification. Unrelated analytics cookies also trigger events, and writing to the other store can trigger another notification.

## Refresh a cached account after native requests

A customer switches accounts in a native flow while the profile tab remains mounted. A [Fetch or Axios response](networking.md#after-a-fetch-or-axios-request) can replace the Foundation session without changing WebKit.

If your app caches the current account, mark that entry stale on Foundation changes. With TanStack Query v5, place this effect in the component that owns the account cache. Use the same query key as your account screen.

```tsx
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import CookieManager from '@preeternal/react-native-cookie-manager';

export function AccountCacheListener() {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (Platform.OS !== 'ios') return;

    const subscription = CookieManager.addCookieChangeListener(
      ({ iosCookieStore }) => {
        if (iosCookieStore === 'foundation') {
          void queryClient.invalidateQueries({
            queryKey: ['currentAccount'],
            refetchType: 'none',
          });
        }
      }
    );
    return () => subscription.remove();
  }, [queryClient]);

  return null;
}
```

Mount this component once inside your query provider. Refetch the stale query when the profile screen gains focus. Deferring the request avoids a loop if the account endpoint rotates a cookie on every response. On an explicit account switch, clear the previous user's private data immediately in the switch handler.

## Handle logout from a web account page

A customer signs out inside a WebView after the app copied the session to Foundation. When WebKit changes, reread the session at the protected URL. If a previously present cookie disappears, check the site's logout signal or verify the session with the server. A failed cookie read means the state is unknown.

A [one-time copy](copying-cookies.md) leaves the two stores independent. If your product signs out everywhere, [clear the matching session in both stores](filtering-and-deletion.md#remove-a-session) after logout is confirmed. Also handle unauthorized API responses directly. A server can revoke a session without changing a local cookie.
