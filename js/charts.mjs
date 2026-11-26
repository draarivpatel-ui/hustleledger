// Inline SVG charts as markup strings. Every piece of text is escaped. Layout is computed from
// a conservative text-width estimate so labels never collide (the browser audit checks getBBox).

import { t } from './i18n.mjs';

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const FONT = 11;
const CHAR_W = 0.64; // em per character, conservative for system sans at 11px
export const textWidth = (s, size = FONT) => String(s).length * size * CHAR_W;

/** Short money for axis ticks: $850, $1.2k, -$300. */
export function tickMoney(v) {
  const sign = v < 0 ? '-' : '';
  const a = Math.abs(v);
  if (a >= 1000) {
    const k = (a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, '');
    return `${sign}$${k}k`;
  }
  return `${sign}$${Math.round(a)}`;
}

/** 'Nice' axis: about 4 steps covering [lo, hi], always including 0. */
export function niceScale(lo, hi, steps = 4) {
  lo = Math.min(0, lo);
  hi = Math.max(0, hi);
  if (hi - lo < 1) hi = lo + 1;
  const raw = (hi - lo) / steps;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { min, max, ticks };
}

/** Lay legend items left to right, wrapping rows. Returns positioned items and total height. */
export function layoutLegend(items, width, x0 = 0, y0 = 0) {
  const rowH = 18;
  const out = [];
  let x = x0;
  let y = y0;
  for (const it of items) {
    const w = 14 + 6 + textWidth(it.label);
    if (x > x0 && x + w > width) {
      x = x0;
      y += rowH;
    }
    out.push({ ...it, x, y, w });
    x += w + 16;
  }
  return { items: out, height: y - y0 + rowH };
}

function legendSvg(layout) {
  return layout.items.map((it) => {
    const sw = it.kind === 'line'
      ? `<line class="${it.cls}" x1="${it.x}" y1="${it.y + 6}" x2="${it.x + 14}" y2="${it.y + 6}"/>`
      : `<rect class="${it.cls}" x="${it.x}" y="${it.y}" width="14" height="12" rx="2"/>`;
    return `<g class="lg">${sw}<text class="lg-t" x="${it.x + 20}" y="${it.y + 10}">${esc(it.label)}</text></g>`;
  }).join('');
}

function frame(width, height, title, desc, body, id) {
  return `<svg class="chart" id="${id}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="${id}-t ${id}-d" xmlns="http://www.w3.org/2000/svg">` +
    `<title id="${id}-t">${esc(title)}</title><desc id="${id}-d">${esc(desc)}</desc>${body}</svg>`;
}

function axes(lang, scale, x0, x1, yOf, width, monthStep) {
  let s = '';
  for (const v of scale.ticks) {
    const y = yOf(v);
    s += `<line class="${v === 0 ? 'axis0' : 'grid'}" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/>`;
    s += `<text class="tick" x="${x0 - 6}" y="${y + 4}" text-anchor="end">${esc(tickMoney(v))}</text>`;
  }
  return s;
}

function monthLabels(lang, x0, step, y, monthStep) {
  let s = '';
  for (let m = 0; m < 12; m += monthStep) {
    s += `<text class="tick" x="${x0 + step * m + step / 2}" y="${y}" text-anchor="middle">${esc(t(lang, `month.${m}`))}</text>`;
  }
  return s;
}

/** Monthly income and expense bars with the end-of-month buffer line. */
export function cashflowChart({ lang, months, width = 720, id = 'cf-chart' }) {
  width = Math.max(300, Math.round(width));
  const legend = layoutLegend([
    { label: t(lang, 'chart.income'), cls: 'sw-income' },
    { label: t(lang, 'chart.expense'), cls: 'sw-expense' },
    { label: t(lang, 'chart.buffer'), cls: 'ln-buffer', kind: 'line' }
  ], width - 8, 56, 4);
  const top = legend.height + 14;
  const plotH = 190;
  const height = top + plotH + 30;
  const x0 = 56;
  const x1 = width - 10;
  const step = (x1 - x0) / 12;
  const values = months.flatMap((m) => [m.income, m.expense, m.buffer]);
  const scale = niceScale(Math.min(...values), Math.max(...values));
  const yOf = (v) => Math.round((top + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH) * 10) / 10;
  const monthStep = textWidth('Mmm') + 6 > step ? 2 : 1;
  let body = legendSvg(legend) + axes(lang, scale, x0, x1, yOf, width, monthStep);
  const bw = Math.max(2, step * 0.32);
  months.forEach((m, i) => {
    const cx = x0 + step * i + step / 2;
    for (const [v, cls, dx] of [[m.income, 'bar-income', -bw - 1], [m.expense, 'bar-expense', 1]]) {
      const y = yOf(Math.max(0, v));
      const h = Math.max(0, yOf(0) - y);
      body += `<rect class="${cls}" x="${(cx + dx).toFixed(1)}" y="${y}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}"/>`;
    }
  });
  const pts = months.map((m, i) => `${(x0 + step * i + step / 2).toFixed(1)},${yOf(m.buffer)}`).join(' ');
  body += `<polyline class="ln-buffer" fill="none" points="${pts}"/>`;
  months.forEach((m, i) => { body += `<circle class="dot-buffer" cx="${(x0 + step * i + step / 2).toFixed(1)}" cy="${yOf(m.buffer)}" r="2.6"/>`; });
  body += monthLabels(lang, x0, step, top + plotH + 18, monthStep);
  return frame(width, height, t(lang, 'cf.chart'), t(lang, 'chart.cfDesc'), body, id);
}

/** Planned buffer versus the 60-day pause, with the action threshold and the pause band. */
export function runwayChart({ lang, baseline, stressed, threshold, start, width = 720, id = 'rw-chart' }) {
  width = Math.max(300, Math.round(width));
  const legend = layoutLegend([
    { label: t(lang, 'chart.baseline'), cls: 'ln-base', kind: 'line' },
    { label: t(lang, 'chart.stressed'), cls: 'ln-stress', kind: 'line' },
    { label: t(lang, 'chart.threshold'), cls: 'ln-threshold', kind: 'line' },
    { label: t(lang, 'chart.pause'), cls: 'sw-pause' }
  ], width - 8, 56, 4);
  const top = legend.height + 14;
  const plotH = 170;
  const height = top + plotH + 30;
  const x0 = 56;
  const x1 = width - 10;
  const step = (x1 - x0) / 12;
  const scale = niceScale(Math.min(...baseline, ...stressed, threshold), Math.max(...baseline, ...stressed, threshold));
  const yOf = (v) => Math.round((top + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH) * 10) / 10;
  const monthStep = textWidth('Mmm') + 6 > step ? 2 : 1;
  let body = legendSvg(legend);
  body += `<rect class="sw-pause" x="${(x0 + step * start).toFixed(1)}" y="${top}" width="${(step * 2).toFixed(1)}" height="${plotH}"/>`;
  body += axes(lang, scale, x0, x1, yOf, width, monthStep);
  body += `<line class="ln-threshold" x1="${x0}" x2="${x1}" y1="${yOf(threshold)}" y2="${yOf(threshold)}"/>`;
  const line = (arr, cls) => `<polyline class="${cls}" fill="none" points="${arr.map((v, i) => `${(x0 + step * i + step / 2).toFixed(1)},${yOf(v)}`).join(' ')}"/>`;
  body += line(baseline, 'ln-base') + line(stressed, 'ln-stress');
  body += monthLabels(lang, x0, step, top + plotH + 18, monthStep);
  return frame(width, height, t(lang, 'st.chart'), t(lang, 'chart.rwDesc'), body, id);
}
