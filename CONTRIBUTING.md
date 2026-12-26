# Contributing

Contributions are always welcome, no matter how large or small!

We want this community to be friendly and respectful to each other. Please follow it in all your interactions with the project. Before contributing, please read the [code of conduct](./CODE_OF_CONDUCT.md).

## Development workflow

This project is a monorepo managed using [Yarn workspaces](https://yarnpkg.com/features/workspaces). It contains the following packages:

- The library package in the root directory.
- A single example app in the `example/` directory, supporting CocoaPods and
  React Native 0.88.2 SwiftPM builds on iOS.

To get started with the project, make sure you have the correct version of [Node.js](https://nodejs.org/) installed. See the [`.nvmrc`](./.nvmrc) file for the version used in this project.

Run `yarn` in the root directory to install the required dependencies for each package:

```sh
yarn
```

> Since the project relies on Yarn workspaces, you cannot use [`npm`](https://github.com/npm/cli) for development without manually migrating.

The [example app](/example/) demonstrates usage of the library. You need to run it to test any changes you make.

It is configured to use the local version of the library, so any changes you make to the library's source code will be reflected in the example app. Changes to the library's JavaScript code will be reflected in the example app without a rebuild, but native code changes will require a rebuild of the example app.

If you want to use Android Studio or Xcode to edit the native code, you can open the `example/android` or `example/ios` directories respectively in those editors. To edit the Objective-C or Swift files, open `example/ios/CookieManagerExample.xcworkspace` in Xcode and find the source files at `Pods > Development Pods > @preeternal/react-native-cookie-manager`.

To edit the Java or Kotlin files, open `example/android` in Android studio and find the source files at `preeternal-react-native-cookie-manager` under `Android`.

You can use various commands from the root directory to work with the project.

To start the packager:

```sh
yarn example start
```

To run the example app on Android:

```sh
yarn example android
```

To run the example app on iOS:

```sh
yarn example ios
```

To convert the example to SwiftPM and build it for an iOS Simulator:

```sh
yarn example spm:setup
yarn example build:ios:spm
```

To confirm that the app is running with the new architecture, you can check the Metro logs for a message like this:

```sh
Running "CookieManagerExample" with {"fabric":true,"initialProps":{"concurrentRoot":true},"rootTag":1}
```

Note the `"fabric":true` and `"concurrentRoot":true` properties.

Make sure your code passes TypeScript:

```sh
yarn typecheck
```

To check for linting errors, run the following:

```sh
yarn lint
```

To fix formatting errors, run the following:

```sh
yarn lint --fix
```

Run the JavaScript unit tests with:

```sh
yarn test
yarn test:example
```

Run the standalone Swift unit tests with:

```sh
COOKIE_MANAGER_SWIFT_TESTS=1 swift test
```

### Commit message convention

We follow the [Conventional Commits specification](https://www.conventionalcommits.org/en) for commit messages. Lefthook runs lint and type checks before a commit and Commitlint validates commit messages.

### Publishing to npm

Releases are managed through GitHub Actions. Contributors do not need to update the package version or publish releases as part of their pull requests.

1. Update the version in `package.json`, refresh `example/ios/Podfile.lock` with
   CocoaPods and finalize the [changelog](CHANGELOG.md). Wait for CI to pass.
2. Publish a GitHub Release for the tested commit with the tag `v<version>`.
   [Publish Node.js Package](.github/workflows/npm-publish.yml) checks the tag
   against the package version, builds the package and publishes it to npm.
3. Verify the workflow result and the version on npm. If publication failed,
   check that the version is still unpublished before retrying the failed run.

Reserve manual dispatch for recovery. Select the tested release tag and run
only one publish workflow. Manual runs skip the release-event tag check.
Local npm publishing is disabled in Release It.

### Scripts

The `package.json` file contains various scripts for common tasks:

- `yarn`: setup project by installing dependencies.
- `yarn typecheck`: type-check files with TypeScript.
- `yarn lint`: lint files with [ESLint](https://eslint.org/).
- `yarn test`: run library unit tests with [Jest](https://jestjs.io/).
- `yarn test:example`: verify the example cookie-change subscription lifecycle.
- `yarn example start`: start the Metro server for the example app.
- `yarn example android`: run the example app on Android.
- `yarn example ios`: run the example app on iOS.
- `yarn example spm:setup`: switch the example from CocoaPods to SwiftPM.
- `yarn example build:ios:spm`: build the example through SwiftPM.

### Sending a pull request

> **Working on your first pull request?** You can learn how from this _free_ series: [How to Contribute to an Open Source Project on GitHub](https://app.egghead.io/playlists/how-to-contribute-to-an-open-source-project-on-github).

When you're sending a pull request:

- Prefer small pull requests focused on one change.
- Verify that linters and tests are passing.
- Review the documentation to make sure it looks good.
- Follow the pull request template when opening a pull request.
- For pull requests that change the API or implementation, discuss with maintainers first by opening an issue.

## Documentation

Start at the [documentation index](docs/README.md). Keep the root README focused on installation, a first working example and links to common tasks. Add workflows to `docs/guides/` and native limitations to `docs/platforms/`.

For a public API change, update the TypeScript JSDoc and the matching [method](docs/api/methods.md), [type](docs/api/types.md) or [error](docs/api/errors.md) reference together. Use the exact exported name as the section heading so existing links keep working. Check the generated declarations after `yarn prepare`, including optional arguments, platform defaults, return values and deprecations.

Use relative Markdown links with the `.md` extension. Keep examples free of real credentials. Mark APIs that require a newer native build and link to the [changelog](CHANGELOG.md).

### Sync the API reference

1. Update JSDoc in `src/` and the hand-written reference. Use a level-three heading for each method or type. Link each section to `jsdoc.md#exportname` using the lowercase name.
2. Run `yarn docs:sync`. It rebuilds the package and generates [published JSDoc](docs/api/jsdoc.md) from the public declarations. Fix any reported discrepancies and rerun the command. Review and commit the generated diff with the source changes.
3. To reproduce CI without updating Markdown, run `yarn prepare` followed by `yarn check:docs`. Run `node --test scripts/check-docs.test.mjs` to test the checker.

The check covers reference headings, JSDoc links, preferred signatures, type snippets, documented fields and error codes. The generated page includes all overloads and their comments. Review behavior, examples and platform limitations manually.

## Consumer compatibility

Run `git fetch --tags`, `yarn prepare`, then `yarn check:consumers`.
The CI package build runs the same check. It uses the highest stable
`vX.Y.Z` tag's TypeScript source as the baseline and reads the current
package's root declarations and JavaScript from the build. Existing calls
must remain valid. Exported types are checked in both directions because
consumers may supply and receive them. Review union changes carefully.
The check also verifies named runtime exports and default API method names.
It does not exercise native behavior or verify npm tarball contents.

Run `node --test scripts/consumer-contract.test.mjs` to test the checker.
