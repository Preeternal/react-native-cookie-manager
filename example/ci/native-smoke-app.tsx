import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import CookieManager from '@preeternal/react-native-cookie-manager';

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

async function runAndroidProfileSmoke(): Promise<void> {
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

        if (Platform.OS === 'android') {
          await runAndroidProfileSmoke();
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
