import { Platform, TurboModuleRegistry, type TurboModule } from 'react-native';
import CookieManager, {
  isCookieManagerError,
  type Cookie,
  type IOSCookieStore,
} from '@preeternal/react-native-cookie-manager';

const TEST_URL = 'https://app.example.com/account/profile';
const TEST_DOMAIN = '.example.com';
const COOKIE_PREFIX = 'cm_smoke_';
const SESSION_COOKIE = `${COOKIE_PREFIX}session`;
const PERSISTENT_COOKIE = `${COOKIE_PREFIX}persistent`;
const EXPIRED_COOKIE = `${COOKIE_PREFIX}expired`;
const DUPLICATE_COOKIE = `${COOKIE_PREFIX}duplicate`;
const EMPTY_COOKIE = `${COOKIE_PREFIX}empty`;
const RAW_COOKIE = `${COOKIE_PREFIX}raw`;
const LEGACY_VALIDATION_COOKIE = `${COOKIE_PREFIX}legacy_validation`;
const BATCH_COOKIE = `${COOKIE_PREFIX}batch`;
const BATCH_OTHER_COOKIE = `${COOKIE_PREFIX}batch_other`;
const NETWORK_COOKIE = `${COOKIE_PREFIX}network`;
const METRO_TEST_PATH = '/__cookie_manager_smoke__';
const PERSISTENCE_URL = 'https://persistence.example.com/';
const PERSISTENCE_PREFIX = 'cm_persistence_';
const PERSISTENCE_MAX_AGE_COOKIE = `${PERSISTENCE_PREFIX}max_age`;
const PERSISTENCE_EXPIRES_COOKIE = `${PERSISTENCE_PREFIX}expires`;
const PERSISTENCE_SESSION_COOKIE = `${PERSISTENCE_PREFIX}session`;
const PERSISTENCE_VALUE = 'prepared_v1';
const PROFILE_SMOKE_URL = 'https://profile.example.com/';

let persistencePreparedInCurrentProcess = false;

type CheckStatus = 'passed' | 'failed' | 'skipped';

export type DeviceSmokeCheck = {
  name: string;
  status: CheckStatus;
  detail?: string;
};

export type DeviceSmokeReport = {
  passed: boolean;
  checks: ReadonlyArray<DeviceSmokeCheck>;
};

type CookieStore = {
  label: string;
  iosCookieStore: IOSCookieStore;
  useWebKit: boolean;
};

type SourceCodeModule = TurboModule & {
  getConstants(): { scriptURL?: string };
};

class SkippedCheck extends Error {}

const stores: ReadonlyArray<CookieStore> =
  Platform.OS === 'ios'
    ? [
        {
          label: 'Foundation',
          iosCookieStore: 'foundation',
          useWebKit: false,
        },
        { label: 'WebKit', iosCookieStore: 'webKit', useWebKit: true },
      ]
    : [
        {
          label: 'Android shared store',
          iosCookieStore: 'foundation',
          useWebKit: false,
        },
      ];

const assert: (condition: unknown, message: string) => asserts condition = (
  condition,
  message
) => {
  if (!condition) {
    throw new Error(message);
  }
};

const describeError = (error: unknown): string => {
  if (isCookieManagerError(error)) {
    return `${error.code}: ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
};

const cookieCountInHeader = (header: string, name: string): number =>
  header
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`)).length;

const describeCookies = (cookies: ReadonlyArray<Cookie>): string => {
  if (cookies.length === 0) {
    return 'No cookies returned';
  }

  return cookies
    .map((cookie) => {
      const attributes = [
        `domain=${cookie.domain ?? 'unavailable'}`,
        `path=${cookie.path ?? 'unavailable'}`,
        `expires=${cookie.expires ?? 'session'}`,
        `secure=${cookie.secure ?? 'unavailable'}`,
        `httpOnly=${cookie.httpOnly ?? 'unavailable'}`,
        `sameSite=${cookie.sameSite ?? 'unavailable'}`,
      ];
      return `${cookie.name}{${attributes.join(', ')}}`;
    })
    .join('; ');
};

