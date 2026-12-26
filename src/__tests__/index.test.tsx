import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Platform } from 'react-native';

const mockNativeSubscriptionRemove = jest.fn();

jest.mock('../NativeCookieManager', () => ({
  __esModule: true,
  default: {
    onCookieChange: jest.fn(() => ({ remove: mockNativeSubscriptionRemove })),
    startCookieChangeObserving: jest.fn(),
    stopCookieChangeObserving: jest.fn(),
    removeSessionCookies: jest.fn(async () => true),
    setCookie: jest.fn(async () => true),
    copyCookies: jest.fn(async () => 0),
    setMany: jest.fn(async () => true),
    setFromResponse: jest.fn(async () => true),
    getCookies: jest.fn(async () => ({})),
    getAsArray: jest.fn(async () => []),
    getCookieHeader: jest.fn(async () => ''),
    getFromResponse: jest.fn(async () => ({})),
    getAll: jest.fn(async () => ({})),
    getAllAsArray: jest.fn(async () => []),
    clearAll: jest.fn(async () => true),
    clearAllStores: jest.fn(async () => true),
    clearByName: jest.fn(async () => true),
    clearCookies: jest.fn(async () => undefined),
    flush: jest.fn(async () => undefined),
    deleteProfile: jest.fn(async () => true),
    deleteAllProfiles: jest.fn(async () => ({ deleted: [], failed: [] })),
  },
}));

import mockNativeModule from '../NativeCookieManager';
import CookieManager, {
  isCookieManagerError,
  type CookieFilter,
  type IOSCookieStoreOptions,
} from '../index';

const mockRemoveSessionCookies = jest.mocked(
  mockNativeModule.removeSessionCookies
);
const mockSetCookie = jest.mocked(mockNativeModule.setCookie);
const mockSetMany = jest.mocked(mockNativeModule.setMany);
const mockSetFromResponse = jest.mocked(mockNativeModule.setFromResponse);
const mockGetCookies = jest.mocked(mockNativeModule.getCookies);
const mockGetAsArray = jest.mocked(mockNativeModule.getAsArray);
const mockGetCookieHeader = jest.mocked(mockNativeModule.getCookieHeader);
const mockGetFromResponse = jest.mocked(mockNativeModule.getFromResponse);
const mockGetAll = jest.mocked(mockNativeModule.getAll);
const mockGetAllAsArray = jest.mocked(mockNativeModule.getAllAsArray);
const mockClearAll = jest.mocked(mockNativeModule.clearAll);
const mockClearByName = jest.mocked(mockNativeModule.clearByName);
const mockClearCookies = jest.mocked(mockNativeModule.clearCookies);
const mockClearAllStores = jest.mocked(mockNativeModule.clearAllStores);
const mockFlush = jest.mocked(mockNativeModule.flush);
const mockDeleteProfile = jest.mocked(mockNativeModule.deleteProfile);
const mockDeleteAllProfiles = jest.mocked(mockNativeModule.deleteAllProfiles);
const mockOnCookieChange = jest.mocked(mockNativeModule.onCookieChange);
const mockStartCookieChangeObserving = jest.mocked(
  mockNativeModule.startCookieChangeObserving
);
const mockStopCookieChangeObserving = jest.mocked(
  mockNativeModule.stopCookieChangeObserving
);

const setPlatform = (os: 'ios' | 'android') => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
};

const originalPlatform = Platform.OS;

afterEach(() => {
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: originalPlatform,
  });
});

