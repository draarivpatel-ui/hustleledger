import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDecimal, plainDecimal, serializeHash, parseHash, defaultState, FIELDS, cleanName } from '../js/state.mjs';
import { PRESET_IDS } from '../js/presets.mjs';

const spec = { min: 0, max: 1000000, dp: 4 };

test('strict decimal parser rejects every malformed form with the right code', () => {
  const cases = {
    '': 'empty', '   ': 'empty', NaN: 'format', Infinity: 'format', '-Infinity': 'format',
    '1e7': 'format', '1E7': 'format', '1e-7': 'format', '0x10': 'format', '50abc': 'format',
    '.5': 'format', '5.': 'format', '+5': 'format', '1,000': 'format', '1 000': 'format', '--5': 'format',
    '0b101': 'format', '5%': 'format', '\u0665': 'format', '1.23456': 'decimals', '-1': 'range', '1000000.01': 'range'
  };
  for (const [raw, code] of Object.entries(cases)) {
    const r = parseDecimal(raw, spec);
    assert.equal(r.ok, false, `"${raw}" must be rejected`);
    assert.equal(r.code, code, `"${raw}" code`);
  }
  assert.equal(parseDecimal(undefined, spec).code, 'format');
  assert.equal(parseDecimal(12, spec).code, 'format', 'only strings are parsed');
});

test('strict decimal parser accepts plain decimals and trims spaces', () => {
  assert.deepEqual(parseDecimal(' 42 ', spec), { ok: true, value: 42 });
  assert.deepEqual(parseDecimal('0.0001', spec), { ok: true, value: 0.0001 });
  assert.deepEqual(parseDecimal('007.50', spec), { ok: true, value: 7.5 });
  assert.deepEqual(parseDecimal('1000000', spec), { ok: true, value: 1000000 });
  assert.equal(Object.is(parseDecimal('-0', { min: -1, max: 1, dp: 0 }).value, 0), true, 'never -0');
});

test('plainDecimal never emits scientific notation', () => {
  assert.equal(String(1e-7), '1e-7', 'baseline: String() would');
  assert.equal(plainDecimal(1e-7, 7), '0.0000001');
  assert.equal(plainDecimal(0.0001, 4), '0.0001');
  assert.equal(plainDecimal(1e21 / 1e7, 2), '100000000000000');
  assert.equal(plainDecimal(-0, 2), '0');
  assert.equal(plainDecimal(0.1 + 0.2, 2), '0.3');
  assert.equal(plainDecimal(1000000, 2), '1000000');
  assert.throws(() => plainDecimal(NaN));
  assert.throws(() => plainDecimal(Infinity));
  for (let i = 0; i < 2000; i += 1) {
    const n = ((i * 7919) % 100000000) / 10000; // 0 to 9999.9999 with 4 decimals
    assert.doesNotMatch(plainDecimal(n, 4), /e/i);
    assert.equal(parseDecimal(plainDecimal(n, 4), { min: 0, max: 1e6, dp: 4 }).value, n);
  }
});

test('hash round-trips the full real state for every preset, including tiny decimals', () => {
  for (const id of PRESET_IDS) {
    const s = defaultState(id, 'es');
    s.stateCode = 'OTHER';
    s.stateRatePct = 0.0001;
    s.setAsidePct = 0.01;
    s.streams[0][3] = 0.01;
    s.projects.push({ name: 'Logo & menu, "rush" | 100% ~ fun', fee: 0.5, estHours: 0.25, actualHours: 0 });
    const h = serializeHash(s);
    assert.doesNotMatch(h, /\de[-+]?\d/i, 'no exponent anywhere');
    const back = parseHash(h);
    assert.deepEqual(back.notices, []);
    assert.deepEqual(back.state, s, `${id} round trip`);
    assert.equal(serializeHash(back.state), h, 'stable');
  }
});

test('hash parser falls back with notices instead of throwing', () => {
  const good = serializeHash(defaultState('lawn'));
  const evil = good
    .replace(/&sr=[^&]*/, '&sr=1e-7')
    .replace(/&w2=[^&]*/, '&w2=0x10')
    .replace(/&tg=[^&]*/, '&tg=%E0%A4%A')
    .replace(/&bh=[^&]*/, '&bh=999')
    .replace(/&i0=[^&]*/, '&i0=1~2~3')
    + '&__proto__=1&constructor=2&zz=9';
  const r = parseHash(evil);
  const keys = r.notices.map((n) => `${n.key}:${n.code}`).sort();
  assert.deepEqual(keys, ['bh:range', 'i0:format', 'sr:format', 'tg:badEscape', 'w2:format']);
  const d = defaultState('lawn');
  assert.equal(r.state.stateRatePct, d.stateRatePct);
  assert.deepEqual(r.state.streams[0], d.streams[0]);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.getPrototypeOf(r.state), Object.prototype);
  assert.equal(parseHash('#' + 'a'.repeat(20000)).notices[0].code, 'tooLong');
  assert.equal(parseHash('').empty, true);
  assert.equal(parseHash('#p=nope').notices[0].key, 'p');
});

test('project names from a link are cleaned of control and invisible characters', () => {
  assert.equal(cleanName('  A\u0000B\u200Bc\u202Ed\tz  '), 'A B c d z');
  assert.equal(cleanName('x'.repeat(100)).length, 60);
  const s = defaultState();
  s.projects = [{ name: 'ok', fee: 1, estHours: 1, actualHours: 1 }];
  const h = serializeHash(s).replace(/pj=.*$/, 'pj=%00%00,1,1,1|good,1,1,1|bad%ZZ,1,1,1|x,1e3,1,1');
  const r = parseHash(h);
  assert.deepEqual(r.state.projects.map((p) => p.name), ['good']);
  assert.equal(r.notices.filter((n) => n.key === 'pj').length, 3);
});

test('sample project names come in the page language', () => {
  assert.equal(defaultState('webdesign', 'en').projects[0].name, 'Bakery landing page');
  assert.equal(defaultState('webdesign', 'es').projects[0].name, 'P\u00E1gina de una panader\u00EDa');
  for (const id of PRESET_IDS) {
    const en = defaultState(id, 'en').projects.map((p) => p.name);
    const es = defaultState(id, 'es').projects.map((p) => p.name);
    assert.ok(en.every((n, i) => n && es[i] && n !== es[i]), id);
  }
});

test('every scalar field has a unique hash key', () => {
  const keys = FIELDS.map((f) => f.h);
  assert.equal(new Set(keys).size, keys.length);
});