const assertFutureExpiryWhenAvailable = (
  cookie: Cookie,
  label: string
): void => {
  if (cookie.domain === undefined) {
    return;
  }

  assert(
    typeof cookie.expires === 'string' &&
      Date.parse(cookie.expires) > Date.now(),
    `${label} is missing a future expiry; ${describeCookies([cookie])}`
  );
};

const metroOrigin = (): string => {
  const constants = TurboModuleRegistry.get<SourceCodeModule>(
    'SourceCode'
  )?.getConstants() as { scriptURL?: string } | undefined;
  const scriptURL = constants?.scriptURL;

  if (typeof scriptURL !== 'string') {
    throw new SkippedCheck('Metro URL is unavailable in this build');
  }

  const match = scriptURL.match(/^https?:\/\/[^/]+/i);
  if (!match) {
    throw new SkippedCheck('Run a debug build connected to Metro');
  }

  return match[0];
};

const recordCheck = async (
  checks: DeviceSmokeCheck[],
  name: string,
  check: () => Promise<string | void>
): Promise<void> => {
  try {
    const detail = await check();
    checks.push({ name, status: 'passed', detail: detail || undefined });
  } catch (error) {
    checks.push({
      name,
      status: error instanceof SkippedCheck ? 'skipped' : 'failed',
      detail: describeError(error),
    });
  }
};

const buildReport = (
  checks: ReadonlyArray<DeviceSmokeCheck>
): DeviceSmokeReport => ({
  passed: checks.every((check) => check.status !== 'failed'),
  checks,
});

