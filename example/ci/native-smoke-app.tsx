import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import CookieManager, {
  isCookieManagerError,
} from '@preeternal/react-native-cookie-manager';

const URL = 'https://app.example.com';
const COOKIE_NAME = 'ci_native_smoke';
const PROFILE_URL = 'https://profile.example.com';

const assert: (condition: unknown, message: string) => asserts condition = (
  condition,
  message
) => {
  if (!condition) {
    throw new Error(message);
  }
};

async function runAndroidProfileSmoke(hasAttributes: boolean): Promise<void> {
  const suffix = String(Date.now());
  const profileA = `ci-profile-a-${suffix}`;
  const profileB = `ci-profile-b-${suffix}`;

  await CookieManager.set(PROFILE_URL, {
    name: 'ci_profile_default',
    value: 'default',
    path: '/',
  });
  await CookieManager.set(
    PROFILE_URL,
    { name: 'ci_profile_a', value: 'a', path: '/' },
    { profile: profileA }
  );
  await CookieManager.set(
    PROFILE_URL,
    { name: 'ci_profile_b', value: 'b', path: '/' },
    { profile: profileB }
  );

  assert(
    (await CookieManager.get(PROFILE_URL)).ci_profile_default?.value ===
      'default',
    'Default profile cookie was not stored'
  );
  assert(
    (await CookieManager.get(PROFILE_URL)).ci_profile_a === undefined,
    'Named profile cookie leaked into the default profile'
  );
  assert(
    (await CookieManager.get(PROFILE_URL, { profile: profileA })).ci_profile_a
      ?.value === 'a',
    'Profile A cookie was not isolated'
  );
  assert(
    (await CookieManager.get(PROFILE_URL, { profile: profileB })).ci_profile_b
      ?.value === 'b',
    'Profile B cookie was not isolated'
  );

  if (hasAttributes) {
    const name = 'ci_copy_session';
    await CookieManager.setFromResponse(
      PROFILE_URL,
      name + '=native; Path=/; Secure; HttpOnly'
    );
    const filter = { name, hostOnly: true, secure: true };
    const result = await CookieManager.copyCookies(PROFILE_URL, {
      ios: { from: 'foundation', to: 'webKit' },
      android: { from: 'default', to: { profile: profileA } },
      filter,
    });
    const target = await CookieManager.get(PROFILE_URL, {
      profile: profileA,
      filter,
    });
    assert(
      result.copied === 1 &&
        target[name]?.value === 'native' &&
        target[name]?.httpOnly,
      'Profile copy lost the session or its attributes'
    );
    await CookieManager.clearCookies(PROFILE_URL, filter, {
      profile: profileA,
    });
    assert(
      !(await CookieManager.get(PROFILE_URL, { profile: profileA }))[name] &&
        (await CookieManager.get(PROFILE_URL))[name]?.value === 'native',
      'Profile cleanup failed or affected the source'
    );
  }

  await CookieManager.clearAll({ profile: profileA });
  assert(
    (await CookieManager.get(PROFILE_URL, { profile: profileA }))
      .ci_profile_a === undefined,
    'clearAll(profile A) did not clear profile A'
  );
  assert(
    (await CookieManager.get(PROFILE_URL, { profile: profileB })).ci_profile_b
      ?.value === 'b',
    'clearAll(profile A) cleared profile B'
  );

  await CookieManager.clearAllStores();
  assert(
    (await CookieManager.get(PROFILE_URL)).ci_profile_default === undefined,
    'clearAllStores() did not clear the default profile'
  );
  assert(
    (await CookieManager.get(PROFILE_URL, { profile: profileB }))
      .ci_profile_b === undefined,
    'clearAllStores() did not clear profile B'
  );

  const deletion = await CookieManager.deleteAllProfiles();
  assert(
    Array.isArray(deletion.deleted),
    'deleteAllProfiles() missing deleted'
  );
  assert(Array.isArray(deletion.failed), 'deleteAllProfiles() missing failed');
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
      deletion.failed.filter((failure) => failure.profile === profile).length;
    assert(count === 1, `Expected exactly one deletion result for ${profile}`);
  }
}

