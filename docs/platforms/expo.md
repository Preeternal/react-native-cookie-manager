[Documentation](../README.md) / Platforms

# Expo development builds

Use an Expo development build with the New Architecture enabled. Expo Go cannot load this custom native module.

## Install and build

From your app directory, install the library and build the native app for your target platform.

```sh
npx expo install @preeternal/react-native-cookie-manager
```

| Target | Local build |
| --- | --- |
| Android | `npx expo run:android` |
| iOS on macOS | `npx expo run:ios` |

If you use EAS, build and install a fresh development client after adding or updating native code. A JavaScript update alone cannot add new native methods.

## Android WebKit override

The plugin is optional. Check the [AndroidX WebKit default, minimum and override precedence](android.md#androidx-webkit) before changing the version. To override the AndroidX WebKit version during prebuild, add this entry to the existing `expo.plugins` array in `app.json`.

```json
{
  "expo": {
    "plugins": [
      [
        "@preeternal/react-native-cookie-manager",
        { "androidWebkitVersion": "1.18.0" }
      ]
    ]
  }
}
```

The [plugin](../../app.plugin.js) sets `react_native_cookie_manager_webkit_version` in the generated Android Gradle properties. Regenerate the native project using your usual prebuild workflow and rebuild the app.

## Verify installation

Run the [first cookie example](../../README.md#quick-start) in the rebuilt app. A missing module points to the installed binary. A `not_supported` error from an Android profile operation points to runtime capabilities.

## Related documentation

- [Android provider capabilities](android.md#provider-capabilities)
- [iOS stores](ios.md)
- [Native installation](../guides/installation.md)