export const runDeviceSmokeTests = async (): Promise<DeviceSmokeReport> => {
  const checks: DeviceSmokeCheck[] = [];
  const nonce = String(Date.now());
  let networkRequestURL: string | undefined;

  const run = async (
    name: string,
    check: () => Promise<string | void>
  ): Promise<void> => recordCheck(checks, name, check);

  await run('Clean start', async () => {
    await CookieManager.clearAllStores();
  });

  await run('Quick start: set() then get()', async () => {
    const url = 'https://example.com/account123';
    const accepted = await CookieManager.set(url, {
      name: 'theme',
      value: 'dark',
      path: '/',
      secure: true,
    });
    assert(accepted, 'set() returned false for theme');

    const cookies = await CookieManager.get(url);
    const theme = cookies.theme?.value;
    assert(theme === 'dark', `Expected theme=dark, got ${theme}`);
    return `theme=${theme}`;
  });

  if (Platform.OS === 'android') {
    await run('Android named profile isolation and cleanup', async () => {
      const suffix = String(Date.now());
      const profileA = `smoke-profile-a-${suffix}`;
      const profileB = `smoke-profile-b-${suffix}`;

      try {
        await CookieManager.set(PROFILE_SMOKE_URL, {
          name: 'smoke_profile_default',
          value: 'default',
          path: '/',
        });
        await CookieManager.set(
          PROFILE_SMOKE_URL,
          { name: 'smoke_profile_a', value: 'a', path: '/' },
          { profile: profileA }
        );
        await CookieManager.set(
          PROFILE_SMOKE_URL,
          { name: 'smoke_profile_b', value: 'b', path: '/' },
          { profile: profileB }
        );

        assert(
          (await CookieManager.get(PROFILE_SMOKE_URL)).smoke_profile_a ===
            undefined,
          'Named profile cookie leaked into the default profile'
        );
        assert(
          (await CookieManager.get(PROFILE_SMOKE_URL, { profile: profileA }))
            .smoke_profile_a?.value === 'a',
          'Profile A cookie was not isolated'
        );
        assert(
          (await CookieManager.get(PROFILE_SMOKE_URL, { profile: profileB }))
            .smoke_profile_b?.value === 'b',
          'Profile B cookie was not isolated'
        );

        await CookieManager.clearAll({ profile: profileA });
        assert(
          (await CookieManager.get(PROFILE_SMOKE_URL, { profile: profileA }))
            .smoke_profile_a === undefined,
          'clearAll(profile A) did not clear profile A'
        );
        assert(
          (await CookieManager.get(PROFILE_SMOKE_URL, { profile: profileB }))
            .smoke_profile_b?.value === 'b',
          'clearAll(profile A) cleared profile B'
        );

        await CookieManager.clearAllStores();
        assert(
          (await CookieManager.get(PROFILE_SMOKE_URL)).smoke_profile_default ===
            undefined,
          'clearAllStores() did not clear the default profile'
        );
        assert(
          (await CookieManager.get(PROFILE_SMOKE_URL, { profile: profileB }))
            .smoke_profile_b === undefined,
          'clearAllStores() did not clear profile B'
        );

        const deletion = await CookieManager.deleteAllProfiles();
        assert(
          Array.isArray(deletion.deleted) && Array.isArray(deletion.failed),
          'deleteAllProfiles() did not return a deletion report'
        );
        assert(
          deletion.deleted.every((profile) => profile !== 'Default'),
          'deleteAllProfiles() attempted to delete the default profile'
        );
        assert(
          deletion.failed.every(
            (failure) =>
              failure.profile !== 'Default' &&
              typeof failure.code === 'string' &&
              failure.code.length > 0 &&
              typeof failure.message === 'string' &&
              failure.message.length > 0
          ),
          'deleteAllProfiles() returned an invalid failure diagnostic'
        );
        for (const profile of [profileA, profileB]) {
          const count =
            deletion.deleted.filter((name) => name === profile).length +
            deletion.failed.filter((failure) => failure.profile === profile)
              .length;
          assert(
            count === 1,
            `Expected exactly one deletion result for ${profile}`
          );
        }
      } catch (error) {
        if (isCookieManagerError(error) && error.code === 'not_supported') {
          throw new SkippedCheck(
            'Android System WebView does not support MULTI_PROFILE'
          );
        }
        throw error;
      }
    });
  }

  for (const store of stores) {
    await run(`${store.label}: setMany`, async () => {
      const options = { iosCookieStore: store.iosCookieStore } as const;
      const batch = [
        { name: BATCH_COOKIE, value: 'first', path: '/' },
        { name: BATCH_COOKIE, value: 'second', path: '/' },
        { name: BATCH_OTHER_COOKIE, value: nonce, path: '/' },
      ];

      assert(
        await CookieManager.setMany(TEST_URL, batch, options),
        'setMany() returned false'
      );
      assert(
        await CookieManager.setMany(TEST_URL, [], options),
        'Empty setMany() did not resolve successfully'
      );

      const stored = await CookieManager.get(TEST_URL, options);
      assert(
        stored[BATCH_COOKIE]?.value === 'second' &&
          stored[BATCH_OTHER_COOKIE]?.value === nonce,
        'setMany() values were not visible immediately after await'
      );
      let rejected = false;
      try {
        await CookieManager.setMany(
          TEST_URL,
          [
            { name: BATCH_COOKIE, value: 'must-not-be-stored', path: '/' },
            { name: BATCH_OTHER_COOKIE, value: 'invalid; Secure', path: '/' },
            { name: `${BATCH_COOKIE}_after`, value: 'after', path: '/' },
          ],
          options
        );
      } catch (error) {
        assert(
          isCookieManagerError(error) && error.code === 'invalid_cookie',
          'Expected native batch prevalidation rejection'
        );
        rejected = true;
      }
      assert(rejected, 'Invalid middle cookie was accepted');
      const unchanged = await CookieManager.get(TEST_URL, options);
      assert(
        unchanged[BATCH_COOKIE]?.value === 'second' &&
          unchanged[BATCH_OTHER_COOKIE]?.value === nonce &&
          !unchanged[`${BATCH_COOKIE}_after`],
        'Invalid middle cookie caused a partial write'
      );
    });

    await run(`${store.label}: set cookies`, async () => {
      const cookieDefaults: Pick<Cookie, 'domain' | 'secure'> = {
        domain: TEST_DOMAIN,
        secure: true,
      };

      const results = await Promise.all([
        CookieManager.set(
          TEST_URL,
          {
            ...cookieDefaults,
            name: SESSION_COOKIE,
            value: `${nonce}_${store.useWebKit ? 'webkit' : 'shared'}`,
            path: '/',
          },
          { iosCookieStore: store.iosCookieStore }
        ),
        CookieManager.set(
          TEST_URL,
          {
            ...cookieDefaults,
            name: PERSISTENT_COOKIE,
            value: nonce,
            path: '/',
            httpOnly: true,
            sameSite: 'lax',
            maxAge: 600,
          },
          { iosCookieStore: store.iosCookieStore }
        ),
        CookieManager.set(
          TEST_URL,
          {
            ...cookieDefaults,
            name: DUPLICATE_COOKIE,
            value: 'root',
            path: '/',
          },
          { iosCookieStore: store.iosCookieStore }
        ),
        CookieManager.set(
          TEST_URL,
          {
            ...cookieDefaults,
            name: DUPLICATE_COOKIE,
            value: 'account',
            path: '/account',
          },
          { iosCookieStore: store.iosCookieStore }
        ),
      ]);

      assert(results.every(Boolean), 'At least one set() returned false');
    });

    await run(`${store.label}: duplicate-preserving read`, async () => {
      const cookies = await CookieManager.getAsArray(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
      });
      const duplicates = cookies.filter(
        (cookie) => cookie.name === DUPLICATE_COOKIE
      );

      assert(
        duplicates.length === 2,
        `Expected 2 variants, got ${duplicates.length}`
      );
      assert(
        duplicates.some((cookie) => cookie.path === '/'),
        'Missing root-path variant'
      );
      assert(
        duplicates.some((cookie) => cookie.path === '/account'),
        'Missing /account variant'
      );
    });

    await run(`${store.label}: read filters`, async () => {
      const filter = { name: DUPLICATE_COOKIE, path: '/account' } as const;

      let filtered: ReadonlyArray<Cookie>;
      try {
        filtered = await CookieManager.getAsArray(TEST_URL, {
          iosCookieStore: store.iosCookieStore,
          filter,
        });
      } catch (error) {
        if (
          Platform.OS === 'android' &&
          isCookieManagerError(error) &&
          error.code === 'not_supported'
        ) {
          throw new SkippedCheck(
            'Android System WebView does not expose cookie attributes'
          );
        }
        throw error;
      }

      assert(
        filtered.length === 1 && filtered[0]?.value === 'account',
        'getAsArray() did not apply the read filter'
      );

      const collapsed = await CookieManager.get(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
        filter,
      });
      assert(
        collapsed[DUPLICATE_COOKIE]?.value === 'account',
        'get() did not apply the read filter'
      );

      const header = await CookieManager.getCookieHeader(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
        filter,
      });
      assert(
        header === `${DUPLICATE_COOKIE}=account`,
        'getCookieHeader() did not apply the read filter'
      );

      if (Platform.OS === 'ios') {
        const all = await CookieManager.getAll({
          iosCookieStore: store.iosCookieStore,
          filter,
        });
        const allAsArray = await CookieManager.getAllAsArray({
          iosCookieStore: store.iosCookieStore,
          filter,
        });
        assert(
          all[DUPLICATE_COOKIE]?.value === 'account' &&
            allAsArray.length === 1 &&
            allAsArray[0]?.value === 'account',
          'getAll() read filters did not match'
        );
      }
    });

    await run(`${store.label}: clearCookies path filter`, async () => {
      await CookieManager.clearCookies(
        TEST_URL,
        { name: DUPLICATE_COOKIE, path: '/account' },
        { iosCookieStore: store.iosCookieStore }
      );

      const remaining = await CookieManager.getAsArray(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
      });
      const duplicates = remaining.filter(
        (cookie) => cookie.name === DUPLICATE_COOKIE
      );
      assert(
        duplicates.some((cookie) => cookie.path === '/'),
        'Path filter removed the root-path variant'
      );
      assert(
        duplicates.every((cookie) => cookie.path !== '/account'),
        'Path filter left the account variant'
      );

      await CookieManager.set(
        TEST_URL,
        {
          name: DUPLICATE_COOKIE,
          value: 'account',
          domain: TEST_DOMAIN,
          path: '/account',
          secure: true,
        },
        { iosCookieStore: store.iosCookieStore }
      );
    });

    if (Platform.OS === 'android') {
      await run(`${store.label}: empty-value round trip`, async () => {
        const options = { iosCookieStore: store.iosCookieStore };
        const emptyCookie: Cookie = {
          name: EMPTY_COOKIE,
          value: '',
          domain: TEST_DOMAIN,
          path: '/',
          secure: true,
        };

        assert(
          await CookieManager.set(TEST_URL, emptyCookie, options),
          'set() rejected the empty-value cookie'
        );
        const singleCookies = await CookieManager.get(TEST_URL, options);
        assert(
          singleCookies[EMPTY_COOKIE]?.value === '',
          'get() did not preserve the empty value'
        );
        const singleArray = await CookieManager.getAsArray(TEST_URL, options);
        const emptyVariants = singleArray.filter(
          (cookie) => cookie.name === EMPTY_COOKIE
        );
        assert(
          emptyVariants.length === 1 && emptyVariants[0]?.value === '',
          'getAsArray() did not preserve the empty-value cookie'
        );

        assert(
          await CookieManager.set(
            TEST_URL,
            { ...emptyCookie, value: 'account', path: '/account' },
            options
          ),
          'set() rejected the same-name /account cookie'
        );
        const cookies = await CookieManager.getAsArray(TEST_URL, options);
        const variants = cookies.filter(
          (cookie) => cookie.name === EMPTY_COOKIE
        );
        assert(
          variants.length === 2 &&
            variants.some((cookie) => cookie.value === '') &&
            variants.some((cookie) => cookie.value === 'account'),
          'getAsArray() did not preserve both empty and nonempty variants'
        );
        if (variants.every((cookie) => cookie.path != null)) {
          assert(
            variants.some(
              (cookie) => cookie.path === '/' && cookie.value === ''
            ) &&
              variants.some(
                (cookie) =>
                  cookie.path === '/account' && cookie.value === 'account'
              ),
            'Detailed read did not preserve the values for each path'
          );
        }
        const collapsed = await CookieManager.get(TEST_URL, options);
        assert(
          collapsed[EMPTY_COOKIE]?.value ===
            variants[variants.length - 1]?.value,
          'get() did not keep the last same-name cookie from getAsArray()'
        );
      });
    }

    await run(`${store.label}: structured metadata`, async () => {
      const cookies = await CookieManager.getAsArray(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
      });
      const cookie = cookies.find((item) => item.name === PERSISTENT_COOKIE);

      assert(cookie, 'Persistent cookie was not returned');
      if (Platform.OS === 'android' && cookie.domain === undefined) {
        throw new SkippedCheck(
          'Android System WebView uses the name/value-only fallback'
        );
      }

      assert(
        cookie.domain?.toLowerCase() === TEST_DOMAIN,
        'Domain was not preserved'
      );
      assert(cookie.path === '/', 'Path was not preserved');
      assert(cookie.secure === true, 'Secure was not preserved');
      assert(cookie.httpOnly === true, 'HttpOnly was not preserved');
      assert(cookie.sameSite === 'lax', 'SameSite was not preserved');
      assert(
        typeof cookie.expires === 'string' &&
          Date.parse(cookie.expires) > Date.now(),
        'Max-Age did not produce a future expiry'
      );
    });

    await run(`${store.label}: absolute expiry`, async () => {
      await CookieManager.set(
        TEST_URL,
        {
          name: EXPIRED_COOKIE,
          value: nonce,
          domain: TEST_DOMAIN,
          path: '/',
          secure: true,
          expires: new Date(Date.now() - 60_000).toISOString(),
        },
        { iosCookieStore: store.iosCookieStore }
      );

      const cookies = await CookieManager.getAsArray(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
      });
      assert(
        cookies.every((cookie) => cookie.name !== EXPIRED_COOKIE),
        'A cookie with a past Expires date remained in the store'
      );
    });

    await run(`${store.label}: request header`, async () => {
      const header = await CookieManager.getCookieHeader(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
      });

      assert(
        header.includes(`${SESSION_COOKIE}=`),
        'Session cookie is missing from the header'
      );
      assert(
        cookieCountInHeader(header, DUPLICATE_COOKIE) === 2,
        'Header did not preserve both same-name variants'
      );
    });
  }

  for (const store of stores) {
    await run(
      `${store.label}: strict validation is mutation-free`,
      async () => {
        const legacyCookie: Cookie = {
          name: LEGACY_VALIDATION_COOKIE,
          value: `${nonce}_${store.useWebKit ? 'webkit' : 'shared'}`,
          domain: TEST_DOMAIN,
          path: '/',
          secure: true,
          expires: 'not-a-date',
        };

        try {
          await CookieManager.set(TEST_URL, legacyCookie, {
            iosCookieStore: store.iosCookieStore,
          });
          throw new Error(
            'Default validation accepted an invalid expires value'
          );
        } catch (error) {
          assert(
            isCookieManagerError(error) && error.code === 'invalid_cookie',
            `Expected invalid_cookie, got ${describeError(error)}`
          );
        }

        const cookiesAfterRejection = await CookieManager.getAsArray(TEST_URL, {
          iosCookieStore: store.iosCookieStore,
        });
        assert(
          cookiesAfterRejection.every(
            (cookie) => cookie.name !== LEGACY_VALIDATION_COOKIE
          ),
          'Rejected structured input mutated the native store'
        );

        const stored = await CookieManager.set(TEST_URL, legacyCookie, {
          iosCookieStore: store.iosCookieStore,
          validate: false,
        });
        assert(stored, 'validate: false compatibility write returned false');

        const cookies = await CookieManager.getAsArray(TEST_URL, {
          iosCookieStore: store.iosCookieStore,
        });
        assert(
          cookies.some(
            (cookie) =>
              cookie.name === LEGACY_VALIDATION_COOKIE &&
              cookie.value === legacyCookie.value
          ),
          'Compatibility write was not returned from the native store'
        );
      }
    );
  }

  await run('setFromResponse()', async () => {
    const stored = await CookieManager.setFromResponse(
      TEST_URL,
      `${RAW_COOKIE}=${nonce}; Domain=${TEST_DOMAIN}; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax`
    );
    assert(stored, 'setFromResponse() returned false');

    const cookies = await CookieManager.getAsArray(TEST_URL);
    assert(
      cookies.some(
        (cookie) => cookie.name === RAW_COOKIE && cookie.value === nonce
      ),
      'Imported cookie was not returned'
    );
  });

  await run('Fetch response → native store', async () => {
    networkRequestURL = `${metroOrigin()}${METRO_TEST_PATH}?value=${encodeURIComponent(nonce)}`;
    const response = await fetch(networkRequestURL);
    const body = await response.text();

    assert(response.ok, `Metro endpoint returned ${response.status}: ${body}`);

    const cookies = await CookieManager.get(networkRequestURL);
    assert(
      cookies[NETWORK_COOKIE]?.value === nonce,
      'Cookie was not visible immediately after the response completed'
    );
  });

  for (const store of stores) {
    await run(`${store.label}: clearByName()`, async () => {
      try {
        const removed = await CookieManager.clearByName(
          TEST_URL,
          DUPLICATE_COOKIE,
          { iosCookieStore: store.iosCookieStore }
        );
        assert(removed, 'clearByName() returned false');
      } catch (error) {
        if (
          Platform.OS === 'android' &&
          isCookieManagerError(error) &&
          error.code === 'not_supported'
        ) {
          throw new SkippedCheck(
            'Android System WebView does not support GET_COOKIE_INFO'
          );
        }
        throw error;
      }

      const cookies = await CookieManager.getAsArray(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
      });
      assert(
        cookies.every((cookie) => cookie.name !== DUPLICATE_COOKIE),
        'A same-name variant remained after cleanup'
      );
    });
  }

  await run('removeSessionCookies()', async () => {
    const removed = await CookieManager.removeSessionCookies();
    assert(removed, 'removeSessionCookies() returned false');

    for (const store of stores) {
      const cookies = await CookieManager.getAsArray(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
      });
      assert(
        cookies.every((cookie) => cookie.name !== SESSION_COOKIE),
        `${store.label}: session cookie remained`
      );
      assert(
        cookies.some((cookie) => cookie.name === PERSISTENT_COOKIE),
        `${store.label}: persistent cookie was removed`
      );
    }
  });

  await run('Final cleanup', async () => {
    await CookieManager.clearAllStores();

    for (const store of stores) {
      const cookies = await CookieManager.getAsArray(TEST_URL, {
        iosCookieStore: store.iosCookieStore,
      });
      assert(
        cookies.every((cookie) => !cookie.name.startsWith(COOKIE_PREFIX)),
        `${store.label}: smoke-test cookies remained`
      );
    }

    if (networkRequestURL) {
      const cookies = await CookieManager.get(networkRequestURL);
      assert(
        cookies[NETWORK_COOKIE] === undefined,
        'Network response cookie remained'
      );
    }
  });

  return buildReport(checks);
};

