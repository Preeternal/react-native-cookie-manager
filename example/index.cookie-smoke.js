import { useEffect } from 'react';
import { AppRegistry, NativeModules } from 'react-native';
import { runBridgeSmoke } from './src/bridgeSmokeTests';
import { name as appName } from './app.json';

function SmokeApp() {
  useEffect(() => {
    const host = NativeModules.CookieManagerSmoke;
    runBridgeSmoke(host).then(
      () => host.report({ passed: true }),
      (error) => host.report({ passed: false, message: String(error) })
    );
  }, []);
  return null;
}

AppRegistry.registerComponent(appName, () => SmokeApp);
