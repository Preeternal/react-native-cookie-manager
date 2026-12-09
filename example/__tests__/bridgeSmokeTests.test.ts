import { beforeEach, expect, jest, test } from '@jest/globals';
import CookieManager, {
  isCookieManagerError,
  type Cookie,
  type CookieReadOptions,
} from '@preeternal/react-native-cookie-manager';
import { runBridgeSmoke } from '../src/bridgeSmokeTests';

jest.mock('@preeternal/react-native-cookie-manager', () => ({
  __esModule: true,
  isCookieManagerError: jest.fn(() => false),
  default: {
    set: jest.fn(),
    get: jest.fn(),
    getAsArray: jest.fn(),
    getCookieHeader: jest.fn(),
    getAll: jest.fn(),
    getAllAsArray: jest.fn(),
    clearCookies: jest.fn(),
    clearByName: jest.fn(),
    clearAll: jest.fn(),
    removeSessionCookies: jest.fn(),
  },
}));

const host = {
  getConstants: () => ({
    mode: 'cold-set',
    url: 'http://localhost/',
    value: 'test',
  }),
  request: jest.fn<() => Promise<string>>(),
  diagnostics: async () => ({ lateCallbackDelivered: false, settlements: 0 }),
};

type ReadMethod =
  'get' | 'getAsArray' | 'getCookieHeader' | 'getAll' | 'getAllAsArray';
let ignoredMethod: ReadMethod | undefined;
let ignoreOnlyPath: boolean;
let stored: Map<string, Cookie>;

