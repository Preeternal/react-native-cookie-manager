[Documentation](../README.md) / Guides

# Installation

Use a React Native app with the New Architecture enabled. If you are upgrading from v6 or replacing another cookie manager, check [migration](migration.md) before rebuilding. Expo users can follow the [development build guide](../platforms/expo.md).

## Add the package

Run one command from the app directory.

```bash
# Bun
bun add @preeternal/react-native-cookie-manager

# Yarn
yarn add @preeternal/react-native-cookie-manager

# npm
npm install @preeternal/react-native-cookie-manager
```

## Android

Autolinking includes the native module in the next build. Use JDK 17 for the Android build and run `npx react-native run-android` in a Community CLI project. Check [AndroidX WebKit settings](../platforms/android.md#androidx-webkit) for shared Gradle settings or the [Expo plugin override](../platforms/expo.md#android-webkit-override).

## CocoaPods

From the app root, install pods and rebuild the iOS app.

```sh
cd ios && bundle exec pod install
```

Open the `.xcworkspace` in Xcode. Skip this step for SwiftPM projects.

## Swift Package Manager

This library ships its own `Package.swift` and supports SwiftPM on iOS with
React Native 0.87 and later. React Native's SwiftPM integration was an opt-in
preview in 0.87 and 0.88. Starting with 0.89, new Community CLI apps on macOS
use SwiftPM by default.

The commands below apply to React Native 0.88. For other versions, follow the
[React Native 0.87 setup instructions](https://reactnative.dev/blog/2026/08/11/react-native-0.87#experimental-swift-package-manager-support-for-ios)
or the [React Native 0.89 release notes](https://reactnative.dev/blog/2026/12/09/react-native-0.89).
For this repository's workspace commands, see the
[example's Swift Package Manager instructions](../../example/README.md#swift-package-manager).

Open the `.xcodeproj` for SwiftPM builds. Every native dependency needs a compatible `Package.swift`. If one is missing, use `npx react-native spm scaffold` and keep the manifest in a package-manager patch.

### Switch from CocoaPods

Run these commands from the app’s `ios` directory.

```sh
bundle exec pod deintegrate
npx react-native spm add --yes
```

This removes CocoaPods integration from the Xcode project while preserving the
Podfile for switching back. Do not run `pod install` while using SwiftPM.

### Refresh an existing SwiftPM project

From `ios/`, refresh the integration after cloning the project or changing native dependencies.

```sh
npx react-native spm update --yes
```

With React Native `0.88`, apps that permanently adopt SwiftPM must commit the
migrated Xcode project, its `.spm-injected.json` marker and the generated
`ios/ReactNativeSPM/` directory. That directory contains required build settings
and scripts. The packages under `ios/build/` are disposable build artifacts.

### Return to CocoaPods

Run both commands from `ios/`.

```sh
npx react-native spm deinit
bundle exec pod install
```

If an older migration removed React Native integration from the Podfile,
restore that integration before running `pod install`.

Open the `.xcworkspace` after restoring the pods.

## Verify the native build

Run this in an async function on a simulator or device. A successful read with no matches returns an empty array. A missing TurboModule at import time usually means the binary lacks the package.

```ts
import CookieManager from '@preeternal/react-native-cookie-manager';

const rows = await CookieManager.getAsArray('https://example.com/');
```

A Metro reload cannot add or update native code. Rebuild after changes to the native package, including the v7.2.0 additions.

## Related documentation

- [First cookie](../../README.md#quick-start)
- [Installation problems](troubleshooting.md#the-native-module-is-missing)
- [Run the example](../../example/README.md)
