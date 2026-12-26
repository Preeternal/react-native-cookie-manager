import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  mkdirSync,
  readFileSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkDocs } from './check-docs.mjs';

const declarations = `
/** A selection. */
export type Selection = {
  /** Cookie name. */
  name?: string;
};
type Read = {
  /**
   * Read a cookie.
   * @param options Selection.
   * @returns Current value.
   */
  (options: Selection): string;
  /** @deprecated Pass a selection. */
  (name: string): string;
};
declare const manager: {read: Read};
export default manager;
`;
const pages = {
  methods:
    '### read\n\n[JSDoc](jsdoc.md#read)\n\n`read(options: Selection): string`',
  types:
    '### Selection\n\n[JSDoc](jsdoc.md#selection)\n\n```ts\ntype Selection = { name?: string };\n```',
  errors: '',
};

function check(t, source = declarations, docs = pages) {
  const dir = mkdtempSync(join(tmpdir(), 'docs-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const entry = join(dir, 'index.d.ts');
  writeFileSync(entry, source);
  return checkDocs(entry, docs);
}

test('publishes all overloads, deprecations and field comments', (t) => {
  const { issues, output } = check(t);
  assert.deepEqual(issues, []);
  assert.match(output, /Cookie name/);
  assert.match(output, /@deprecated Pass a selection/);
  assert.match(output, /read\(name: string\): string/);
  assert.match(output, /methods.md#read/);
  assert.notEqual(
    output,
    check(t, declarations.replace('Current value', 'Updated value')).output
  );
});

test('reports missing and obsolete symbols and wrong anchors', (t) => {
  const { issues } = check(t, declarations, {
    ...pages,
    methods: pages.methods.replace('### read', '### oldRead'),
    types: pages.types.replace('#selection', '#wrong'),
  });
  assert.ok(issues.includes('Missing section methods#read'));
  assert.ok(issues.includes('Unknown section methods#oldRead'));
  assert.ok(
    issues.includes('types#Selection missing link to jsdoc.md#selection')
  );
});

test('rejects a changed signature, field and optionality', (t) => {
  const { issues } = check(
    t,
    declarations
      .replace('name?: string', 'id: string')
      .replace('Selection): string', 'Selection): number')
  );
  assert.ok(issues.includes('Selection missing field id'));
  assert.ok(issues.includes('Selection stale type declaration'));
  assert.ok(issues.includes('read expected read(options: Selection): number'));
  assert.ok(
    check(t, declarations.replace('name?:', 'name:')).issues.includes(
      'Selection stale type declaration'
    )
  );
});

test('detects missing descriptions and stale parameter names', (t) => {
  const { issues } = check(
    t,
    declarations
      .replace('A selection.', '')
      .replace('Cookie name.', '')
      .replace('Read a cookie.', '')
      .replace('@param options', '@param old')
      .replace('@returns Current value.', '')
  );
  for (const message of [
    'Selection missing JSDoc description',
    'Selection.name missing JSDoc',
    'read overload 1 missing JSDoc description',
    'read overload 1 stale or missing @param',
    'read overload 1 missing @returns',
  ])
    assert.ok(issues.includes(message), message);
});

test('requires an explicit deprecation in the main reference', (t) => {
  const { issues } = check(
    t,
    declarations.replace('Read a cookie.', '@deprecated Use get.')
  );
  assert.ok(issues.includes('read deprecated status mismatch'));
});

test('CI rejects stale output without rewriting it, then accepts a sync', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'docs-cli-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dir = join(cwd, 'docs', 'api');
  mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(pages))
    writeFileSync(join(dir, name + '.md'), body);
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ types: 'index.d.ts' })
  );
  writeFileSync(join(cwd, 'index.d.ts'), declarations);
  const target = join(dir, 'jsdoc.md');
  writeFileSync(target, 'stale');
  const script = fileURLToPath(new URL('./check-docs.mjs', import.meta.url));
  const run = (...args) =>
    spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
  const stale = run();
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /jsdoc.md is stale/);
  assert.equal(readFileSync(target, 'utf8'), 'stale');
  assert.equal(run('--write').status, 0);
  assert.equal(run().status, 0);
});
