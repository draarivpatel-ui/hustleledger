import test from 'node:test';
import assert from 'node:assert/strict';
import { esc, layoutLegend, niceScale, tickMoney, cashflowChart, runwayChart, textWidth } from '../js/charts.mjs';
import { runCashflow } from '../js/cashflow-engine.mjs';
import { PRESETS } from '../js/presets.mjs';

test('esc escapes markup characters', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});

test('legend items never overlap and wrap inside the width', () => {
  const items = ['Planned buffer', 'With the pause', 'Action threshold', 'Pause'].map((label) => ({ label, cls: 'x' }));
  for (const width of [260, 340, 720]) {
    const { items: placed } = layoutLegend(items, width, 56, 4);
    for (const a of placed) assert.ok(a.x + a.w <= width || a.x === 56, `${a.label} fits at ${width}`);
    for (let i = 0; i < placed.length; i += 1) for (let j = i + 1; j < placed.length; j += 1) {
      const a = placed[i], b = placed[j];
      const sameRow = a.y === b.y;
      assert.ok(!sameRow || a.x + a.w <= b.x || b.x + b.w <= a.x, `${a.label} / ${b.label}`);
    }
  }
  assert.ok(textWidth('Mmm') > 20);
});

test('nice scale always includes zero and covers the data', () => {
  for (const [lo, hi] of [[0, 1750], [-320, 900], [0, 0], [5, 9], [-1000000, 12000000]]) {
    const s = niceScale(lo, hi);
    assert.ok(s.min <= Math.min(0, lo) && s.max >= Math.max(0, hi), `${lo}..${hi}`);
    assert.ok(s.ticks.includes(0), `${lo}..${hi} has 0`);
    assert.ok(s.ticks.length <= 7);
  }
});

test('tick labels are short and never use exponents', () => {
  assert.equal(tickMoney(850), '$850');
  assert.equal(tickMoney(1500), '$1.5k');
  assert.equal(tickMoney(-300), '-$300');
  assert.equal(tickMoney(12000000), '$12000k');
  assert.doesNotMatch(tickMoney(1e9), /e/);
});

test('charts are accessible SVG with title, description and only escaped text', () => {
  const p = PRESETS[0];
  const cf = runCashflow(p, { setAsidePct: 14, ...p.plan, drawMode: 'auto' });
  for (const lang of ['en', 'es']) {
    const a = cashflowChart({ lang, months: cf.months, width: 358 });
    const b = runwayChart({ lang, baseline: cf.months.map((m) => m.buffer), stressed: cf.stress.buffers, threshold: cf.stress.threshold, start: cf.stress.start, width: 358 });
    for (const svg of [a, b]) {
      assert.match(svg, /^<svg class="chart"[^>]*role="img"[^>]*aria-labelledby=/);
      assert.match(svg, /<title id="[^"]+">[^<]+<\/title><desc id="[^"]+">[^<]+<\/desc>/);
      assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
      assert.ok((svg.match(/<text /g) || []).length > 8);
    }
  }
});
