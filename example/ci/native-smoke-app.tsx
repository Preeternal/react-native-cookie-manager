import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import CookieManager from '@preeternal/react-native-cookie-manager';

const URL = 'https://app.example.com';
const COOKIE_NAME = 'ci_native_smoke';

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
