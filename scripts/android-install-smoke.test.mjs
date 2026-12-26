import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const runner = fileURLToPath(
  new URL('./android-install-smoke.sh', import.meta.url)
);

async function runSmoke(
  t,
  {
    kind = 'expo',
    result = 'PASS',
    ready = true,
    buildExit = 0,
    disconnect = '',
  } = {}
) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cookie-manager-smoke-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const app = path.join(root, 'app with spaces');
  const logs = path.join(root, 'logs');
  await Promise.all([mkdir(bin), mkdir(app)]);
  const commands = {
    node: 'echo $$ > "$MOCK_ROOT/metro.pid"\nprintf "%s" "${EXPO_PACKAGER_PROXY_URL:-}" > "$MOCK_ROOT/metro-url"\nexec /bin/sleep 300',
    curl: 'if [ "$MOCK_READY" = 1 ]; then echo packager-status:running; else exit 1; fi',
    npx: 'pwd > "$MOCK_ROOT/cwd"\nprintf "%s\\n" "$*" > "$MOCK_ROOT/command"\nprintf "%s" "${EXPO_PACKAGER_PROXY_URL:-}" > "$MOCK_ROOT/launch-url"\ntouch "$MOCK_ROOT/launched"\nexit "$MOCK_BUILD_EXIT"',
    adb: `
      if [ "$1" = reverse ] && [ -f "$MOCK_ROOT/disconnected" ]; then
        echo "$*" >> "$MOCK_ROOT/reconnected"
        if [ "$MOCK_DISCONNECT" = offline ]; then exit 1; fi
      fi
      if [ "$1" = logcat ] && [ "$2" = -d ] && [ -f "$MOCK_ROOT/launched" ]; then
        if [ "$MOCK_DISCONNECT" = always ] ||
           { [ -n "$MOCK_DISCONNECT" ] && [ ! -f "$MOCK_ROOT/disconnected" ]; }; then
          touch "$MOCK_ROOT/disconnected"
          echo "COOKIE_MANAGER_NATIVE_SMOKE=PASS"
          exit 255
        fi
        echo "COOKIE_MANAGER_NATIVE_SMOKE=$MOCK_RESULT"
      fi`,
    sleep: 'exit 0',
  };
  await Promise.all(
    Object.entries(commands).map(([name, body]) =>
      writeFile(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
    )
  );

  // The emulator action invokes one sh -c per input line. Invoke the runner
  // through the same boundary to catch shell-state and quoting regressions.
  const child = spawn(
    'sh',
    [
      '-c',
      'bash "$SMOKE_RUNNER" "$SMOKE_TEST_KIND" "$SMOKE_TEST_APP" "$SMOKE_TEST_LOGS"',
    ],
    {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        SMOKE_RUNNER: runner,
        SMOKE_TEST_KIND: kind,
        SMOKE_TEST_APP: app,
        SMOKE_TEST_LOGS: logs,
        SMOKE_ATTEMPTS: '1',
        MOCK_ROOT: root,
        MOCK_READY: ready ? '1' : '0',
        MOCK_RESULT: result,
        MOCK_BUILD_EXIT: String(buildExit),
        MOCK_DISCONNECT: disconnect,
        // Reproduce a host environment that would advertise an unreachable LAN URL.
        EXPO_PACKAGER_PROXY_URL: 'http://10.1.1.191:8081',
      },
    }
  );
  let output = '';
  child.stdout.on('data', (data) => {
    output += data;
  });
  child.stderr.on('data', (data) => {
    output += data;
  });
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  const pid = Number(await readFile(path.join(root, 'metro.pid'), 'utf8'));
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  return { code, output, root, app, logs };
}

test('runner has valid Bash syntax', () => {
  assert.equal(spawnSync('bash', ['-n', runner]).status, 0);
});

for (const kind of ['expo', 'react-native']) {
  test(`${kind}: runs in the clean app, waits for native success, and stops Metro`, async (t) => {
    const run = await runSmoke(t, { kind });
    assert.equal(run.code, 0, run.output);
    assert.equal(
      (await readFile(path.join(run.root, 'cwd'), 'utf8')).trim(),
      run.app
    );
    const command = await readFile(path.join(run.root, 'command'), 'utf8');
    assert.match(
      command,
      kind === 'expo'
        ? /expo run:android.*--no-bundler/
        : /react-native run-android.*--no-packager/
    );
    assert.match(
      await readFile(path.join(run.logs, 'logcat.log'), 'utf8'),
      /SMOKE=PASS/
    );
    if (kind === 'expo') {
      assert.equal(
        await readFile(path.join(run.root, 'metro-url'), 'utf8'),
        'http://127.0.0.1:8081'
      );
      assert.equal(
        await readFile(path.join(run.root, 'launch-url'), 'utf8'),
        'http://127.0.0.1:8081'
      );
    }
  });
}

test('restores Metro forwarding and reads logcat again after an ADB disconnect', async (t) => {
  const run = await runSmoke(t, { disconnect: 'once' });
  assert.equal(run.code, 0, run.output);
  assert.equal(
    await readFile(path.join(run.root, 'reconnected'), 'utf8'),
    'reverse tcp:8081 tcp:8081\n'
  );
  assert.match(run.output, /Native cookie round trip passed/);
});

test('an incomplete logcat dump cannot hide a native failure', async (t) => {
  const run = await runSmoke(t, { disconnect: 'once', result: 'FAIL' });
  assert.equal(run.code, 1, run.output);
  assert.match(run.output, /Native cookie round trip failed/);
});

test('persistent ADB disconnects fail after two retries despite a partial PASS', async (t) => {
  const run = await runSmoke(t, { disconnect: 'always' });
  assert.equal(run.code, 255, run.output);
  assert.match(run.output, /adb logcat failed.*255/);
  assert.doesNotMatch(run.output, /SMOKE=PASS/);
  assert.equal(
    await readFile(path.join(run.root, 'reconnected'), 'utf8'),
    'reverse tcp:8081 tcp:8081\n'.repeat(2)
  );
});

test('reports a failed Metro tunnel when the device stays offline', async (t) => {
  const run = await runSmoke(t, { disconnect: 'offline' });
  assert.equal(run.code, 1, run.output);
  assert.match(run.output, /adb reverse failed.*attempt 3\/3/);
});

test('native failure takes priority over a success marker', async (t) => {
  const run = await runSmoke(t, {
    result: 'PASS\nCOOKIE_MANAGER_NATIVE_SMOKE=FAIL',
  });
  assert.notEqual(run.code, 0);
  assert.match(run.output, /Native cookie round trip failed/);
});

test('missing native result fails at the deadline', async (t) => {
  const run = await runSmoke(t, { result: 'pending' });
  assert.notEqual(run.code, 0);
  assert.match(run.output, /No native smoke result/);
});

test('Metro readiness failure prevents launching the app', async (t) => {
  const run = await runSmoke(t, { ready: false });
  assert.notEqual(run.code, 0);
  assert.match(run.output, /Metro did not become ready/);
  await assert.rejects(readFile(path.join(run.root, 'launched')), {
    code: 'ENOENT',
  });
});

test('a failed build cannot pass on a success marker', async (t) => {
  const run = await runSmoke(t, { buildExit: 1 });
  assert.notEqual(run.code, 0);
  assert.match(
    await readFile(path.join(run.logs, 'logcat.log'), 'utf8'),
    /SMOKE=PASS/
  );
});
