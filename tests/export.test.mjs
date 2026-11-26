import test from 'node:test';
import assert from 'node:assert/strict';
import { neutralizeCell, csvCell, toCsv, exportScenario, importScenario } from '../js/export.mjs';
import { defaultState } from '../js/state.mjs';
import { PRESET_IDS } from '../js/presets.mjs';

test('CSV neutralizes formula triggers, including after whitespace and invisible characters', () => {
  const dangerous = [
    '=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '\n=1', ' =cmd', '\u00A0=x', '\u200B=x', '\u200E+x',
    '\uFEFF@x', '\u2060-x', '\u0001=x', '\u3000=x', '\uFF1Dx', '\uFF0Bx', '\uFF0Dx', '\uFF20x', '\u2212x',
    '  \u200B \u202E=HYPERLINK("http://x")', '\u180E=x', '\uFE0F=x', '\u3164=x', '\u200B\tx', ' \rx', '\u200E\u200B\nx'
  ];
  for (const d of dangerous) assert.ok(neutralizeCell(d).startsWith("'"), JSON.stringify(d));
  for (const s of ['Bakery site', '100', 'A=B', 'x-1', "'already"]) assert.equal(neutralizeCell(s), s);
});

test('CSV cells: numbers typed by the exporter stay numeric, user text "-120" is neutralized', () => {
  assert.equal(csvCell(-120), '-120');
  assert.equal(csvCell(1e-7), '0');
  assert.equal(csvCell(0.0001), '0.0001');
  assert.equal(csvCell('-120'), `"'-120"`);
  assert.equal(csvCell('He said "hi", ok'), '"He said ""hi"", ok"');
  assert.equal(csvCell(NaN), '');
  assert.equal(csvCell(null), '');
  assert.doesNotMatch(csvCell(123456789.12), /e/);
});

test('toCsv writes a BOM, CRLF rows and quoted text', () => {
  const out = toCsv([['a', 1], ['=x', -2]]);
  assert.equal(out, '\uFEFF"a",1\r\n"\'=x",-2\r\n');
});

test('JSON scenario round-trips for every preset', () => {
  for (const id of PRESET_IDS) {
    const s = defaultState(id, 'es');
    const r = importScenario(exportScenario(s));
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.deepEqual(r.state, { ...s, isSyntheticSample: false });
  }
});

test('JSON import rejects prototype pollution at any depth', () => {
  const base = JSON.parse(exportScenario(defaultState()));
  const payloads = [
    '{"__proto__":{"polluted":1}}',
    JSON.stringify(base).replace('"scenario":{', '"scenario":{"__proto__":{"polluted":1},'),
    JSON.stringify(base).replace('"projects":[{', '"projects":[{"constructor":{"prototype":{"polluted":1}},'),
    JSON.stringify(base).replace('"app"', '"prototype":1,"app"')
  ];
  for (const p of payloads) {
    const r = importScenario(p);
    assert.equal(r.ok, false);
    assert.equal(r.errors[0].code, 'forbiddenKey', p.slice(0, 60));
  }
  assert.equal(({}).polluted, undefined);
});

test('JSON import validates schema, types and ranges', () => {
  const good = () => JSON.parse(exportScenario(defaultState('tutoring')));
  const check = (mutate, code) => {
    const d = good();
    mutate(d);
    const r = importScenario(JSON.stringify(d));
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.code === code), `${code}: ${JSON.stringify(r.errors)}`);
  };
  check((d) => { d.scenario.stateRatePct = '1e-7'; }, 'format');
  check((d) => { d.scenario.stateRatePct = 14; }, 'range');
  check((d) => { d.scenario.w2Wages = '50abc'; }, 'format');
  check((d) => { d.scenario.w2Wages = '0x10'; }, 'format');
  check((d) => { d.scenario.w2Wages = ''; }, 'empty');
  check((d) => { d.scenario.w2Wages = 1.234; }, 'decimals');
  check((d) => { d.scenario.qbi = 'true'; }, 'type');
  check((d) => { d.scenario.lang = 'fr'; }, 'format');
  check((d) => { d.scenario.extra = 1; }, 'unknownKey');
  check((d) => { delete d.scenario.adminPct; }, 'missing');
  check((d) => { d.scenario.streams[0] = [1, 2]; }, 'shape');
  check((d) => { d.scenario.streams[0][0] = -5; }, 'range');
  check((d) => { d.scenario.projects.push({ name: 'x', fee: 1, estHours: 1, actualHours: 1, admin: true }); }, 'shape');
  check((d) => { d.scenario.projects = Array(13).fill(d.scenario.projects[0]); }, 'shape');
  check((d) => { d.schema = 2; }, 'wrongVersion');
  check((d) => { d.scenario.projects[0].name = '\u200B\u0000 '; }, 'empty');
  assert.equal(importScenario('not json').errors[0].code, 'notJson');
  assert.equal(importScenario('[]').errors[0].code, 'shape');
  assert.equal(importScenario(' '.repeat(300000)).errors[0].code, 'tooLarge');
  assert.equal(importScenario('[[[[[[[[[1]]]]]]]]]').errors[0].code, 'tooDeep');
});


test('JSON import marks even sample-shaped data as user-entered and keeps stable sample keys', () => {
  const s = defaultState('webdesign', 'es');
  const r = importScenario(exportScenario(s));
  assert.equal(r.ok, true);
  assert.equal(r.state.isSyntheticSample, false);
  assert.deepEqual(r.state.projects.map((p) => p.sampleKey), s.projects.map((p) => p.sampleKey));
  assert.deepEqual(r.state.projects.map((p) => p.name), s.projects.map((p) => p.name));
});


test('JSON files written before priorAgiOver150k and sampleKey still import compatibly', () => {
  const data = JSON.parse(exportScenario(defaultState('webdesign', 'es')));
  delete data.scenario.priorAgiOver150k;
  for (const project of data.scenario.projects) delete project.sampleKey;
  const r = importScenario(JSON.stringify(data));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.state.priorAgiOver150k, false);
  assert.deepEqual(r.state.projects.map((p) => p.sampleKey), defaultState('webdesign', 'es').projects.map((p) => p.sampleKey));
  assert.equal(r.state.isSyntheticSample, false);
});
