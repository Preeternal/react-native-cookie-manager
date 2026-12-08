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
  { kind = 'expo', result = 'PASS', ready = true, buildExit = 0 } = {}
) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cookie-manager-smoke-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const app = path.join(root, 'app with spaces');
  const logs = path.join(root, 'logs');
  await Promise.all([mkdir(bin), mkdir(app)]);
  const commands = {
    node: 'echo $$ > "$MOCK_ROOT/metro.pid"\nexec /bin/sleep 300',
    curl: 'if [ "$MOCK_READY" = 1 ]; then echo packager-status:running; else exit 1; fi',
    npx: 'pwd > "$MOCK_ROOT/cwd"\nprintf "%s\\n" "$*" > "$MOCK_ROOT/command"\ntouch "$MOCK_ROOT/launched"\nexit "$MOCK_BUILD_EXIT"',
    adb: 'if [ "$1" = logcat ] && [ "$2" = -d ] && [ -f "$MOCK_ROOT/launched" ]; then echo "COOKIE_MANAGER_NATIVE_SMOKE=$MOCK_RESULT"; fi',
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
  });
}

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