describe('copyCookies', () => {
  const url = 'https://example.com/account';
  const ios = { from: 'foundation', to: 'webKit' } as const;
  const android = { from: 'default', to: { profile: 'work' } } as const;
  const copy = jest.mocked(mockNativeModule.copyCookies);

  beforeEach(() => {
    copy.mockReset().mockResolvedValue(2);
  });

  it.each(['ios', 'android'] as const)(
    'uses the shared filter on %s',
    async (os) => {
      setPlatform(os);
      const filter = { secure: true, hostOnly: false };
      await expect(
        CookieManager.copyCookies(url, { ios, android, filter })
      ).resolves.toEqual({ copied: 2 });
      expect(copy).toHaveBeenCalledTimes(1);
      expect(copy).toHaveBeenCalledWith(
        url,
        os === 'ios' ? 'foundation' : '',
        os === 'ios' ? 'webKit' : 'work',
        filter
      );
    }
  );

  it('keeps local filters separate and distinguishes a profile named default', async () => {
    const options = {
      ios: { ...ios, filter: { name: 'web' } },
      android: {
        from: { profile: 'default' },
        to: 'default',
        filter: { name: 'app' },
      },
    } as const;
    setPlatform('android');
    await CookieManager.copyCookies(url, options);
    expect(copy).toHaveBeenCalledWith(url, 'default', '', { name: 'app' });
    setPlatform('ios');
    await CookieManager.copyCookies(url, options);
    expect(copy).toHaveBeenCalledWith(url, 'foundation', 'webKit', {
      name: 'web',
    });
  });

  it('does nothing for an omitted platform', async () => {
    setPlatform('android');
    await expect(CookieManager.copyCookies(url, { ios })).resolves.toEqual({
      copied: 0,
    });
    setPlatform('ios');
    await expect(CookieManager.copyCookies(url, { android })).resolves.toEqual({
      copied: 0,
    });
    expect(copy).not.toHaveBeenCalled();
  });

  it('forwards native failures between named profiles', async () => {
    setPlatform('android');
    const error = Object.assign(new Error('unsupported'), {
      code: 'not_supported',
    });
    copy.mockRejectedValueOnce(error);
    await expect(
      CookieManager.copyCookies(url, {
        android: { from: { profile: 'a' }, to: { profile: 'b' } },
      })
    ).rejects.toBe(error);
    expect(copy).toHaveBeenCalledWith(url, 'a', 'b', {});
  });

  it.each([
    {},
    null,
    { ios: null },
    { ios: { ...ios, to: 'foundation' } },
    { ios, filter: {} },
    {
      ios,
      android: { ...android, filter: { name: 'a' } },
      filter: { name: 'b' },
    },
    { ios, filters: {} },
    { android: { ...android, to: { profile: '' } } },
    { android: { ...android, from: android.to } },
    { android: { from: 'default', to: 'default' } },
    { android: { from: 'a', to: 'b' } },
  ])('rejects invalid routes before native access %#', async (options) => {
    await expect(
      CookieManager.copyCookies(url, options as never)
    ).rejects.toMatchObject({ code: 'invalid_cookie' });
    expect(copy).not.toHaveBeenCalled();
  });

  it('enforces route and filter exclusivity in TypeScript', () => {
    type Options = Parameters<typeof CookieManager.copyCookies>[1];
    const invalid: Options[] = [
      // @ts-expect-error At least one platform is required.
      {},
      // @ts-expect-error Cannot combine a shared filter with a local filter.
      { ios: { ...ios, filter: { name: 'a' } }, filter: { name: 'b' } },
      // @ts-expect-error The two stores must be distinct.
      { ios: { from: 'foundation', to: 'foundation' } },
      // @ts-expect-error Use a named profile on at least one side.
      { android: { from: 'default', to: 'default' } },
      // @ts-expect-error Foundation is unavailable on Android.
      { android: { from: 'foundation', to: { profile: 'work' } } },
    ];
    expect(invalid).toHaveLength(5);
  });
});