export default function App() {
  const [status, setStatus] = useState('Running native smoke test…');

  useEffect(() => {
    let active = true;

    Promise.resolve()
      .then(async () => {
        await CookieManager.clearAllStores();
        const stored = await CookieManager.set(URL, {
          name: COOKIE_NAME,
          value: 'passed',
          path: '/',
        });
        const cookies = await CookieManager.getAsArray(URL);
        const found = cookies.some(
          (cookie) => cookie.name === COOKIE_NAME && cookie.value === 'passed'
        );

        if (!stored || !found) {
          throw new Error('CookieManager native round trip failed');
        }

        assert(
          await CookieManager.set(URL, {
            name: `${COOKIE_NAME}_decoy`,
            value: 'excluded',
            path: '/',
          }),
          'Decoy cookie was not stored'
        );
        assert(
          (await CookieManager.getAsArray(URL)).length === 2,
          'Name-filter fixture must contain both cookies'
        );

        const filtered = await CookieManager.get(URL, {
          filter: { name: COOKIE_NAME },
        });
        assert(
          Object.keys(filtered).length === 1 &&
            filtered[COOKIE_NAME]?.value === 'passed',
          'Name-filtered read failed'
        );
        const filteredArray = await CookieManager.getAsArray(URL, {
          filter: { name: COOKIE_NAME },
        });
        assert(
          filteredArray.length === 1 &&
            filteredArray[0]?.name === COOKIE_NAME &&
            filteredArray[0]?.value === 'passed',
          'Name-filtered array read failed'
        );
        const filteredHeader = await CookieManager.getCookieHeader(URL, {
          filter: { name: COOKIE_NAME },
        });
        assert(
          filteredHeader === `${COOKIE_NAME}=passed`,
          'Name-filtered header read failed'
        );

        const missingOptions = { filter: { name: `${COOKIE_NAME}_missing` } };
        assert(
          Object.keys(await CookieManager.get(URL, missingOptions)).length ===
            0,
          'Missing-name object read was not empty'
        );
        assert(
          (await CookieManager.getAsArray(URL, missingOptions)).length === 0,
          'Missing-name array read was not empty'
        );
        assert(
          (await CookieManager.getCookieHeader(URL, missingOptions)) === '',
          'Missing-name header was not empty'
        );

        const scopedURL = `${URL}/account/profile`;
        assert(
          await CookieManager.set(scopedURL, {
            name: COOKIE_NAME,
            value: 'account',
            path: '/account',
          }),
          'Scoped cookie was not stored'
        );
        assert(
          (await CookieManager.getAsArray(scopedURL)).length === 3,
          'Path-filter fixture must contain both paths and the decoy'
        );

        let hasAttributes = true;
        try {
          const scopedOptions = {
            filter: { name: COOKIE_NAME, path: '/account' },
          };
          const scoped = await CookieManager.getAsArray(
            scopedURL,
            scopedOptions
          );
          assert(
            scoped.length === 1 &&
              scoped[0]?.name === COOKIE_NAME &&
              scoped[0]?.value === 'account',
            'Attribute-filtered array read failed'
          );
          const scopedObject = await CookieManager.get(
            scopedURL,
            scopedOptions
          );
          assert(
            Object.keys(scopedObject).length === 1 &&
              scopedObject[COOKIE_NAME]?.value === 'account',
            'Attribute-filtered object read failed'
          );
          assert(
            (await CookieManager.getCookieHeader(scopedURL, scopedOptions)) ===
              `${COOKIE_NAME}=account`,
            'Attribute-filtered header read failed'
          );
          assert(
            (
              await CookieManager.get(scopedURL, {
                filter: { name: COOKIE_NAME, path: '/' },
              })
            )[COOKIE_NAME]?.value === 'passed',
            'Attribute-filtered object read lost the root variant before collapsing'
          );
        } catch (error) {
          if (
            Platform.OS !== 'android' ||
            !isCookieManagerError(error) ||
            error.code !== 'not_supported'
          ) {
            throw error;
          }
          hasAttributes = false;
          console.log(
            'CookieManager native smoke: attribute read filter unsupported by provider'
          );
        }

        if (Platform.OS === 'android') {
          const quotedName = `${COOKIE_NAME}_quoted`;
          await CookieManager.setFromResponse(
            URL,
            `${quotedName}="a=b"; Path=/`
          );
          assert(
            (await CookieManager.getCookieHeader(URL, {
              filter: { name: quotedName },
            })) === `${quotedName}="a=b"`,
            'Filtered header changed the quoted cookie value'
          );
          await runAndroidProfileSmoke(hasAttributes);
        }

        console.log('COOKIE_MANAGER_NATIVE_SMOKE=PASS');
        if (active) {
          setStatus('COOKIE_MANAGER_NATIVE_SMOKE=PASS');
        }
      })
      .catch((error: unknown) => {
        console.error('COOKIE_MANAGER_NATIVE_SMOKE=FAIL', error);
        if (active) {
          setStatus(`COOKIE_MANAGER_NATIVE_SMOKE=FAIL: ${String(error)}`);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <View style={styles.container}>
      <Text>{status}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
