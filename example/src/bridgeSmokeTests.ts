import CookieManager, {
  isCookieManagerError,
} from '@preeternal/react-native-cookie-manager';
import { TurboModuleRegistry } from 'react-native';
import type { Spec } from '../../src/NativeCookieManager';

type SmokeHost = {
  getConstants(): { mode: string; url: string; value: string };
  request(url: string): Promise<string>;
  diagnostics(): Promise<{
    lateCallbackDelivered: boolean;
    settlements: number;
  }>;
};

const options = { iosCookieStore: 'webKit' } as const;
const name = 'cm_bridge_persistent';

const assert: (condition: unknown, message: string) => asserts condition = (
  condition,
  message
) => {
  if (!condition) throw new Error(message);
};

export async function runBridgeSmoke(host: SmokeHost): Promise<void> {
  const { mode, url, value } = host.getConstants();
  const cookie = { name, value, path: '/', maxAge: 3600 };
  if (mode === 'copy-cookies') {
    const ios = { from: 'foundation', to: 'webKit' } as const;
    const other = 'cm_copy_excluded';
    await CookieManager.setMany(url, [
      { ...cookie, httpOnly: true },
      { ...cookie, path: '/private' },
      { ...cookie, name: other },
    ]);
    const excluded = await CookieManager.copyCookies(url, {
      ios,
      filter: { name, hostOnly: false },
    });
    assert(excluded.copied === 0, 'Domain filter included a host-only cookie');
    const result = await CookieManager.copyCookies(url, {
      ios,
      filter: { name, hostOnly: true },
    });
    assert(result.copied === 1, 'Copy must use the URL and filter');
    const stored = await CookieManager.getAllAsArray(options);
    assert(
      stored.filter((c) => c.name === name).length === 1 &&
        stored.some(
          (c) => c.name === name && c.httpOnly && c.value === value
        ) &&
        !stored.some((c) => c.name === other),
      'Incorrect WebKit selection'
    );
    const request = JSON.parse(await host.request(url)) as { cookie: string };
    assert(
      request.cookie.includes(name + '=' + value),
      'Missing copied cookie on first request'
    );
    await CookieManager.set(url, { ...cookie, value: 'replacement' });
    const reverse = await CookieManager.copyCookies(url, {
      ios: { from: 'webKit', to: 'foundation', filter: { name } },
    });
    assert(
      reverse.copied === 1 &&
        (await CookieManager.get(url))[name]?.value === value,
      'Reverse copy did not replace the destination'
    );
    assert(
      (await CookieManager.get(url, options))[name]?.value === value,
      'Source was changed'
    );
    assert(
      (
        await CookieManager.copyCookies(url, {
          ios,
          filter: { name: 'absent' },
        })
      ).copied === 0,
      'Empty selection must report zero'
    );
    await CookieManager.clearCookies(url, { name, hostOnly: false }, options);
    assert(
      (
        await CookieManager.get(url, { ...options, filter: { hostOnly: true } })
      )[name]?.value === value,
      'Domain cleanup removed a host-only cookie'
    );
    await CookieManager.clearCookies(url, { name, hostOnly: true }, options);
    assert(
      !(await CookieManager.get(url, options))[name],
      'Host-only cleanup failed'
    );
    await CookieManager.clearAllStores();
    return;
  }
  if (mode === 'clear-both') {
    const stores = ['foundation', 'webKit'] as const;
    const filter = { name, path: '/account' };
    const accountCookie = { ...cookie, path: filter.path };
    const readStore = (iosCookieStore: (typeof stores)[number]) =>
      CookieManager.getAllAsArray({ iosCookieStore, filter: { name } });

    for (const iosCookieStore of stores) {
      await CookieManager.setMany(url, [cookie, accountCookie], {
        iosCookieStore,
      });
      const initial = await readStore(iosCookieStore);
      assert(
        initial.some(({ path }) => path === '/') &&
          initial.some(({ path }) => path === filter.path),
        `${iosCookieStore}: missing cleanup fixtures`
      );
    }

    for (const attempt of ['initial cleanup', 'no matching cookies']) {
      await CookieManager.clearCookies(url, filter, { iosCookieStore: 'both' });
      for (const iosCookieStore of stores) {
        const remaining = await readStore(iosCookieStore);
        assert(
          remaining.length === 1 &&
            remaining[0]?.path === '/' &&
            remaining[0]?.value === value,
          `${iosCookieStore}: expected only the root cookie after ${attempt}`
        );
      }
    }
    return;
  }
  if (mode === 'batch-validation') {
    // Bypass JS prevalidation to exercise the native NSArray boundary itself.
    const native = TurboModuleRegistry.getEnforcing<Spec>('CookieManager');
    const invalidFields: Array<[string, unknown]> = [
      ['path', 42],
      ['expires', 42],
      ['domain', 42],
      ['version', 1],
      ['secure', 'true'],
      ['secure', 1],
      ['httpOnly', 'true'],
      ['httpOnly', 0],
      ['maxAge', true],
      ['value', 'bad; Secure'],
    ];
    for (const iosCookieStore of ['foundation', 'webKit'] as const) {
      const selection = { iosCookieStore };
      const fixtureName = 'cm_batch_validation';
      await CookieManager.set(
        url,
        { name: fixtureName, value: 'original' },
        selection
      );
      for (const [field, invalidValue] of invalidFields) {
        for (const validate of [true, false]) {
          let rejected = false;
          try {
            await native.setMany(
              url,
              [
                { name: fixtureName, value: 'changed' },
                {
                  name: 'cm_invalid_middle',
                  value: 'value',
                  [field]: invalidValue,
                },
                { name: 'cm_batch_after', value: 'after' },
              ] as never,
              iosCookieStore === 'webKit',
              validate,
              undefined
            );
          } catch (error) {
            assert(
              isCookieManagerError(error) && error.code === 'invalid_cookie',
              `Wrong native validation error for ${field}`
            );
            assert(
              error.message.includes('index 1'),
              'Missing invalid item index'
            );
            rejected = true;
          }
          assert(rejected, `Native batch accepted invalid ${field}`);
          const stored = await CookieManager.get(url, selection);
          assert(
            stored[fixtureName]?.value === 'original',
            'Validation failure partially overwrote the store'
          );
          assert(
            !stored.cm_batch_after,
            'Validation failure wrote a later item'
          );
        }
      }
      await CookieManager.clearByName(url, fixtureName, selection);
    }
    return;
  }
  if (mode === 'cold-set' || mode === 'cold-get') {
    if (mode === 'cold-get') {
      // Each mode has a fresh app container. Read must initialize WebKit too.
      assert(
        Object.keys(await CookieManager.get(url, options)).length === 0,
        'Cold read of a fresh store was not empty'
      );
    }
    // In cold-set this is the first WebKit operation: no refresh or observers.
    assert(await CookieManager.set(url, cookie, options), 'Cold set failed');
    const storedCookie = (await CookieManager.get(url, options))[name];
    assert(storedCookie?.value === value, 'Read after set failed');
    assert(
      Date.parse(storedCookie.expires ?? '') > Date.now(),
      'maxAge cookie did not retain a future expiry'
    );
    const decoyName = `${name}_decoy`;
    const scopedURL = `${url}account/profile`;
    assert(
      await CookieManager.set(url, { ...cookie, name: decoyName }, options),
      'Decoy cookie was not stored'
    );
    assert(
      Object.keys(await CookieManager.get(url, options)).length === 2,
      'Name-filter fixture must contain both cookies'
    );
    const filtered = await CookieManager.get(url, {
      ...options,
      filter: { name },
    });
    assert(
      Object.keys(filtered).length === 1 && filtered[name]?.value === value,
      'Filtered cold read failed'
    );
    const filteredArray = await CookieManager.getAsArray(url, {
      ...options,
      filter: { name },
    });
    assert(
      filteredArray.length === 1 &&
        filteredArray[0]?.name === name &&
        filteredArray[0]?.value === value,
      'Filtered array read failed'
    );
    assert(
      (await CookieManager.getCookieHeader(url, {
        ...options,
        filter: { name },
      })) === `${name}=${value}`,
      'Filtered header read failed'
    );
    const filteredAll = await CookieManager.getAll({
      ...options,
      filter: { name },
    });
    assert(
      Object.keys(filteredAll).length === 1 &&
        filteredAll[name]?.value === value,
      'Filtered getAll read failed'
    );
    const filteredAllArray = await CookieManager.getAllAsArray({
      ...options,
      filter: { name },
    });
    assert(
      filteredAllArray.length === 1 &&
        filteredAllArray[0]?.name === name &&
        filteredAllArray[0]?.value === value,
      'Filtered getAllAsArray read failed'
    );
    assert(
      await CookieManager.set(
        scopedURL,
        { ...cookie, path: '/account', value: 'account' },
        options
      ),
      'Scoped cookie was not stored'
    );
    assert(
      (await CookieManager.getAsArray(scopedURL, options)).length === 3,
      'Path-filter fixture must contain both paths and the decoy'
    );
    const scopedOptions = {
      ...options,
      match: 'url',
      filter: { name, path: '/account' },
    } as const;
    const scopedCookies = await CookieManager.getAsArray(
      scopedURL,
      scopedOptions
    );
    assert(
      scopedCookies.length === 1 && scopedCookies[0]?.value === 'account',
      'Path-filtered array read failed'
    );
    const scopedObject = await CookieManager.get(scopedURL, scopedOptions);
    assert(
      Object.keys(scopedObject).length === 1 &&
        scopedObject[name]?.value === 'account',
      'Path-filtered object read failed'
    );
    assert(
      (await CookieManager.getCookieHeader(scopedURL, scopedOptions)) ===
        `${name}=account`,
      'Path-filtered header read failed'
    );
    const scopedAll = await CookieManager.getAll(scopedOptions);
    assert(
      Object.keys(scopedAll).length === 1 &&
        scopedAll[name]?.value === 'account',
      'Path-filtered getAll failed'
    );
    const scopedAllArray = await CookieManager.getAllAsArray(scopedOptions);
    assert(
      scopedAllArray.length === 1 && scopedAllArray[0]?.value === 'account',
      'Path-filtered getAllAsArray failed'
    );
    const rootOptions = { ...options, filter: { name, path: '/' } };
    assert(
      (await CookieManager.get(scopedURL, rootOptions))[name]?.value === value,
      'Path-filtered object read lost the root variant before collapsing'
    );
    assert(
      (await CookieManager.getAll(rootOptions))[name]?.value === value,
      'Path-filtered getAll lost the root variant before collapsing'
    );
    const missingOptions = { ...options, filter: { name: `${name}_missing` } };
    assert(
      Object.keys(await CookieManager.get(url, missingOptions)).length === 0,
      'Missing-name object read was not empty'
    );
    assert(
      (await CookieManager.getAsArray(url, missingOptions)).length === 0,
      'Missing-name array read was not empty'
    );
    assert(
      (await CookieManager.getCookieHeader(url, missingOptions)) === '',
      'Missing-name header was not empty'
    );
    assert(
      Object.keys(await CookieManager.getAll(missingOptions)).length === 0,
      'Missing-name getAll was not empty'
    );
    assert(
      (await CookieManager.getAllAsArray(missingOptions)).length === 0,
      'Missing-name getAllAsArray was not empty'
    );
    // Keep only the root cookie for the first real WebView request.
    await CookieManager.clearCookies(
      scopedURL,
      { name, path: '/account' },
      options
    );
    await CookieManager.clearByName(url, decoyName, options);
    const response = JSON.parse(await host.request(url)) as { cookie: string };
    assert(
      response.cookie.includes(`${name}=${value}`),
      'First WKWebView request missed cookie'
    );
    // Check mutations in the same process. WebKit does not promise to persist
    // cookies to disk before an immediate simctl terminate.
    assert(
      await CookieManager.clearByName(url, name, options),
      'Scoped cleanup failed'
    );
    assert(
      !(await CookieManager.get(url, options))[name],
      'Cookie remained after clearByName'
    );
    const afterDeletion = JSON.parse(await host.request(url)) as {
      cookie: string;
    };
    assert(
      afterDeletion.cookie === '',
      'WKWebView request retained a deleted cookie'
    );
    await CookieManager.set(url, cookie, options);
    await CookieManager.clearAll(options);
    assert(
      !(await CookieManager.get(url, options))[name],
      'Cookie remained after clearAll'
    );
    return;
  }

  let operation: () => Promise<unknown>;
  // Cold startup is covered separately. Initialize the real store through a
  // different operation so the injected timeout tests callback handling rather
  // than the simulator's WebKit process startup speed.
  if (mode === 'timeout-set') {
    await CookieManager.getAll(options);
    operation = () => CookieManager.set(url, cookie, options);
  } else if (mode === 'timeout-read') {
    await CookieManager.set(url, cookie, options);
    operation = () => CookieManager.removeSessionCookies(options);
  } else if (mode === 'timeout-delete') {
    await CookieManager.set(
      url,
      { name: 'cm_bridge_session', value: 'session' },
      options
    );
    operation = () => CookieManager.removeSessionCookies(options);
  } else {
    throw new Error(`Unknown smoke mode: ${mode}`);
  }
  let settlements = 0;
  await operation().then(
    () => {
      settlements += 1;
      throw new Error('Expected storage_error');
    },
    (error: unknown) => {
      settlements += 1;
      assert(
        isCookieManagerError(error) && error.code === 'storage_error',
        `Wrong bridge error: ${String(error)}`
      );
      assert(
        error.message.includes('WebKit did not answer'),
        'Missing timeout diagnostic'
      );
    }
  );
  // WebKit process startup can outlast the injected timeout. Wait for evidence
  // of the late callback rather than relying on a fixed simulator timing.
  const deadline = Date.now() + 10_000;
  let delivered = false;
  while (Date.now() < deadline && !delivered) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    delivered = (await host.diagnostics()).lateCallbackDelivered;
  }
  assert(delivered, 'Late native callback was not exercised');
  assert(
    (await host.diagnostics()).settlements === 1,
    'Native completion ran more than once'
  );
  assert(settlements === 1, 'JS operation settled more than once');
}
