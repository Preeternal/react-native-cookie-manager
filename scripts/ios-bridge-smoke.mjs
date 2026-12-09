import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundleID = 'preeternal.reactnativecookiemanager.bridge-smoke';
const cookieValue = randomUUID();
function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    timeout: 600_000,
    ...options,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${command} failed: ${result.error ?? result.stderr ?? result.status}`
    );
  }
  return result.stdout?.trim();
}

const devices = JSON.parse(
  run('xcrun', ['simctl', 'list', 'devices', 'available', '--json'])
);
const device = Object.values(devices.devices)
  .flat()
  .find((item) => item.isAvailable && item.name.startsWith('iPhone'));
if (!device) throw new Error('No iPhone simulator available');
// boot returns an error for an already booted device; bootstatus is authoritative.
spawnSync('xcrun', ['simctl', 'boot', device.udid], { stdio: 'ignore' });
run('xcrun', ['simctl', 'bootstatus', device.udid, '-b']);

const derived = path.join(tmpdir(), 'cookie-manager-bridge-smoke');
run(
  'xcodebuild',
  [
    '-workspace',
    'example/ios/CookieManagerExample.xcworkspace',
    '-scheme',
    'CookieManagerExample',
    '-configuration',
    'Debug',
    '-destination',
    `platform=iOS Simulator,id=${device.udid}`,
    '-derivedDataPath',
    derived,
    '-quiet',
    'CODE_SIGNING_ALLOWED=NO',
    'CODE_SIGNING_REQUIRED=NO',
    'COMPILER_INDEX_STORE_ENABLE=NO',
    `PRODUCT_BUNDLE_IDENTIFIER=${bundleID}`,
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) COOKIE_MANAGER_BRIDGE_TESTS',
    'GCC_PREPROCESSOR_DEFINITIONS=$(inherited) COOKIE_MANAGER_BRIDGE_TESTS=1',
    'FORCE_BUNDLING=1',
    'ENTRY_FILE=index.cookie-smoke.js',
    'build',
  ],
  { stdio: 'inherit' }
);
run('xcrun', [
  'simctl',
  'install',
  device.udid,
  path.join(
    derived,
    'Build/Products/Debug-iphonesimulator/CookieManagerExample.app'
  ),
]);

const server = createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ cookie: request.headers.cookie ?? '' }));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
try {
  for (const [mode, fault] of [
    ['prepare', ''],
    ['verify', ''],
    ['batch-validation', ''],
    ['timeout-set', 'setCookie'],
    ['timeout-read', 'getAllCookies'],
    ['timeout-delete', 'deleteCookie'],
  ]) {
    spawnSync('xcrun', ['simctl', 'terminate', device.udid, bundleID], {
      stdio: 'ignore',
    });
    const container = run('xcrun', [
      'simctl',
      'get_app_container',
      device.udid,
      bundleID,
      'data',
    ]);
    const reportPath = path.join(
      container,
      'Documents/cookie-smoke-report.json'
    );
    await unlink(reportPath).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    run('xcrun', ['simctl', 'launch', device.udid, bundleID], {
      env: {
        ...process.env,
        SIMCTL_CHILD_CM_SMOKE_MODE: mode,
        SIMCTL_CHILD_CM_SMOKE_FAULT: fault,
        SIMCTL_CHILD_CM_SMOKE_URL: url,
        SIMCTL_CHILD_CM_SMOKE_VALUE: cookieValue,
      },
    });
    let report;
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      try {
        report = JSON.parse(await readFile(reportPath, 'utf8'));
        break;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      await delay(200);
    }
    if (!report?.passed)
      throw new Error(
        `${mode}: ${report?.message ?? 'No JS report within 60 seconds'}`
      );
    console.log(`PASS ${mode}`);
  }
} finally {
  spawnSync('xcrun', ['simctl', 'terminate', device.udid, bundleID], {
    stdio: 'ignore',
  });
  server.close();
}