export const preparePersistenceTest = async (): Promise<DeviceSmokeReport> => {
  const checks: DeviceSmokeCheck[] = [];
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  persistencePreparedInCurrentProcess = false;

  await recordCheck(checks, 'Clear previous test state', async () => {
    await CookieManager.clearAllStores();
  });

  for (const store of stores) {
    await recordCheck(checks, `${store.label}: prepare cookies`, async () => {
      const results = await Promise.all([
        CookieManager.set(
          PERSISTENCE_URL,
          {
            name: PERSISTENCE_MAX_AGE_COOKIE,
            value: PERSISTENCE_VALUE,
            domain: 'persistence.example.com',
            path: '/',
            secure: true,
            httpOnly: true,
            sameSite: 'lax',
            maxAge: 24 * 60 * 60,
          },
          { iosCookieStore: store.iosCookieStore }
        ),
        CookieManager.set(
          PERSISTENCE_URL,
          {
            name: PERSISTENCE_EXPIRES_COOKIE,
            value: PERSISTENCE_VALUE,
            domain: 'persistence.example.com',
            path: '/',
            secure: true,
            httpOnly: true,
            sameSite: 'lax',
            expires,
          },
          { iosCookieStore: store.iosCookieStore }
        ),
        CookieManager.set(
          PERSISTENCE_URL,
          {
            name: PERSISTENCE_SESSION_COOKIE,
            value: PERSISTENCE_VALUE,
            domain: 'persistence.example.com',
            path: '/',
            secure: true,
          },
          { iosCookieStore: store.iosCookieStore }
        ),
      ]);

      assert(results.every(Boolean), 'At least one set() returned false');

      const cookies = await CookieManager.getAsArray(PERSISTENCE_URL, {
        iosCookieStore: store.iosCookieStore,
      });
      assert(
        cookies.some(
          (cookie) =>
            cookie.name === PERSISTENCE_MAX_AGE_COOKIE &&
            cookie.value === PERSISTENCE_VALUE
        ),
        'Max-Age cookie was not visible before restart'
      );
      assert(
        cookies.some(
          (cookie) =>
            cookie.name === PERSISTENCE_EXPIRES_COOKIE &&
            cookie.value === PERSISTENCE_VALUE
        ),
        'Expires cookie was not visible before restart'
      );
      assert(
        cookies.some(
          (cookie) =>
            cookie.name === PERSISTENCE_SESSION_COOKIE &&
            cookie.value === PERSISTENCE_VALUE
        ),
        'Session cookie was not visible before restart'
      );

      const maxAgeCookie = cookies.find(
        (cookie) => cookie.name === PERSISTENCE_MAX_AGE_COOKIE
      );
      const expiresCookie = cookies.find(
        (cookie) => cookie.name === PERSISTENCE_EXPIRES_COOKIE
      );
      assert(maxAgeCookie, 'Max-Age cookie metadata was not returned');
      assert(expiresCookie, 'Expires cookie metadata was not returned');
      assertFutureExpiryWhenAvailable(maxAgeCookie, 'Max-Age cookie');
      assertFutureExpiryWhenAvailable(expiresCookie, 'Expires cookie');

      return describeCookies(cookies);
    });
  }

  const report = buildReport(checks);
  persistencePreparedInCurrentProcess = report.passed;
  return report;
};