const read = (
  method: ReadMethod,
  selection?: CookieReadOptions | boolean
): Cookie[] => {
  const options = typeof selection === 'object' ? selection : undefined;
  const filter =
    method === ignoredMethod
      ? ignoreOnlyPath
        ? { ...options?.filter, path: undefined }
        : undefined
      : options?.filter;
  return [...stored.values()].filter(
    (cookie) =>
      (!filter?.name || cookie.name === filter.name) &&
      (!filter?.path || cookie.path === filter.path)
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  stored = new Map();
  ignoredMethod = undefined;
  ignoreOnlyPath = false;
  jest.mocked(CookieManager.set).mockImplementation(async (_url, cookie) => {
    stored.set(`${cookie.name}:${cookie.path}`, {
      ...cookie,
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    return true;
  });
  jest
    .mocked(CookieManager.get)
    .mockImplementation(async (_url, options) =>
      Object.fromEntries(
        read('get', options).map((cookie) => [cookie.name, cookie])
      )
    );
  jest
    .mocked(CookieManager.getAsArray)
    .mockImplementation(async (_url, options) => read('getAsArray', options));
  jest
    .mocked(CookieManager.getCookieHeader)
    .mockImplementation(async (_url, options) =>
      read('getCookieHeader', options)
        .map((cookie) => `${cookie.name}=${cookie.value}`)
        .join('; ')
    );
  jest
    .mocked(CookieManager.getAll)
    .mockImplementation(async (options) =>
      Object.fromEntries(
        read('getAll', options).map((cookie) => [cookie.name, cookie])
      )
    );
  jest
    .mocked(CookieManager.getAllAsArray)
    .mockImplementation(async (options) => read('getAllAsArray', options));
  jest
    .mocked(CookieManager.clearCookies)
    .mockImplementation(async (_url, filter) => {
      for (const [key, cookie] of stored) {
        if (cookie.name === filter.name && cookie.path === filter.path)
          stored.delete(key);
      }
    });
  jest
    .mocked(CookieManager.clearByName)
    .mockImplementation(async (_url, name) => {
      for (const [key, cookie] of stored) {
        if (cookie.name === name) stored.delete(key);
      }
      return true;
    });
  jest.mocked(CookieManager.clearAll).mockImplementation(async () => {
    stored.clear();
    return true;
  });
  host.request.mockImplementation(async () =>
    JSON.stringify({
      cookie: [...stored.values()]
        .map((cookie) => `${cookie.name}=${cookie.value}`)
        .join('; '),
    })
  );
});

test.each(['cold-set', 'cold-get'])(
  '%s checks its first operation, WebView visibility and cleanup without a restart fixture',
  async (mode) => {
    await expect(
      runBridgeSmoke({
        ...host,
        getConstants: () => ({ ...host.getConstants(), mode }),
      })
    ).resolves.toBeUndefined();
    const firstSet = jest.mocked(CookieManager.set).mock
      .invocationCallOrder[0]!;
    const firstGet = jest.mocked(CookieManager.get).mock
      .invocationCallOrder[0]!;
    expect(firstSet < firstGet).toBe(mode === 'cold-set');
    expect(host.request).toHaveBeenCalledTimes(2);
    expect(stored.size).toBe(0);
  }
);

test('cold-get rejects unexpected data in a fresh installation', async () => {
  jest.mocked(CookieManager.get).mockResolvedValueOnce({
    stale: { name: 'stale', value: 'previous-run' },
  });
  await expect(
    runBridgeSmoke({
      ...host,
      getConstants: () => ({ ...host.getConstants(), mode: 'cold-get' }),
    })
  ).rejects.toThrow('Cold read of a fresh store was not empty');
  expect(CookieManager.set).not.toHaveBeenCalled();
});

test('smoke rejects a maxAge cookie that became a session cookie', async () => {
  jest.mocked(CookieManager.get).mockResolvedValueOnce({
    cm_bridge_persistent: { name: 'cm_bridge_persistent', value: 'test' },
  });
  await expect(runBridgeSmoke(host)).rejects.toThrow('future expiry');
});

test('smoke rejects a WebView request missing the written cookie', async () => {
  host.request.mockResolvedValueOnce(JSON.stringify({ cookie: '' }));
  await expect(runBridgeSmoke(host)).rejects.toThrow('request missed cookie');
});

test('smoke rejects stale WebView cookies after successful API deletion', async () => {
  host.request.mockResolvedValue(
    JSON.stringify({ cookie: 'cm_bridge_persistent=test' })
  );
  await expect(runBridgeSmoke(host)).rejects.toThrow(
    'retained a deleted cookie'
  );
});

test('smoke rejects clearByName that leaves the cookie in the store', async () => {
  jest
    .mocked(CookieManager.clearByName)
    .mockImplementation(async (_url, name) => {
      if (name.endsWith('_decoy')) stored.delete(`${name}:/`);
      return true;
    });
  await expect(runBridgeSmoke(host)).rejects.toThrow(
    'Cookie remained after clearByName'
  );
});

test('smoke rejects clearAll that leaves the cookie in the store', async () => {
  jest.mocked(CookieManager.clearAll).mockResolvedValue(true);
  await expect(runBridgeSmoke(host)).rejects.toThrow(
    'Cookie remained after clearAll'
  );
});

test.each(['timeout-set', 'timeout-read', 'timeout-delete'])(
  '%s initializes WebKit before testing timeout and late callback handling',
  async (mode) => {
    const error = {
      code: 'storage_error',
      message: 'WebKit did not answer the injected operation',
    };
    jest.mocked(isCookieManagerError).mockReturnValue(true);
    if (mode === 'timeout-set') {
      jest.mocked(CookieManager.set).mockRejectedValueOnce(error);
    } else {
      jest
        .mocked(CookieManager.removeSessionCookies)
        .mockRejectedValueOnce(error);
    }
    await expect(
      runBridgeSmoke({
        ...host,
        getConstants: () => ({ ...host.getConstants(), mode }),
        diagnostics: async () => ({
          lateCallbackDelivered: true,
          settlements: 1,
        }),
      })
    ).resolves.toBeUndefined();
    const warmup =
      mode === 'timeout-set' ? CookieManager.getAll : CookieManager.set;
    const operation =
      mode === 'timeout-set'
        ? CookieManager.set
        : CookieManager.removeSessionCookies;
    expect(jest.mocked(warmup).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(operation).mock.invocationCallOrder[0]!
    );
  }
);

const methods: ReadMethod[] = [
  'get',
  'getAsArray',
  'getCookieHeader',
  'getAll',
  'getAllAsArray',
];

test.each(methods)(
  'bridge smoke rejects %s ignoring the name filter',
  async (method) => {
    ignoredMethod = method;
    await expect(runBridgeSmoke(host)).rejects.toThrow('Filtered');
  }
);

test.each(methods)(
  'bridge smoke rejects %s ignoring the path filter',
  async (method) => {
    ignoredMethod = method;
    ignoreOnlyPath = true;
    await expect(runBridgeSmoke(host)).rejects.toThrow('Path-filtered');
  }
);