describe('addCookieChangeListener', () => {
  beforeEach(() => {
    setPlatform('ios');
    mockNativeSubscriptionRemove.mockClear();
    mockOnCookieChange.mockClear();
    mockStartCookieChangeObserving.mockClear();
    mockStopCookieChangeObserving.mockClear();
  });

  it('starts once for multiple subscribers and stops after the last removal', () => {
    const first = CookieManager.addCookieChangeListener(jest.fn());
    const second = CookieManager.addCookieChangeListener(jest.fn());

    expect(mockOnCookieChange).toHaveBeenCalledTimes(2);
    expect(mockStartCookieChangeObserving).toHaveBeenCalledTimes(1);

    first.remove();
    expect(mockStopCookieChangeObserving).not.toHaveBeenCalled();

    second.remove();
    expect(mockStopCookieChangeObserving).toHaveBeenCalledTimes(1);
    expect(mockNativeSubscriptionRemove).toHaveBeenCalledTimes(2);
  });

  it('supports repeated subscribe and unsubscribe cycles without duplicate starts', () => {
    const first = CookieManager.addCookieChangeListener(jest.fn());
    first.remove();
    first.remove();

    const second = CookieManager.addCookieChangeListener(jest.fn());
    second.remove();

    expect(mockStartCookieChangeObserving).toHaveBeenCalledTimes(2);
    expect(mockStopCookieChangeObserving).toHaveBeenCalledTimes(2);
    expect(mockNativeSubscriptionRemove).toHaveBeenCalledTimes(2);
  });

  it('forwards only the native iOS store invalidation payload', () => {
    const listener = jest.fn();
    const subscription = CookieManager.addCookieChangeListener(listener);
    const nativeListener = mockOnCookieChange.mock.calls[0]?.[0];

    nativeListener?.({ iosCookieStore: 'webKit' });

    expect(listener).toHaveBeenCalledWith({ iosCookieStore: 'webKit' });
    subscription.remove();
  });

  it('throws not_supported on Android without starting native observation', () => {
    setPlatform('android');

    try {
      CookieManager.addCookieChangeListener(jest.fn());
      throw new Error('Expected addCookieChangeListener to throw');
    } catch (error) {
      expect(isCookieManagerError(error)).toBe(true);
      expect(error).toMatchObject({ code: 'not_supported' });
    }

    expect(mockOnCookieChange).not.toHaveBeenCalled();
    expect(mockStartCookieChangeObserving).not.toHaveBeenCalled();
  });
});

describe('removeSessionCookies', () => {
  beforeEach(() => {
    mockRemoveSessionCookies.mockClear();
  });

  it('clears both iOS stores by default', async () => {
    await expect(CookieManager.removeSessionCookies()).resolves.toBe(true);
    expect(mockRemoveSessionCookies).toHaveBeenCalledWith(
      true,
      true,
      undefined
    );
  });

  it('can target each iOS store', async () => {
    await CookieManager.removeSessionCookies({ iosCookieStore: 'foundation' });
    expect(mockRemoveSessionCookies).toHaveBeenLastCalledWith(
      true,
      false,
      undefined
    );

    await CookieManager.removeSessionCookies({ iosCookieStore: 'webKit' });
    expect(mockRemoveSessionCookies).toHaveBeenLastCalledWith(
      false,
      true,
      undefined
    );

    await CookieManager.removeSessionCookies({ iosCookieStore: 'both' });
    expect(mockRemoveSessionCookies).toHaveBeenLastCalledWith(
      true,
      true,
      undefined
    );
  });

  it('rejects unknown store values with a stable code', async () => {
    await expect(
      CookieManager.removeSessionCookies({ iosCookieStore: 'invalid' as never })
    ).rejects.toMatchObject({
      code: 'invalid_cookie',
      message: 'iosCookieStore must be "foundation", "webKit", or "both"',
    });
    expect(mockRemoveSessionCookies).not.toHaveBeenCalled();
  });

  it.each([null, true, 'webKit', []])(
    'rejects non-object runtime options with a stable code',
    async (options) => {
      await expect(
        CookieManager.removeSessionCookies(options as never)
      ).rejects.toMatchObject({ code: 'invalid_cookie' });
      expect(mockRemoveSessionCookies).not.toHaveBeenCalled();
    }
  );
});

