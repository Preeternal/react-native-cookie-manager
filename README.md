# @preeternal/react-native-cookie-manager

[![npm version](https://img.shields.io/npm/v/@preeternal/react-native-cookie-manager.svg)](https://www.npmjs.com/package/@preeternal/react-native-cookie-manager)
[![npm downloads](https://img.shields.io/npm/dm/@preeternal/react-native-cookie-manager.svg)](https://www.npmjs.com/package/@preeternal/react-native-cookie-manager)
[![Patreon](https://img.shields.io/endpoint?url=https%3A%2F%2Fshieldsio-patreon.vercel.app%2Fapi%2F%3Fusername%3Dpreeternal%26type%3Dpatrons)](https://www.patreon.com/preeternal)

Read, write and clear native HTTP cookies in React Native. Prepare a WebView for its first authenticated request, keep accounts in separate Android profiles, or remove one site's session without signing out of every site.

[Documentation](docs/README.md) · [API reference](docs/api/methods.md) · [Migration](docs/guides/migration.md) · [Changelog](CHANGELOG.md)

## Features

- Native Swift and Kotlin TurboModule with TypeScript documentation in your editor
- iOS Foundation and WebKit stores, change notifications and URL matching
- Android WebView profiles for separate accounts
- Ordered batch writes, filtered reads and selective deletion
- [One-time cookie copying](docs/guides/copying-cookies.md) between stores or profiles

## Installation

Version 7 requires the **React Native New Architecture**. Use v6.x if your app still needs the legacy bridge. For Expo, use a [development build](docs/platforms/expo.md).

```sh
npm install @preeternal/react-native-cookie-manager
```

For CocoaPods projects, run `cd ios && bundle exec pod install`. For SwiftPM, follow the [iOS installation steps](docs/guides/installation.md#swift-package-manager). Rebuild your native app after installation or upgrades.

## Quick start

This example uses a preference cookie in the default store. No network request is needed.

```ts
import CookieManager from '@preeternal/react-native-cookie-manager';

const url = 'https://example.com/account';
const accepted = await CookieManager.set(url, {
  name: 'theme',
  value: 'dark',
  path: '/',
  secure: true,
});

if (accepted) {
  const cookies = await CookieManager.get(url);
  const theme = cookies.theme?.value; // 'dark'
}
```

After signing in with Fetch or Axios, [read the server's cookies](docs/guides/networking.md) directly. The native client usually stores them for you.

## Share a login with a WebView

**Requires v7.2.0.** Check the [release notes](CHANGELOG.md) before using `copyCookies()` or `hostOnly`.

After native sign-in, copy the session before mounting the WebView. This example targets the default persistent WebKit store on iOS and a WebView with `profile="work"` on Android.

```ts
const { copied } = await CookieManager.copyCookies(url, {
  ios: { from: 'foundation', to: 'webKit' },
  android: { from: 'default', to: { profile: 'work' } },
  filter: { name: 'session', secure: true },
});
```

The top-level `filter` applies to both platforms. For [different filters by platform](docs/guides/copying-cookies.md#different-filters-by-platform), move it into `ios.filter` and `android.filter`.

Android's default WebView already shares the default networking store. [Choose a store](docs/guides/cookie-stores.md) before copying.

## Common use cases

| I want to… | Guide |
| --- | --- |
| Set up CocoaPods, SwiftPM, Yarn or Bun | [Installation](docs/guides/installation.md) |
| Build with Expo | [Expo](docs/platforms/expo.md) |
| Upgrade from v6 or replace `@react-native-cookies/cookies` | [Migration](docs/guides/migration.md) |
| Use Fetch, Axios or a custom HTTP client | [Networking](docs/guides/networking.md) |
| Prepare the first WebView request | [WebView integration](docs/guides/webview.md) |
| Keep two accounts separate | [Android profiles](docs/platforms/android.md#profiles) |
| React to a login inside WebKit | [iOS change notifications](docs/platforms/ios.md#change-notifications) |
| Remove specific cookies at logout | [Filtering and deletion](docs/guides/filtering-and-deletion.md) |
| Keep a cookie across restarts | [Persistence](docs/guides/persistence.md) |
| Find out why a cookie is missing | [Troubleshooting](docs/guides/troubleshooting.md) |

## Documentation

Browse the [documentation index](docs/README.md) for the platform support matrix, or jump to [methods](docs/api/methods.md), [types](docs/api/types.md), [validation](docs/api/validation.md) and [errors](docs/api/errors.md).

Reading on npm? [Open the documentation on GitHub](https://github.com/Preeternal/react-native-cookie-manager/blob/master/docs/README.md).

## Example app

The [example app](example/README.md) demonstrates store selection, iOS notifications, error handling and persistence. It builds with Android, CocoaPods and SwiftPM.

## Contributing

- [Development workflow](CONTRIBUTING.md#development-workflow)
- [Sending a pull request](CONTRIBUTING.md#sending-a-pull-request)
- [Code of conduct](CODE_OF_CONDUCT.md)

## Credits

This package is based on the public API and behavior of [`@react-native-cookies/cookies`](https://github.com/react-native-cookies/cookies). Big thanks to the upstream maintainers and contributors for the original implementation and long-term work on the project.

## License

MIT

---

Made with [create-react-native-library](https://github.com/callstack/react-native-builder-bob)
