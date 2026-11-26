import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (d.name === '.git' || d.name === 'node_modules') return [];
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : [p];
  });
}
const files = walk(root).filter((f) => /\.(mjs|js|html|css|md|json|py)$|LICENSE$/.test(f));
const runtime = ['index.html', 'styles.css', ...fs.readdirSync(path.join(root, 'js')).map((f) => `js/${f}`)];

test('no en dash or em dash in any source, doc or test file', () => {
  const dashes = [0x2013, 0x2014].map((c) => String.fromCharCode(c));
  const hits = files.filter((f) => dashes.some((d) => fs.readFileSync(f, 'utf8').includes(d)));
  assert.deepEqual(hits.map((f) => path.relative(root, f)), []);
});

test('no invisible or control characters hide in source files', () => {
  const bad = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/;
  const hits = files.filter((f) => bad.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(hits.map((f) => path.relative(root, f)), []);
});

test('runtime files load nothing from outside the page', () => {
  for (const f of runtime) {
    const s = fs.readFileSync(path.join(root, f), 'utf8');
    assert.doesNotMatch(s, /(src|href)=["']https?:/i, `${f} external src/href in markup`);
    assert.doesNotMatch(s, /url\(\s*["']?https?:/i, `${f} external CSS url`);
    assert.doesNotMatch(s, /@import/i, `${f} CSS import`);
    assert.doesNotMatch(s, /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage/, `${f} network or storage call`);
  }
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'[^"]*connect-src 'none'/);
});

test('MIT license with the right copyright line', () => {
  const lic = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
  assert.match(lic, /^MIT License/);
  assert.match(lic, /Copyright \(c\) 2026 Aariv Patel/);
});

test('innerHTML is only ever fed escaped chart markup', () => {
  const app = fs.readFileSync(path.join(root, 'js/app.mjs'), 'utf8');
  const uses = [...app.matchAll(/\.innerHTML\s*=\s*([^;]+);/g)].map((m) => m[1]);
  assert.ok(uses.length > 0);
  for (const u of uses) assert.match(u, /^(cashflowChart|runwayChart)\(/, u);
});