describe('set', () => {
  const cookie = { name: 'session', value: 'value' };

  beforeEach(() => {
    mockSetCookie.mockClear();
  });

  it('uses Foundation and validation by default', async () => {
    await expect(
      CookieManager.set('https://example.com', cookie)
    ).resolves.toBe(true);

    expect(mockSetCookie).toHaveBeenCalledWith(
      'https://example.com',
      cookie,
      false,
      true,
      undefined
    );
  });

  it('keeps the legacy boolean selector with validation enabled', async () => {
    await CookieManager.set('https://example.com', cookie, true);

    expect(mockSetCookie).toHaveBeenCalledWith(
      'https://example.com',
      cookie,
      true,
      true,
      undefined
    );
  });

  it('normalizes store and the temporary validation escape hatch', async () => {
    await CookieManager.set('https://example.com', cookie, {
      iosCookieStore: 'webKit',
      validate: false,
    });

    expect(mockSetCookie).toHaveBeenCalledWith(
      'https://example.com',
      cookie,
      true,
      false,
      undefined
    );
  });

  it('rejects unknown fields before reaching native code by default', async () => {
    const input = { ...cookie, partitioned: true };

    await expect(
      CookieManager.set('https://example.com', input)
    ).rejects.toMatchObject({ code: 'invalid_cookie' });
    expect(mockSetCookie).not.toHaveBeenCalled();
  });

  it('lets the v6 compatibility path ignore unknown fields', async () => {
    const input = { ...cookie, legacyAttribute: 'ignored' };

    await CookieManager.set('https://example.com', input, {
      validate: false,
    });

    expect(mockSetCookie).toHaveBeenCalledWith(
      'https://example.com',
      input,
      false,
      false,
      undefined
    );
  });

  it('rejects invalid runtime options with a stable code', async () => {
    await expect(
      CookieManager.set('https://example.com', cookie, {
        iosCookieStore: 'invalid',
      } as never)
    ).rejects.toMatchObject({ code: 'invalid_cookie' });
    expect(mockSetCookie).not.toHaveBeenCalled();
  });

  it('does not accept both as a write store selector', async () => {
    await expect(
      CookieManager.set('https://example.com', cookie, {
        iosCookieStore: 'both',
      } as never)
    ).rejects.toMatchObject({ code: 'invalid_cookie' });
    expect(mockSetCookie).not.toHaveBeenCalled();
  });
});

describe('setMany', () => {
  const cookies = [
    { name: 'session', value: 'value' },
    { name: 'theme', value: 'dark' },
  ];

  beforeEach(() => {
    mockSetMany.mockClear();
  });

  it.each([
    ['name', 42],
    ['value', true],
    ['domain', 42],
    ['path', 42],
    ['version', 1],
    ['expires', 42],
    ['sameSite', false],
    ['secure', 'true'],
    ['secure', 1],
    ['httpOnly', 'true'],
    ['httpOnly', 0],
    ['maxAge', '3600'],
    ['maxAge', true],
  ])(
    'rejects invalid %s types before writing the batch',
    async (field, value) => {
      for (const validate of [true, false]) {
        await expect(
          CookieManager.setMany(
            'https://example.com',
            [
              cookies[0]!,
              { ...cookies[1]!, [field as string]: value },
              cookies[0]!,
            ] as never,
            { validate }
          )
        ).rejects.toMatchObject({
          code: 'invalid_cookie',
          message: expect.stringContaining('index 1'),
        });
      }
      expect(mockSetMany).not.toHaveBeenCalled();
    }
  );

  it('uses Foundation and validation by default', async () => {
    await expect(
      CookieManager.setMany('https://example.com', cookies)
    ).resolves.toBe(true);

    expect(mockSetMany).toHaveBeenCalledWith(
      'https://example.com',
      cookies,
      false,
      true,
      undefined
    );
  });

  it('prevalidates every cookie before reaching native code', async () => {
    const invalidCookies = [
      cookies[0]!,
      { name: 'theme', value: 'dark', partitioned: true },
    ];

    await expect(
      CookieManager.setMany('https://example.com', invalidCookies)
    ).rejects.toMatchObject({ code: 'invalid_cookie' });
    expect(mockSetMany).not.toHaveBeenCalled();
  });

  it('treats an empty array as a valid batch', async () => {
    await expect(
      CookieManager.setMany('https://example.com', [])
    ).resolves.toBe(true);
    expect(mockSetMany).toHaveBeenCalledWith(
      'https://example.com',
      [],
      false,
      true,
      undefined
    );
  });

  it('keeps the deprecated boolean store selector', async () => {
    await CookieManager.setMany('https://example.com', cookies, true);

    expect(mockSetMany).toHaveBeenCalledWith(
      'https://example.com',
      cookies,
      true,
      true,
      undefined
    );
  });
});

