import type { CookieFilter } from './NativeCookieManager';
import { createCookieManagerError } from './errors';

/** A named Android WebView profile. Use 'default' directly for the shared store. */
export type AndroidNamedCookieStore = {
  /** Non-empty name passed to the WebView profile prop. */
  profile: string;
};

/** Copy between Foundation and the default persistent WebKit store. */
export type IOSCookieCopyOptions = (
  | {
      /** Read cookies from native networking. */
      from: 'foundation';
      /** Write to the default persistent WebKit store. */
      to: 'webKit';
    }
  | {
      /** Read cookies from the default persistent WebKit store. */
      from: 'webKit';
      /** Write to native networking. */
      to: 'foundation';
    }
) & {
  /** Selects cookies on iOS only. Omit the top-level `filter` when using this field. */
  filter?: CookieFilter;
};

/** Copy between distinct WebView profiles. 'default' is shared with RN networking. */
export type AndroidCookieCopyOptions = (
  | {
      /** Read from the profile shared with native networking. */
      from: 'default';
      /** Write to a named profile. */
      to: AndroidNamedCookieStore;
    }
  | {
      /** Read from a named profile. */
      from: AndroidNamedCookieStore;
      /** Write to the default profile or another named profile. */
      to: 'default' | AndroidNamedCookieStore;
    }
) & {
  /** Selects cookies on Android only. Omit the top-level `filter` when using this field. */
  filter?: CookieFilter;
};

type CopyRoutes<I, A> =
  | {
      /** Copy between iOS stores. */
      ios: I;
      /** Omit to skip Android. */
      android?: A;
    }
  | {
      /** Copy between Android profiles. */
      android: A;
      /** Omit to skip iOS. */
      ios?: I;
    };

/**
 * Provide at least one platform. An omitted platform copies nothing.
 * Use a top-level `filter` for all platforms or set `ios.filter` and
 * `android.filter` independently. These forms are mutually exclusive.
 * Each unfiltered route copies every cookie matching the URL.
 */
export type CookieCopyOptions =
  | (CopyRoutes<IOSCookieCopyOptions, AndroidCookieCopyOptions> & {
      filter?: never;
    })
  | (CopyRoutes<
      IOSCookieCopyOptions & { filter?: never },
      AndroidCookieCopyOptions & { filter?: never }
    > & {
      /** Applies to all configured platforms. Cannot be mixed with local filters. */
      filter: CookieFilter;
    });

/** Result of a one-time native copy. */
export type CookieCopyResult = {
  /** Completed writes, including replacements. Zero for no matches or an omitted platform. */
  copied: number;
};

function invalid(message: string): never {
  throw createCookieManagerError('invalid_cookie', message);
}

function checkKeys(value: unknown, allowed: string[]) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !allowed.includes(key))
  ) {
    invalid(
      'Invalid copyCookies options. Expected fields: ' + allowed.join(', ')
    );
  }
}

function profileName(store: 'default' | AndroidNamedCookieStore): string {
  if (store === 'default') return '';
  checkKeys(store, ['profile']);
  if (typeof store.profile !== 'string' || !store.profile.trim()) {
    invalid('Use a non-empty profile name or the default store');
  }
  return store.profile;
}

export function copyRoute(
  options: CookieCopyOptions,
  platform: string,
  validate: (filter: CookieFilter) => CookieFilter
) {
  checkKeys(options, ['ios', 'android', 'filter']);
  const { ios, android, filter } = options;
  if (ios === undefined && android === undefined) {
    invalid('copyCookies requires ios or android');
  }
  if (filter !== undefined) validate(filter);
  for (const route of [ios, android]) {
    if (route === undefined) continue;
    checkKeys(route, ['from', 'to', 'filter']);
    if (route.filter !== undefined) {
      if (filter !== undefined)
        invalid('Choose either shared or platform filters');
      validate(route.filter);
    }
  }
  if (
    ios !== undefined &&
    !(
      (ios.from === 'foundation' && ios.to === 'webKit') ||
      (ios.from === 'webKit' && ios.to === 'foundation')
    )
  ) {
    invalid('Copy between foundation and webKit in either direction');
  }
  if (android !== undefined) {
    const from = profileName(android.from);
    const to = profileName(android.to);
    if (from === to) invalid('Android profiles must be different');
    if (platform === 'android')
      return { from, to, filter: filter ?? android.filter ?? {} };
  }
  if (platform === 'ios' && ios) {
    return { from: ios.from, to: ios.to, filter: filter ?? ios.filter ?? {} };
  }
  return undefined;
}