export const verifyPersistenceTest = async (): Promise<DeviceSmokeReport> => {
  if (persistencePreparedInCurrentProcess) {
    return {
      passed: false,
      checks: [
        {
          name: 'Process restart',
          status: 'failed',
          detail: 'Force-close and relaunch the app before Verify',
        },
      ],
    };
  }

  const checks: DeviceSmokeCheck[] = [];

  for (const store of stores) {
    let restoredCookies: ReadonlyArray<Cookie> = [];

    await recordCheck(checks, `${store.label}: restored snapshot`, async () => {
      restoredCookies = await CookieManager.getAsArray(PERSISTENCE_URL, {
        iosCookieStore: store.iosCookieStore,
      });
      return describeCookies(restoredCookies);
    });

    await recordCheck(
      checks,
      `${store.label}: Max-Age cookie restored`,
      async () => {
        const cookie = restoredCookies.find(
          (item) =>
            item.name === PERSISTENCE_MAX_AGE_COOKIE &&
            item.value === PERSISTENCE_VALUE
        );
        assert(
          cookie,
          `Max-Age cookie was not restored; ${describeCookies(restoredCookies)}`
        );
        assertFutureExpiryWhenAvailable(cookie, 'Restored Max-Age cookie');
      }
    );

    await recordCheck(
      checks,
      `${store.label}: Expires cookie restored`,
      async () => {
        const cookie = restoredCookies.find(
          (item) =>
            item.name === PERSISTENCE_EXPIRES_COOKIE &&
            item.value === PERSISTENCE_VALUE
        );
        assert(
          cookie,
          `Expires cookie was not restored; ${describeCookies(restoredCookies)}`
        );
        assertFutureExpiryWhenAvailable(cookie, 'Restored Expires cookie');
      }
    );

    await recordCheck(
      checks,
      `${store.label}: session policy observed`,
      async () => {
        const restored = restoredCookies.some(
          (cookie) =>
            cookie.name === PERSISTENCE_SESSION_COOKIE &&
            cookie.value === PERSISTENCE_VALUE
        );

        return restored
          ? 'Session cookie was restored by the platform'
          : 'Session cookie was not restored by the platform';
      }
    );
  }

  if (checks.every((check) => check.status !== 'failed')) {
    await recordCheck(checks, 'Persistence test cleanup', async () => {
      await CookieManager.clearAllStores();

      for (const store of stores) {
        const cookies = await CookieManager.getAsArray(PERSISTENCE_URL, {
          iosCookieStore: store.iosCookieStore,
        });
        assert(
          cookies.every(
            (cookie) => !cookie.name.startsWith(PERSISTENCE_PREFIX)
          ),
          `${store.label}: persistence-test cookies remained`
        );
      }
    });
  } else {
    checks.push({
      name: 'Persistence test cleanup',
      status: 'skipped',
      detail: 'Skipped after failure so the restored stores remain inspectable',
    });
  }

  return buildReport(checks);
};