describe('iOS cookie store options', () => {
  beforeEach(() => {
    mockGetCookies.mockClear();
    mockGetAsArray.mockClear();
    mockGetCookieHeader.mockClear();
    mockGetAll.mockClear();
    mockGetAllAsArray.mockClear();
    mockClearAll.mockClear();
    mockClearByName.mockClear();
    mockClearCookies.mockClear();
  });

  it('uses Foundation when options are omitted', async () => {
    await CookieManager.get('https://example.com');
    await CookieManager.getAll();
    await CookieManager.clearAll();

    expect(mockGetCookies).toHaveBeenCalledWith(
      'https://example.com',
      false,
      false,
      undefined,
      {}
    );
    expect(mockGetAll).toHaveBeenCalledWith(false, {});
    expect(mockClearAll).toHaveBeenCalledWith(false, undefined);
  });

  it('normalizes the WebKit option for every selector method', async () => {
    const options = { iosCookieStore: 'webKit' } as const;

    await CookieManager.get('https://example.com', options);
    await CookieManager.getAsArray('https://example.com', options);
    await CookieManager.getCookieHeader('https://example.com', options);
    await CookieManager.getAll(options);
    await CookieManager.getAllAsArray(options);
    await CookieManager.clearAll(options);
    await CookieManager.clearByName('https://example.com', 'session', options);

    expect(mockGetCookies).toHaveBeenCalledWith(
      'https://example.com',
      true,
      false,
      undefined,
      {}
    );
    expect(mockGetAsArray).toHaveBeenCalledWith(
      'https://example.com',
      true,
      false,
      undefined,
      {}
    );
    expect(mockGetCookieHeader).toHaveBeenCalledWith(
      'https://example.com',
      true,
      undefined,
      {}
    );
    expect(mockGetAll).toHaveBeenCalledWith(true, {});
    expect(mockGetAllAsArray).toHaveBeenCalledWith(true, {});
    expect(mockClearAll).toHaveBeenCalledWith(true, undefined);
    expect(mockClearByName).toHaveBeenCalledWith(
      'https://example.com',
      'session',
      true,
      undefined
    );
  });

  it('forwards URL matching only to URL reads', async () => {
    const options = {
      iosCookieStore: 'webKit',
      match: 'url',
    } as const;

    await CookieManager.get('https://example.com/account', options);
    await CookieManager.getAsArray('https://example.com/account', options);

    expect(mockGetCookies).toHaveBeenCalledWith(
      'https://example.com/account',
      true,
      true,
      undefined,
      {}
    );
    expect(mockGetAsArray).toHaveBeenCalledWith(
      'https://example.com/account',
      true,
      true,
      undefined,
      {}
    );
  });

  it('forwards a read filter to every supported read method', async () => {
    const filter = {
      name: 'session',
      domain: 'EXAMPLE.com',
      path: '/account',
      secure: false,
      hostOnly: false,
    } as const;
    const options = { iosCookieStore: 'webKit', filter } as const;

    await CookieManager.get('https://example.com/account', options);
    await CookieManager.getAsArray('https://example.com/account', options);
    await CookieManager.getCookieHeader('https://example.com/account', options);
    await CookieManager.getAll(options);
    await CookieManager.getAllAsArray(options);

    expect(mockGetCookies).toHaveBeenCalledWith(
      'https://example.com/account',
      true,
      false,
      undefined,
      filter
    );
    expect(mockGetAsArray).toHaveBeenCalledWith(
      'https://example.com/account',
      true,
      false,
      undefined,
      filter
    );
    expect(mockGetCookieHeader).toHaveBeenCalledWith(
      'https://example.com/account',
      true,
      undefined,
      filter
    );
    expect(mockGetAll).toHaveBeenCalledWith(true, filter);
    expect(mockGetAllAsArray).toHaveBeenCalledWith(true, filter);
  });

  it.each([
    [{}, 'Cookie filter must contain at least one field'],
    [{ secure: 'false' }, 'Cookie filter secure must be a boolean'],
    [{ hostOnly: 'false' }, 'Cookie filter hostOnly must be a boolean'],
    [{ path: 'account' }, 'Cookie filter path must start with "/"'],
  ])('rejects invalid read filter %j', async (filter, message) => {
    await expect(
      CookieManager.get('https://example.com', { filter } as never)
    ).rejects.toMatchObject({ code: 'invalid_cookie', message });
    expect(mockGetCookies).not.toHaveBeenCalled();
  });

  it('rejects an unknown URL matching option before reaching native code', async () => {
    await expect(
      CookieManager.getAsArray('https://example.com', {
        match: 'domain',
      } as never)
    ).rejects.toMatchObject({
      code: 'invalid_cookie',
      message: 'match must be "url"',
    });

    expect(mockGetAsArray).not.toHaveBeenCalled();
  });

  it('preserves legacy boolean selectors throughout v7', async () => {
    await CookieManager.get('https://example.com', true);
    await CookieManager.getAll(true);
    await CookieManager.clearByName('https://example.com', 'session', true);

    expect(mockGetCookies).toHaveBeenCalledWith(
      'https://example.com',
      true,
      false,
      undefined,
      {}
    );
    expect(mockGetAll).toHaveBeenCalledWith(true, {});
    expect(mockClearByName).toHaveBeenCalledWith(
      'https://example.com',
      'session',
      true,
      undefined
    );
  });

  it('rejects invalid selectors before reaching native code', async () => {
    await expect(
      CookieManager.get('https://example.com', {
        iosCookieStore: 'both',
      } as never)
    ).rejects.toMatchObject({ code: 'invalid_cookie' });

    expect(mockGetCookies).not.toHaveBeenCalled();
  });

  it.each([null, 'webKit', []])(
    'rejects non-object selectors before reaching native code',
    async (options) => {
      await expect(
        CookieManager.get('https://example.com', options as never)
      ).rejects.toMatchObject({ code: 'invalid_cookie' });

      expect(mockGetCookies).not.toHaveBeenCalled();
    }
  );
});

