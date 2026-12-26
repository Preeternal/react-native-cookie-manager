import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkContract } from './consumer-contract.mjs';

test('allows additions and reports broken consumer calls, types and JS exports', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'consumer-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const previous = join(dir, 'before.ts');
  const types = join(dir, 'after.d.ts');
  const js = join(dir, 'runtime.js');
  writeFileSync(
    previous,
    `
    export type Store = 'a' | 'b';
    export type Options = { profile?: string };
    export declare const helper: () => void;
    declare const api: { get: (url: string) => string; clear: () => void; read: () => boolean };
    export default api;
  `
  );
  writeFileSync(
    types,
    `
    export type Store = 'a' | 'b';
    export type Options = { profile?: string; mode?: string };
    export declare const helper: () => void;
    declare const api: { get: (url: string, mode?: string) => string; clear: () => void; read: () => boolean; extra: () => void };
    export default api;
  `
  );
  writeFileSync(
    js,
    'export const helper = () => {}; export default { get(){}, clear(){}, read(){}, extra(){} };'
  );
  assert.deepEqual(checkContract(previous, types, js), []);
  writeFileSync(
    types,
    `
    export type Store = 'a';
    export declare const helper: () => void;
    declare const api: { get: (url: string, mode: string) => string; read: () => number };
    export default api;
  `
  );
  writeFileSync(js, 'export default {};');
  const issues = checkContract(previous, types, js).join('\n');
  assert.match(issues, /Missing JS export helper/);
  assert.match(issues, /Missing JS method get/);
  assert.match(issues, /Removed export Options/);
  assert.match(issues, /Incompatible type Store/);
  assert.match(issues, /Incompatible value default get, clear, read/);
});
