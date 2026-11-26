import test from 'node:test';
import assert from 'node:assert/strict';
import { DICT, SAME_ALLOWED, t, isoDate, money, pct } from '../js/i18n.mjs';
import { PRESETS } from '../js/presets.mjs';
import { FIELDS } from '../js/state.mjs';

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('English and Spanish have exactly the same keys and no empty strings', () => {
  assert.deepEqual(Object.keys(DICT.es).sort(), Object.keys(DICT.en).sort());
  for (const lang of ['en', 'es']) for (const [k, v] of Object.entries(DICT[lang])) assert.ok(typeof v === 'string' && v.trim(), `${lang}.${k}`);
});

test('placeholders match between languages', () => {
  for (const k of Object.keys(DICT.en)) assert.equal(placeholders(DICT.es[k]), placeholders(DICT.en[k]), k);
});

test('every Spanish string is translated except an explicit allowlist', () => {
  const same = Object.keys(DICT.en).filter((k) => DICT.en[k] === DICT.es[k]);
  assert.deepEqual(same.filter((k) => !SAME_ALLOWED.has(k)), []);
});

test('every preset, income line, expense line, error code and tab has both languages', () => {
  for (const p of PRESETS) {
    for (const k of [`preset.${p.id}.name`, `preset.${p.id}.desc`, ...p.streams.map((s) => `stream.${s.id}`), ...p.expenses.map((e) => `expense.${e.id}`)]) {
      assert.ok(k in DICT.en && k in DICT.es, k);
    }
  }
  for (const code of ['empty', 'format', 'decimals', 'range', 'type', 'missing', 'shape', 'unknownKey', 'forbiddenKey', 'notJson', 'tooLarge', 'tooDeep', 'wrongVersion', 'badEscape', 'tooLong']) {
    assert.ok(`err.${code}` in DICT.en, code);
  }
  assert.ok(FIELDS.length > 20);
});

test('the disclaimer states the tax year and the not-advice limit in both languages', () => {
  assert.equal(t('en', 'disclaimer'), 'Educational planning estimator for 2026 federal rules, not licensed tax or legal advice.');
  assert.match(t('es', 'disclaimer'), /2026/);
  assert.match(t('es', 'disclaimer'), /no es asesoría fiscal ni legal/);
});

test('dates and money format without the clock or time zone', () => {
  assert.equal(isoDate('en', '2027-01-15'), 'Jan 15, 2027');
  assert.equal(isoDate('es', '2026-04-15'), '15 abr 2026');
  assert.equal(money('en', 1234.5, 2), '$1,234.50');
  assert.equal(money('es', 1234.5, 2), '$1,234.50');
  assert.equal(pct('en', 0.125, 1), '12.5%');
  assert.equal(t('en', 'err.range', { min: 0, max: 5 }), 'Enter a value from 0 to 5.');
  assert.equal(t('es', 'missing.key'), 'missing.key', 'unknown keys fall back to the key');
});

test('no UI string uses an en dash or em dash', () => {
  const bad = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
  for (const lang of ['en', 'es']) for (const [k, v] of Object.entries(DICT[lang])) assert.doesNotMatch(v, bad, `${lang}.${k}`);
});
