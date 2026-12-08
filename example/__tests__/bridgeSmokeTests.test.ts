import { beforeEach, expect, jest, test } from '@jest/globals';
import CookieManager, {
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
  },
}));

const host = {
  getConstants: () => ({
    mode: 'prepare',
    url: 'http://localhost/',
    value: 'test',
  }),
  request: async () => JSON.stringify({ cookie: 'cm_bridge_persistent=test' }),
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
  stored = new Map();
  ignoredMethod = undefined;
  ignoreOnlyPath = false;
  jest.mocked(CookieManager.set).mockImplementation(async (_url, cookie) => {
    stored.set(`${cookie.name}:${cookie.path}`, cookie);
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
});

test('bridge smoke accepts filtering and leaves the restart fixture intact', async () => {
  await expect(runBridgeSmoke(host)).resolves.toBeUndefined();
  expect([...stored.values()]).toEqual([
    { name: 'cm_bridge_persistent', value: 'test', path: '/', maxAge: 3600 },
  ]);
});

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
