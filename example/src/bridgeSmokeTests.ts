import CookieManager, {
  isCookieManagerError,
} from '@preeternal/react-native-cookie-manager';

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
  if (mode === 'prepare') {
    // The first WebKit operation in this process: no App, refresh or observers.
    assert(await CookieManager.set(url, cookie, options), 'Cold set failed');
    assert(
      (await CookieManager.get(url, options))[name]?.value === value,
      'Cold read failed'
    );
    const response = JSON.parse(await host.request(url)) as { cookie: string };
    assert(
      response.cookie.includes(`${name}=${value}`),
      'First WKWebView request missed cookie'
    );
    return; // Keep the persistent cookie for a fresh process.
  }
  if (mode === 'verify') {
    assert(
      (await CookieManager.get(url, options))[name]?.value === value,
      'Cookie missing after restart'
    );
    assert(
      await CookieManager.clearByName(url, name, options),
      'Scoped cleanup failed'
    );
    assert(
      !(await CookieManager.get(url, options))[name],
      'Cookie remained after clearByName'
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
  if (mode === 'timeout-set') {
    operation = () => CookieManager.set(url, cookie, options);
  } else if (mode === 'timeout-read') {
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
