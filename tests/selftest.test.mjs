import test from 'node:test';
import assert from 'node:assert/strict';
import { runSelfTest } from '../js/selftest.mjs';

test('the in-page self-test passes every check in Node too', () => {
  const rows = runSelfTest();
  assert.ok(rows.length >= 20);
  assert.deepEqual(rows.filter((r) => !r.ok).map((r) => r.name), []);
});