describe('clearCookies filters', () => {
  beforeEach(() => {
    setPlatform('ios');
    mockClearCookies.mockClear();
  });

  it('applies one filter to both iOS stores and propagates a WebKit error', async () => {
    const webKitError = Object.assign(new Error('WebKit deletion failed'), {
      code: 'storage_error',
    });
    mockClearCookies
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(webKitError);

    await expect(
      CookieManager.clearCookies(
        'https://example.com/account',
        { name: 'session', path: '/account' },
        { iosCookieStore: 'both' }
      )
    ).rejects.toBe(webKitError);

    expect(mockClearCookies).toHaveBeenNthCalledWith(
      1,
      'https://example.com/account',
      { name: 'session', path: '/account' },
      false,
      undefined
    );
    expect(mockClearCookies).toHaveBeenNthCalledWith(
      2,
      'https://example.com/account',
      { name: 'session', path: '/account' },
      true,
      undefined
    );
  });

  it('waits for WebKit after Foundation fails', async () => {
    const foundationError = new Error('Foundation deletion failed');
    let resolveWebKit: () => void = () => undefined;
    const webKitPending = new Promise<void>((resolve) => {
      resolveWebKit = resolve;
    });
    mockClearCookies
      .mockRejectedValueOnce(foundationError)
      .mockReturnValueOnce(webKitPending);

    const result = CookieManager.clearCookies(
      'https://example.com',
      { name: 'session' },
      { iosCookieStore: 'both' }
    );
    let settled = false;
    result.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      }
    );

    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);

    resolveWebKit();
    await expect(result).rejects.toBe(foundationError);
  });

  it('passes the validated filter before the caller can change it', async () => {
    const values: CookieFilter[] = [];
    const captureFilter: typeof mockNativeModule.clearCookies = async (
      _url,
      filter
    ) => {
      values.push({ ...filter });
    };
    mockClearCookies
      .mockImplementationOnce(captureFilter)
      .mockImplementationOnce(captureFilter);

    const filter: CookieFilter = { name: 'session', domain: 'example.com' };
    const result = CookieManager.clearCookies('https://example.com', filter, {
      iosCookieStore: 'both',
    });
    delete filter.name;

    await expect(result).resolves.toBeUndefined();
    expect(values).toEqual([
      { name: 'session', domain: 'example.com' },
      { name: 'session', domain: 'example.com' },
    ]);
  });

  it('accepts an options argument typed as a selector or a legacy boolean', async () => {
    const url = 'https://example.com';
    const filter = { name: 'session' };
    const clear = (options: IOSCookieStoreOptions | boolean) =>
      CookieManager.clearCookies(url, filter, options);

    await clear(false);
    await clear({ iosCookieStore: 'webKit' });

    expect(mockClearCookies).toHaveBeenNthCalledWith(
      1,
      url,
      filter,
      false,
      undefined
    );
    expect(mockClearCookies).toHaveBeenNthCalledWith(
      2,
      url,
      filter,
      true,
      undefined
    );
  });

  it.each([true, false])(
    'accepts hostOnly: %s as the only field',
    async (hostOnly) => {
      const url = 'https://example.com';
      await CookieManager.clearCookies(url, { hostOnly });
      expect(mockClearCookies).toHaveBeenCalledWith(
        url,
        { hostOnly },
        false,
        undefined
      );
    }
  );

  it('forwards the filter and selected store/profile', async () => {
    await CookieManager.clearCookies(
      'https://example.com/account',
      {
        name: 'session',
        domain: 'example.com',
        path: '/account',
        secure: true,
      },
      { iosCookieStore: 'webKit', profile: 'account-a' }
    );

    expect(mockClearCookies).toHaveBeenCalledWith(
      'https://example.com/account',
      {
        name: 'session',
        domain: 'example.com',
        path: '/account',
        secure: true,
      },
      true,
      'account-a'
    );
  });

  it('uses only Foundation by default and allows a partial filter', async () => {
    await CookieManager.clearCookies('https://example.com', {
      domain: 'example.com',
    });

    expect(mockClearCookies).toHaveBeenCalledTimes(1);
    expect(mockClearCookies).toHaveBeenCalledWith(
      'https://example.com',
      { domain: 'example.com' },
      false,
      undefined
    );
  });

  it.each([
    [{}, 'Cookie filter must contain at least one field'],
    [{ name: 42 }, 'Cookie filter name must be a string'],
    [{ domain: 42 }, 'Cookie filter domain must be a string'],
    [{ path: 'account' }, 'Cookie filter path must start with "/"'],
    [{ secure: 'yes' }, 'Cookie filter secure must be a boolean'],
    [{ hostOnly: 'false' }, 'Cookie filter hostOnly must be a boolean'],
    [{ unknown: true }, 'Unknown cookie filter field: unknown'],
  ])('rejects invalid filter %j', async (filter, message) => {
    await expect(
      CookieManager.clearCookies('https://example.com', filter as never)
    ).rejects.toMatchObject({ code: 'invalid_cookie', message });
    expect(mockClearCookies).not.toHaveBeenCalled();
  });
});

