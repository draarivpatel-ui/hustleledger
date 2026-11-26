// TAP count verifier: runs every other test file in a child process, reads the TAP summary and
// checks README.md states the exact total (that suite plus this verifier).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const self = path.basename(fileURLToPath(import.meta.url));

test('README states the exact unit test count from a real TAP run', { skip: process.env.HUSTLELEDGER_COUNTING === '1' }, () => {
  const others = fs.readdirSync(path.join(root, 'tests')).filter((f) => f.endsWith('.test.mjs') && f !== self).map((f) => path.join('tests', f));
  // A child of the test runner inherits NODE_TEST_CONTEXT and would report to the parent instead of
  // printing TAP, so drop it.
  const childEnv = { ...process.env, HUSTLELEDGER_COUNTING: '1' };
  delete childEnv.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=tap', ...others], {
    cwd: root, encoding: 'utf8', env: childEnv, maxBuffer: 32 * 1024 * 1024
  });
  const tests = Number((run.stdout.match(/^# tests (\d+)$/m) || [])[1]);
  const fail = Number((run.stdout.match(/^# fail (\d+)$/m) || [])[1]);
  assert.ok(tests > 0, 'TAP summary found');
  assert.equal(fail, 0, 'the counted suite passes');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const stated = Number((readme.match(/\|\s*Unit tests\s*\|\s*(\d+)\s*\|/) || [])[1]);
  assert.equal(stated, tests + 1, `README says ${stated}, TAP counted ${tests} plus this verifier`);
  const files = Number((readme.match(/\|\s*Unit test files\s*\|\s*(\d+)\s*\|/) || [])[1]);
  assert.equal(files, others.length + 1);
});
