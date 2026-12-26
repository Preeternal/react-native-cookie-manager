# Cookie Manager Example App

This React Native 0.88.2 app exercises the local workspace package on Android
and iOS. The same iOS example supports both CocoaPods and React Native's
experimental Swift Package Manager integration.

## Run it

Install workspace dependencies from the repository root:

```sh
yarn install
```

For iOS, install pods after a fresh clone or native dependency change:

```sh
cd example
bundle install
bundle exec pod install --project-directory=ios
cd ..
```

### Swift Package Manager

The same example supports both CocoaPods and React Native 0.88.2's experimental
Swift Package Manager integration. Run the `yarn example ...` commands below
from the repository root, after installing the dependencies described above.

Switch the example from CocoaPods to SwiftPM:

```sh
yarn example spm:setup
```

This script runs `bundle exec pod deintegrate` followed by
`npx react-native spm add --yes` from `example/ios`; it does not install Pods.
The Podfile is preserved so you can switch back. Do not run `pod install` or
`yarn example ios` while the example uses SwiftPM.

Build or run the SwiftPM variant:

```sh
yarn example build:ios:spm
yarn example run:ios:spm
```

Both commands refresh the integration before building the `.xcodeproj`. To
refresh it separately after changing React Native or native dependencies:

```sh
yarn example spm:update
```

To return to CocoaPods, run from the repository root:

```sh
cd example/ios
npx react-native spm deinit
bundle exec pod install
cd ../..
yarn example ios
```

CocoaPods uses the `.xcworkspace`; SwiftPM uses the `.xcodeproj` directly.
Keep Metro running with `yarn example start`.

This repository keeps CocoaPods as the default. Keep a local SwiftPM conversion
out of commits unless intentionally changing that default. Apps that adopt
SwiftPM permanently should commit the migrated project, `.spm-injected.json`
and `ReactNativeSPM/` as described in the
[library installation guide](../docs/guides/installation.md#swift-package-manager).
Only the packages under `ios/build/` are disposable build artifacts.

For CocoaPods on iOS or for Android, start Metro, then run the required platform
in another terminal:

```sh
yarn example start
yarn example ios
# or
yarn example android
```

You can also open `example/ios/CookieManagerExample.xcworkspace` in Xcode or
`example/android` in Android Studio.

## What the app demonstrates

CI runs `node scripts/ios-bridge-smoke.mjs` from the repository root after
`pod install`. It builds a dedicated simulator entry point without this screen's
refresh or observers. Each scenario uses a fresh app container. The suite checks
cold-start reads and writes, the first WebView request, copying between stores,
cleanup, and timeouts through the real JS TurboModule. Use the example app's
two-stage device test to check persistence across a restart.
The `COOKIE_MANAGER_BRIDGE_TESTS` compile flag enables the
test-only host module and delayed callbacks; normal builds contain neither.

- named `iosCookieStore` selection for Foundation and the default persistent
  WebKit store;
- an iOS cookie-change subscription that uses the event's `iosCookieStore` to
  re-read the URL, one matching cookie, the complete changed store, and separate
  snapshots of both stores;
- duplicate-name array reads, request-header generation, raw `Set-Cookie`
  import, session cleanup, and stable error codes;
- default structured validation and the temporary v7 `validate: false`
  migration path;
- Android named-profile isolation, per-profile cleanup, `clearAllStores()`, and
  the best-effort `deleteAllProfiles()` result;
- native device smoke tests and a two-stage persistence check across an app
  restart.

On Android, the screen explains that cookie-change subscriptions are
unsupported instead of attempting to emulate incomplete events.

The device smoke test clears this example app's cookie stores. Do not point the
example at stores containing data you need to keep.
