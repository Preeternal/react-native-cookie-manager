import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const action = await readFile(
  new URL('../.github/actions/setup-android-kvm/action.yml', import.meta.url),
  'utf8'
);
const script = action.split('      run: |\n')[1]?.replace(/^ {8}/gm, '');
assert.ok(script, 'Missing composite action shell script');

function runSetup({ deviceExists = true, settleExit = 0 } = {}) {
  // Exercise the action's actual shell with fake system commands. No host
  // device, sudo privileges, or Linux-specific tools are needed by these tests.
  const harness = `
    KVM_TEST_SETTLED=0
    KVM_TEST_ACCESS=0
    sudo() {
      case "$1" in
        tee) command cat ;;
        udevadm)
          if [ "$2" = settle ]; then
            if [ "$KVM_TEST_SETTLE_EXIT" != 0 ]; then return "$KVM_TEST_SETTLE_EXIT"; fi
            KVM_TEST_SETTLED=1
          fi
          ;;
        chmod)
          if [ "$KVM_TEST_DEVICE_EXISTS" != 1 ]; then
            echo '/dev/kvm: No such file or directory' >&2
            return 1
          fi
          if [ "$KVM_TEST_SETTLED" != 1 ]; then
            echo 'udev events are still pending' >&2
            return 1
          fi
          KVM_TEST_ACCESS=1
          ;;
        *) return 99 ;;
      esac
    }
    ls() { echo 'KVM device permissions'; }
    test() {
      if [ "$2" = /dev/kvm ]; then
        [ "$KVM_TEST_ACCESS" = 1 ]
      else
        builtin test "$@"
      fi
    }
  `;
  return spawnSync('bash', ['-c', harness + script], {
    encoding: 'utf8',
    env: {
      ...process.env,
      KVM_TEST_DEVICE_EXISTS: deviceExists ? '1' : '0',
      KVM_TEST_SETTLE_EXIT: String(settleExit),
    },
  });
}

test('waits for queued udev events and grants access before checking KVM', () => {
  const result = runSetup();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /udevadm settle --timeout=30/);
  assert.match(result.stderr, /chmod a\+rw \/dev\/kvm/);
  assert.match(result.stderr, /test -w \/dev\/kvm/);
});

test('reports the failing command when the KVM device is missing', () => {
  const result = runSetup({ deviceExists: false });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /chmod a\+rw \/dev\/kvm/);
  assert.match(result.stderr, /No such file or directory/);
});

test('does not continue when waiting for udev fails', () => {
  const result = runSetup({ settleExit: 1 });
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stderr, /chmod a\+rw \/dev\/kvm/);
});