describe('Android profile options', () => {
  beforeEach(() => {
    setPlatform('android');
    mockSetCookie.mockClear();
    mockSetFromResponse.mockClear();
    mockGetCookies.mockClear();
    mockGetAsArray.mockClear();
    mockGetCookieHeader.mockClear();
    mockClearAll.mockClear();
    mockClearByName.mockClear();
    mockClearCookies.mockClear();
    mockRemoveSessionCookies.mockClear();
    mockFlush.mockClear();
    mockGetFromResponse.mockClear();
    mockClearAllStores.mockClear();
    mockDeleteProfile.mockClear();
    mockDeleteAllProfiles.mockClear();
  });

  it('forwards the same profile name to reads, writes, cleanup, and flush', async () => {
    const options = { profile: 'account-a' } as const;
    const cookie = { name: 'session', value: 'value' };

    await CookieManager.set('https://example.com', cookie, options);
    await CookieManager.setFromResponse(
      'https://example.com',
      'session=value',
      options
    );
    await CookieManager.get('https://example.com', options);
    await CookieManager.getAsArray('https://example.com', options);
    await CookieManager.getCookieHeader('https://example.com', options);
    await CookieManager.getFromResponse('https://example.com', options);
    await CookieManager.clearAll(options);
    await CookieManager.clearAllStores();
    await CookieManager.clearByName('https://example.com', 'session', options);
    await CookieManager.clearCookies(
      'https://example.com',
      { name: 'session', path: '/' },
      options
    );
    await CookieManager.removeSessionCookies(options);
    await CookieManager.flush(options);

    expect(mockSetCookie).toHaveBeenCalledWith(
      'https://example.com',
      cookie,
      false,
      true,
      'account-a'
    );
    expect(mockSetFromResponse).toHaveBeenCalledWith(
      'https://example.com',
      'session=value',
      'account-a'
    );
    expect(mockGetCookies).toHaveBeenCalledWith(
      'https://example.com',
      false,
      false,
      'account-a',
      {}
    );
    expect(mockGetAsArray).toHaveBeenCalledWith(
      'https://example.com',
      false,
      false,
      'account-a',
      {}
    );
    expect(mockGetCookieHeader).toHaveBeenCalledWith(
      'https://example.com',
      false,
      'account-a',
      {}
    );
    expect(mockGetFromResponse).toHaveBeenCalledWith(
      'https://example.com',
      'account-a'
    );
    expect(mockClearAll).toHaveBeenCalledWith(false, 'account-a');
    expect(mockClearAllStores).toHaveBeenCalledTimes(1);
    expect(mockClearByName).toHaveBeenCalledWith(
      'https://example.com',
      'session',
      false,
      'account-a'
    );
    expect(mockClearCookies).toHaveBeenCalledWith(
      'https://example.com',
      { name: 'session', path: '/' },
      false,
      'account-a'
    );
    expect(mockRemoveSessionCookies).toHaveBeenCalledWith(
      true,
      true,
      'account-a'
    );
    expect(mockFlush).toHaveBeenCalledWith('account-a');
  });

  it('performs one profiled operation when both is requested on Android', async () => {
    await CookieManager.clearCookies(
      'https://example.com/account',
      { name: 'session' },
      { iosCookieStore: 'both', profile: 'account-a' }
    );

    expect(mockClearCookies).toHaveBeenCalledTimes(1);
    expect(mockClearCookies).toHaveBeenCalledWith(
      'https://example.com/account',
      { name: 'session' },
      false,
      'account-a'
    );
  });

  it('supports profile lifecycle methods', async () => {
    await expect(CookieManager.deleteProfile('account-a')).resolves.toBe(true);
    await expect(CookieManager.deleteAllProfiles()).resolves.toEqual({
      deleted: [],
      failed: [],
    });

    expect(mockDeleteProfile).toHaveBeenCalledWith('account-a');
    expect(mockDeleteAllProfiles).toHaveBeenCalledTimes(1);
  });

  it('rejects non-string profile values before reaching native code', async () => {
    await expect(
      CookieManager.get('https://example.com', { profile: 42 } as never)
    ).rejects.toMatchObject({
      code: 'invalid_cookie',
      message: 'profile must be a string',
    });
    expect(mockGetCookies).not.toHaveBeenCalled();
  });
});
