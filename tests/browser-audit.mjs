// Headless Chrome audit for HustleLedger. Drives the real page over CDP with real pointer and
// keyboard input and fails on any console error, page exception, failed or external request,
// horizontal overflow, small touch target, low contrast, overlapping or clipped SVG text,
// untranslated Spanish text, broken reload round trip, or a print sheet longer than one page.
//
//   node tests/browser-audit.mjs        (CHROME_PATH and CDP_TIMEOUT_MS optional)
//
// Chrome runs with a brand-new empty profile made by mkdtempSync inside the real OS temp dir.
// It is closed with Browser.close and the whole temp dir is deleted in finally. No browser
// profile, cookie store or Local State is ever read or copied.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { createServer } from '../tools/serve.mjs';
import { serializeHash, defaultState } from '../js/state.mjs';
import { compute } from '../js/model.mjs';
import { DICT, money, pct, num, t } from '../js/i18n.mjs';
import { PRESET_IDS } from '../js/presets.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TIMEOUT = Number(process.env.CDP_TIMEOUT_MS || 45000);
const tmpRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'hustleledger-audit-'));
const profileDir = path.join(tmpRoot, 'chrome-profile');
const downloadDir = path.join(tmpRoot, 'downloads');
const fixtureDir = path.join(tmpRoot, 'fixtures');
// Optional: SHOTS_DIR=/some/dir saves screenshots there for a human look. Off by default.
const shotsDir = process.env.SHOTS_DIR ? path.resolve(process.env.SHOTS_DIR) : null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let failures = 0;
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

class CDP {
  constructor(url) { this.url = url; this.id = 0; this.pending = new Map(); this.handlers = new Map(); }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = resolve;
      this.ws.onerror = () => reject(new Error('CDP socket failed'));
      this.ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id !== undefined) {
          const p = this.pending.get(msg.id);
          if (!p) return;
          this.pending.delete(msg.id);
          clearTimeout(p.timer);
          if (msg.error) p.reject(new Error(`${p.method}: ${JSON.stringify(msg.error)}`));
          else p.resolve(msg.result);
        } else for (const h of this.handlers.get(msg.method) || []) h(msg.params);
      };
    });
  }
  on(method, fn) { if (!this.handlers.has(method)) this.handlers.set(method, []); this.handlers.get(method).push(fn); }
  once(method) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), TIMEOUT);
      const fn = (params) => {
        clearTimeout(timer);
        const list = this.handlers.get(method);
        list.splice(list.indexOf(fn), 1);
        resolve(params);
      };
      this.on(method, fn);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`timeout ${method}`)); }, TIMEOUT);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description || ''}`.slice(0, 600));
    return r.result.value;
  }
}

// ---------- in-page probes (strings evaluated in the page) ----------
const OVERFLOW = `(() => {
  const w = document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll('body *')].filter((e) => {
    if (e.closest('svg') || e.closest('#print-sheet') || e.closest('dialog:not([open])')) return false;
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(a).overflowX)) return false;
    }
    const r = e.getBoundingClientRect();
    if (e.classList.contains('skip')) return false;
    return r.width > 0 && (r.right > w + 1 || r.left < -1);
  }).slice(0, 5).map((e) => e.tagName + '#' + e.id + '.' + e.className);
  return { scroll: document.documentElement.scrollWidth, width: w, wide };
})()`;

const SMALL_TARGETS = `(() => {
  const els = [...document.querySelectorAll('button, a[href], select, input, summary, [role="tab"]')];
  const out = [];
  for (const e of els) {
    if (e.closest('[hidden]') || e.closest('#print-sheet') || e.classList.contains('skip') || e.closest('dialog:not([open])')) continue;
    const target = (e.type === 'radio' || e.type === 'checkbox') ? e.closest('label') : e;
    const r = target.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.width < 44 || r.height < 43.5) out.push((e.id || e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  return out;
})()`;

const CONTRAST = `(() => {
  const parse = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i -= 1) base = blend(layers[i], base);
    return base;
  };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bad = [];
  let checked = 0;
  const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[hidden]') && !el.closest('#print-sheet'); };
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg') || !visible(el)) continue;
    const direct = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const isField = el.matches('input[type="text"], select');
    if (!direct && !isField) continue;
    const cs = getComputedStyle(el);
    const fg = parse(cs.color);
    const r = ratio(blend(fg, bgOf(el)), bgOf(el));
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    checked += 1;
    if (r < (large ? 3 : 4.5)) bad.push((el.id || el.className || el.tagName) + ' ' + r.toFixed(2));
  }
  for (const tx of document.querySelectorAll('svg.chart text')) {
    if (!visible(tx)) continue;
    const fill = parse(getComputedStyle(tx).fill);
    if (!fill) continue;
    checked += 1;
    const r = ratio(fill, bgOf(tx.closest('svg')));
    if (r < 4.5) bad.push('svg text ' + r.toFixed(2));
  }
  return { checked, bad: bad.slice(0, 8) };
})()`;

const svgProbe = (selector) => `(() => {
  const out = [];
  for (const svg of document.querySelectorAll(${JSON.stringify(selector)})) {
    if (!svg.getClientRects().length) continue;
    const vb = svg.viewBox.baseVal;
    const boxes = [...svg.querySelectorAll('text')].map((tx) => { const b = tx.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height, s: tx.textContent }; });
    const zero = boxes.filter((b) => !(b.w > 0 && b.h > 0)).length;
    const clipped = boxes.filter((b) => b.x < -0.5 || b.y < -0.5 || b.x + b.w > vb.width + 0.5 || b.y + b.h > vb.height + 0.5).map((b) => b.s);
    const overlaps = [];
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i], b = boxes[j];
      if (a.x + 0.5 < b.x + b.w && b.x + 0.5 < a.x + a.w && a.y + 0.5 < b.y + b.h && b.y + 0.5 < a.y + a.h) overlaps.push(a.s + '/' + b.s);
    }
    out.push({ id: svg.id, n: boxes.length, zero, clipped, overlaps: overlaps.slice(0, 4) });
  }
  return out;
})()`;

const ES_LEAKS = (enOnly) => `(() => {
  const en = new Set(${JSON.stringify(enOnly)});
  const leaks = [];
  const scope = [document.getElementById('screen'), document.getElementById('disclaimer'), document.getElementById('selftest-dialog')];
  for (const rootEl of scope) {
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (!p || p.closest('[lang="en"]') || p.closest('script')) continue;
      const s = n.textContent.trim();
      if (s && en.has(s)) leaks.push(s);
    }
    for (const el of rootEl.querySelectorAll('[aria-label], [title], [placeholder]')) {
      for (const a of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(a); if (v && [...en].some((e) => v.trim() === e || (e.length > 12 && v.includes(e)))) leaks.push(a + ':' + v); }
    }
  }
  return leaks.slice(0, 8);
})()`;

async function main() {
  let server = null;
  let chrome = null;
  let chromeDone = Promise.resolve(null);
  let chromeStartupError = null;
  let chromeClosed = false;
  let cdp;
  let interrupted = false;
  const onSignal = (sig) => {
    if (interrupted) return;
    interrupted = true;
    (async () => {
      try {
        if (cdp) await Promise.race([cdp.send('Browser.close'), sleep(1500)]);
        else if (chrome && !chromeClosed) chrome.kill('SIGTERM');
      } catch {
        if (chrome && !chromeClosed) chrome.kill('SIGTERM');
      }
      if (chrome) await Promise.race([chromeDone, sleep(3000)]);
      if (chrome && !chromeClosed) chrome.kill('SIGKILL');
      try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* exiting anyway */ }
      process.exit(128 + (sig === 'SIGINT' ? 2 : 15));
    })();
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  const errors = { console: [], exceptions: [], failed: [], external: [], badStatus: [] };
  try {
    for (const d of [profileDir, downloadDir, fixtureDir]) fs.mkdirSync(d, { recursive: true });
    server = createServer(root);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const port = await freePort();
    chrome = spawn(chromePath, [
      '--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check',
      `--user-data-dir=${profileDir}`, `--remote-debugging-port=${port}`,
      '--disable-component-update', '--disable-sync', '--disable-background-networking',
      '--disable-default-apps', '--disable-extensions', '--metrics-recording-only', '--hide-scrollbars',
      '--force-color-profile=srgb', 'about:blank'
    ], { stdio: ['ignore', 'ignore', 'ignore'] });
    chromeDone = new Promise((resolve) => {
      chrome.once('error', (error) => { chromeStartupError = error; resolve({ error }); });
      chrome.once('close', (code, signal) => { chromeClosed = true; resolve({ code, signal }); });
    });
    let wsUrl = null;
    for (let i = 0; i < 150 && !wsUrl; i += 1) {
      if (chromeStartupError) throw new Error(`Chrome failed to start: ${chromeStartupError.message}`);
      if (chromeClosed) throw new Error('Chrome closed before exposing a page target');
      try {
        const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
        wsUrl = list.find((x) => x.type === 'page')?.webSocketDebuggerUrl;
      } catch { /* still starting */ }
      if (!wsUrl) await sleep(200);
    }
    if (!wsUrl) throw new Error('Chrome did not expose a page target');
    cdp = new CDP(wsUrl);
    await cdp.connect();
    await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable', 'Log.enable', 'DOM.enable'].map((m) => cdp.send(m)));
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });

    cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error' || p.type === 'assert') errors.console.push(p.args.map((a) => a.value ?? a.description).join(' ')); });
    cdp.on('Runtime.exceptionThrown', (p) => errors.exceptions.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text));
    cdp.on('Log.entryAdded', (p) => { if (p.entry.level === 'error') errors.console.push(`${p.entry.source}: ${p.entry.text} ${p.entry.url || ''}`); });
    cdp.on('Network.requestWillBeSent', (p) => {
      const u = p.request.url;
      if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) errors.external.push(u);
    });
    cdp.on('Network.loadingFailed', (p) => { if (!p.canceled) errors.failed.push(`${p.errorText} ${p.requestId}`); });
    cdp.on('Network.responseReceived', (p) => { if (p.response.status >= 400) errors.badStatus.push(`${p.response.status} ${p.response.url}`); });

    let navN = 0;
    const waitReady = async () => {
      for (let i = 0; i < 100; i += 1) {
        if (await cdp.eval(`document.documentElement.classList.contains('is-ready')`)) return;
        await sleep(100);
      }
      throw new Error('app never became ready');
    };
    const load = async (hash = '', search = '') => {
      const loaded = cdp.once('Page.loadEventFired');
      navN += 1;
      const q = search ? `${search}&run=${navN}` : `?run=${navN}`;
      await cdp.send('Page.navigate', { url: `${origin}/${q}${hash}` });
      await loaded;
      await waitReady();
    };
    const reload = async () => {
      const loaded = cdp.once('Page.loadEventFired');
      await cdp.send('Page.reload', {});
      await loaded;
      await waitReady();
    };
    const viewport = async (width, height, mobile = false) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    };
    const frame = () => cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 4, height: 4, scale: 1 } });
    const click = async (selector, label = selector) => {
      const box = await cdp.eval(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const hit = document.elementFromPoint(x, y);
        return { x, y, hit: Boolean(hit && (hit === el || el.contains(hit) || (hit.closest('label') && hit.closest('label') === el.closest('label')))) };
      })()`);
      if (!box) throw new Error(`click target missing: ${label}`);
      if (!box.hit) throw new Error(`click target covered: ${label}`);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await sleep(120);
    };
    const key = async (keyName, code = keyName) => {
      const codes = { ArrowRight: 39, ArrowLeft: 37, Tab: 9, Enter: 13, Home: 36, End: 35, Backspace: 8 };
      const base = { key: keyName, code, windowsVirtualKeyCode: codes[keyName] || 0 };
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      await sleep(80);
    };
    const type = async (selector, value) => {
      await click(selector);
      await cdp.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.select(); return true; })()`);
      if (value === '') await key('Backspace');
      else await cdp.send('Input.insertText', { text: value });
      await sleep(150);
    };
    const shot = async (name, full = false) => {
      const metrics = full ? await cdp.send('Page.getLayoutMetrics') : null;
      const clip = full ? { x: 0, y: 0, width: metrics.cssContentSize.width, height: Math.min(metrics.cssContentSize.height, 6000), scale: 1 } : undefined;
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full, ...(clip ? { clip } : {}) });
      fs.mkdirSync(shotsDir, { recursive: true });
      fs.writeFileSync(path.join(shotsDir, `${name}.png`), Buffer.from(data, 'base64'));
    };
    const text = (sel) => cdp.eval(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);
    const attr = (sel, a) => cdp.eval(`document.querySelector(${JSON.stringify(sel)})?.getAttribute(${JSON.stringify(a)}) ?? null`);
    const taxRow = (label) => cdp.eval(`(() => { const row = [...document.querySelectorAll('#tax-table tr')].find((r) => r.querySelector('th')?.textContent === ${JSON.stringify(label)}); return row ? row.textContent : ''; })()`);
    const factsMap = (selector) => cdp.eval(`Object.fromEntries([...document.querySelectorAll(${JSON.stringify(selector)} + ' dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent || '']))`);
    const tab = async (id) => { await click(`#tab-${id}`, `tab ${id}`); await sleep(100); };
    const svgCheck = async (label, selector, minCharts) => {
      const list = await cdp.eval(svgProbe(selector));
      const ok = list.length >= minCharts && list.every((s) => s.n > 0 && s.zero === 0 && s.clipped.length === 0 && s.overlaps.length === 0);
      check(`${label}: SVG text rendered, unclipped, no overlap`, ok, list.map((s) => `${s.id} n=${s.n} zero=${s.zero} clip=${s.clipped.slice(0, 2).join('|')} ov=${s.overlaps.join('|')}`).join('; ') || 'no charts');
    };

    const { PRESETS } = await import('../js/presets.mjs');
    const enOnly = [...Object.keys(DICT.en).filter((k) => DICT.en[k] !== DICT.es[k] && !/\{/.test(DICT.en[k]) && DICT.en[k].length > 1).map((k) => DICT.en[k]),
      ...PRESETS.flatMap((p) => p.projects.map((x) => x.name.en))];
    const hashFor = (presetId, lang, mutate) => { const s = defaultState(presetId, lang); if (mutate) mutate(s); return serializeHash(s); };
    const zeroRows = (s) => { s.streams = s.streams.map((r) => r.map(() => 0)); s.expenses = s.expenses.map((r) => r.map(() => 0)); };

    // ---------- 1. three viewports x EN/ES x every tab ----------
    const views = [['desktop', 1440, 900, false], ['tablet', 820, 1180, false], ['phone', 390, 844, true]];
    for (const [vname, w, hgt, mobile] of views) {
      await viewport(w, hgt, mobile);
      for (const lang of ['en', 'es']) {
        await load(hashFor('webdesign', lang));
        check(`${vname} ${lang}: html lang is ${lang}`, (await cdp.eval('document.documentElement.lang')) === lang);
        for (const id of ['taxes', 'cashflow', 'stress', 'pricing', 'projects', 'data']) {
          await tab(id);
          const o = await cdp.eval(OVERFLOW);
          check(`${vname} ${lang} ${id}: no horizontal overflow`, o.scroll <= o.width && o.wide.length === 0, `${o.scroll}/${o.width} ${o.wide.join(', ')}`);
          const small = await cdp.eval(SMALL_TARGETS);
          check(`${vname} ${lang} ${id}: every touch target is at least 44px`, small.length === 0, small.slice(0, 6).join('; '));
          if (lang === 'en') {
            const c = await cdp.eval(CONTRAST);
            check(`${vname} ${id}: text contrast at least 4.5:1 (${c.checked} elements)`, c.checked > 20 && c.bad.length === 0, c.bad.join('; '));
          } else {
            const leaks = await cdp.eval(ES_LEAKS(enOnly));
            check(`${vname} es ${id}: no English UI string left in Spanish mode`, leaks.length === 0, leaks.join(' | '));
          }
          if (shotsDir) await shot(`${vname}-${lang}-${id}`, vname !== 'desktop');
          if (id === 'cashflow' || id === 'stress') await svgCheck(`${vname} ${lang} ${id}`, 'svg.chart', 1);
        }
        const dashes = await cdp.eval(`/[\\u2013\\u2014]/.test(document.body.innerText + document.getElementById('print-sheet').textContent)`);
        check(`${vname} ${lang}: no en or em dashes in rendered text`, !dashes);
      }
    }

    // ---------- 2. all four presets x EN/ES: KPIs match the Node model ----------
    await viewport(1440, 900);
    for (const lang of ['en', 'es']) {
      await load(hashFor('webdesign', lang));
      for (const id of PRESET_IDS) {
        await click(`input[data-preset="${id}"]`, `preset ${id}`);
        const expected = compute(defaultState(id, lang));
        const got = await cdp.eval(`['perPayout','businessTax','draw','runway','minRate'].map((k) => document.getElementById('kpi-' + k + '-v').textContent)`);
        const runway = expected.cf.stress.cashOut ? t(lang, 'st.cashOut') : expected.cf.stress.runwayMonths === Infinity ? t(lang, 'st.covered') : t(lang, 'st.months', { n: num(lang, expected.cf.stress.runwayMonths, 1) });
        const want = [pct(lang, expected.tax.perPayoutRecommendedPct / 100, 1), money(lang, expected.tax.businessTax), money(lang, expected.cf.draw), runway, money(lang, expected.pricing.minHourly, 2)];
        check(`${lang} preset ${id}: KPIs match the engine`, JSON.stringify(got) === JSON.stringify(want), `${got.join(' | ')} vs ${want.join(' | ')}`);
        check(`${lang} preset ${id}: radio checked and focus kept`, await cdp.eval(`document.querySelector('input[data-preset="${id}"]').checked && document.activeElement === document.querySelector('input[data-preset="${id}"]')`));
        check(`${lang} preset ${id}: URL hash carries the preset`, (await cdp.eval('location.hash')).includes(`&p=${id}&`));
      }
    }

    // ---------- 2b. switching language translates untouched sample project names by stable key ----------
    await load(hashFor('webdesign', 'en'));
    await tab('projects');
    await click('[data-remove="0"]', 'remove first sample project');
    await click('[data-lang="es"]', 'ES button');
    let projectValues = await cdp.eval(`[...document.querySelectorAll('[id$="-name"]')].filter((e) => e.id.startsWith('p-')).map((e) => e.value)`);
    check('deleting the first sample project still leaves every remaining sample name translated in Spanish', projectValues[0] === defaultState('webdesign', 'es').projects[1].name && !projectValues.includes('Church event site'), projectValues.join(' | '));
    await type('#p-1-name', 'Mi propio cliente');
    await click('[data-lang="en"]', 'EN button');
    projectValues = await cdp.eval(`[...document.querySelectorAll('[id$="-name"]')].filter((e) => e.id.startsWith('p-')).map((e) => e.value)`);
    check('EN button keeps a renamed project as typed while stable sample keys translate the rest', projectValues[1] === 'Mi propio cliente' && projectValues[0] === defaultState('webdesign', 'en').projects[1].name, projectValues.join(' | '));

    // ---------- 3. strict input errors, EN then ES ----------
    for (const lang of ['en', 'es']) {
      await load(hashFor('tutoring', lang));
      const before = await text('#kpi-businessTax-v');
      for (const [raw, code] of [['1e7', 'format'], ['50abc', 'format'], ['0x10', 'format'], ['', 'empty'], ['2000000', 'range'], ['12.345', 'decimals'], ['Infinity', 'format']]) {
        await type('#f-w2Wages', raw);
        const err = await text('#f-w2Wages-err');
        const want = t(lang, `err.${code}`, { dp: 2, min: num(lang, 0, 4), max: num(lang, 1000000, 4) });
        check(`${lang} W-2 "${raw}" is rejected with the ${code} message`, (await attr('#f-w2Wages', 'aria-invalid')) === 'true' && err.startsWith(want), err);
        check(`${lang} W-2 "${raw}" leaves results on the last valid value`, (await text('#kpi-businessTax-v')) === before);
      }
      await type('#f-w2Wages', '15000');
      check(`${lang} a valid W-2 value clears the error and updates results`, (await attr('#f-w2Wages', 'aria-invalid')) === null && (await cdp.eval(`document.getElementById('f-w2Wages-err').hidden`)) && (await text('#kpi-businessTax-v')) !== before);
      await tab('cashflow');
      await type('#c-streams-0-0', '12abc');
      check(`${lang} a bad grid cell shows the shared inline error`, (await attr('#c-streams-0-0', 'aria-invalid')) === 'true' && !(await cdp.eval(`document.getElementById('sched-err').hidden`)) && (await text('#sched-err')).includes(t(lang, 'err.format')));
      await type('#c-streams-0-0', '950');
      check(`${lang} fixing the cell clears the shared error`, await cdp.eval(`document.getElementById('sched-err').hidden && !document.querySelector('[aria-invalid="true"]')`));
    }

    // ---------- 4. URL reload round trip with tiny decimals ----------
    await load(hashFor('lawn', 'es'));
    await cdp.eval(`(() => { const s = document.getElementById('f-stateCode'); s.value = 'OTHER'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await type('#f-stateRatePct', '0.0001');
    await tab('cashflow');
    await click('input[name="r-setAsideMode"][value="manual"]', 'manual set-aside');
    await type('#f-setAsidePct', '0.01');
    await type('#c-expenses-1-2', '0.01');
    await tab('projects');
    await type('#p-0-name', '=HYPERLINK("http://x.example","pwn")');
    await type('#p-0-actualHours', '0.25');
    const hashBefore = await cdp.eval('location.hash');
    check('hash uses plain decimals for 0.0001 and 0.01, never an exponent', /&sr=0\.0001&/.test(hashBefore) && /&ap=0\.01&/.test(hashBefore) && !/\de-?\d/i.test(hashBefore), hashBefore.slice(0, 140));
    await reload();
    check('reload restores the state code, 0.0001 rate and Spanish', (await cdp.eval(`document.getElementById('f-stateCode').value`)) === 'OTHER' && (await cdp.eval(`document.getElementById('f-stateRatePct').value`)) === '0.0001' && (await cdp.eval('document.documentElement.lang')) === 'es');
    check('reload restores the manual 0.01% set-aside and the 0.01 cell', (await cdp.eval(`document.getElementById('f-setAsidePct').value`)) === '0.01' && (await cdp.eval(`document.getElementById('c-expenses-1-2').value`)) === '0.01' && (await cdp.eval(`document.querySelector('input[name="r-setAsideMode"][value="manual"]').checked`)));
    check('reload restores project text and 0.25 hours', (await cdp.eval(`document.getElementById('p-0-name').value`)) === '=HYPERLINK("http://x.example","pwn")' && (await cdp.eval(`document.getElementById('p-0-actualHours').value`)) === '0.25');
    check('hash is identical after the reload', (await cdp.eval('location.hash')) === hashBefore);

    // ---------- 4b. Unicode-safe project names and conditional print data label ----------
    await load(hashFor('webdesign', 'en'));
    check('unmodified sample print footer uses the synthetic-data label', (await text('.ps-foot')) === t('en', 'print.footer.sample'));
    await tab('projects');
    const rocketName = `${'x'.repeat(59)}\u{1F680}`;
    await type('#p-0-name', rocketName);
    const unicodeHash = await cdp.eval('location.hash');
    check('59 ASCII characters plus an emoji save to the URL hash without a URI error', (await cdp.eval(`document.getElementById('p-0-name').value`)) === rocketName && unicodeHash.includes('pj='), unicodeHash.slice(0, 120));
    await reload();
    check('the emoji project name reloads intact and the hash is stable', (await cdp.eval(`document.getElementById('p-0-name').value`)) === rocketName && (await cdp.eval('location.hash')) === unicodeHash);
    check('edited scenario print footer uses the user-entered label', (await text('.ps-foot')) === t('en', 'print.footer.user'));
    await load(hashBefore);

    // ---------- 5. CSV and JSON downloads ----------
    await tab('data');
    const waitFile = async (ext, beforeSet) => {
      for (let i = 0; i < 60; i += 1) {
        const f = fs.readdirSync(downloadDir).find((x) => !beforeSet.has(x) && x.endsWith(ext));
        if (f) { await sleep(200); return path.join(downloadDir, f); }
        await sleep(100);
      }
      return null;
    };
    let seenCsv = 0;
    const downloadCsv = async (label) => {
      await tab('data');
      // Chrome overwrites a same-named download in CDP mode. Retire earlier audit CSVs inside
      // the throwaway download folder so every click has to produce a fresh file.
      for (const x of fs.readdirSync(downloadDir).filter((f) => f.endsWith('.csv'))) {
        fs.renameSync(path.join(downloadDir, x), path.join(downloadDir, `seen-${seenCsv++}.csv.seen`));
      }
      const prior = new Set(fs.readdirSync(downloadDir));
      await click('#dl-csv', label);
      return waitFile('.csv', prior);
    };
    const csvPath = await downloadCsv('CSV download');
    check('CSV downloads', Boolean(csvPath));
    if (csvPath) {
      const csv = fs.readFileSync(csvPath, 'utf8');
      check('CSV starts with a BOM and uses CRLF rows', csv.startsWith('\uFEFF') && csv.includes('\r\n'));
      check('CSV neutralizes the formula project name', csv.includes(`"'=HYPERLINK(""http://x.example"",""pwn"")"`) && !/(^|,)"=HYPERLINK/m.test(csv));
      check('CSV writes numbers plain, never exponents', !/(^|,)-?\d+(\.\d+)?e[-+]?\d/m.test(csv) && /,0\.01(,|\r)/.test(csv));
      check('CSV is in Spanish when the page is', csv.includes(t('es', 'disclaimer')));
    }
    const beforeJson = new Set(fs.readdirSync(downloadDir));
    await click('#dl-json', 'JSON download');
    const jsonPath = await waitFile('.json', beforeJson);
    check('scenario JSON downloads and parses', Boolean(jsonPath) && JSON.parse(fs.readFileSync(jsonPath, 'utf8')).scenario.stateRatePct === 0.0001);

    // ---------- 6. JSON import: hostile then valid ----------
    const { root: docRoot } = await cdp.send('DOM.getDocument', { depth: 1 });
    const setFile = async (file) => {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: docRoot.nodeId, selector: '#import-file' });
      await cdp.send('DOM.setFileInputFiles', { nodeId, files: [file] });
      await sleep(400);
    };
    const evil = path.join(fixtureDir, 'evil.json');
    fs.writeFileSync(evil, JSON.stringify(JSON.parse(fs.readFileSync(jsonPath, 'utf8'))).replace('"scenario":{', '"scenario":{"__proto__":{"polluted":1},'));
    await setFile(evil);
    check('hostile JSON import is refused with a Spanish reason', (await text('#data-status')).startsWith('Importación rechazada') && (await text('#data-status')).includes(t('es', 'err.forbiddenKey')));
    check('no prototype pollution reached the page', await cdp.eval('({}).polluted === undefined'));
    const good = path.join(fixtureDir, 'good.json');
    const goodState = defaultState('creator', 'en');
    goodState.startingBuffer = 777;
    const { exportScenario } = await import('../js/export.mjs');
    fs.writeFileSync(good, exportScenario(goodState));
    await setFile(good);
    check('valid JSON import switches preset, language and values', (await text('#data-status')) === t('en', 'data.imported') && (await cdp.eval('document.documentElement.lang')) === 'en' && (await cdp.eval(`document.querySelector('input[data-preset="creator"]').checked`)) && (await cdp.eval('location.hash')).includes('&sb=777&'));

    // ---------- 6b. tax safe harbor, reserve labels, QBI and Additional Medicare in the page ----------
    const safeState = defaultState('webdesign', 'en');
    zeroRows(safeState);
    safeState.streams[0][0] = 50000;
    safeState.filingStatus = 'single';
    safeState.qbi = false;
    safeState.priorYearTax = 5000;
    safeState.priorAgiOver150k = true;
    await load(serializeHash(safeState));
    const qRequired = await text('#q-required');
    check('110 percent safe harbor is shown as a simplified estimate, never a penalty guarantee', qRequired.includes('110%') && qRequired.includes('not a Form 2210 or Schedule AI determination') && !qRequired.includes('avoids the underpayment penalty'), qRequired);
    const safeTax = compute(safeState).tax;
    const expectedBalance = t('en', 'tax.q.balance', { federal: money('en', safeTax.federalTotal, 2), withholding: money('en', safeTax.withholding, 2), due: money('en', safeTax.balanceDue, 2) });
    check('1040-ES balance row is federal minus federal withholding only', (await text('#q-balance')) === expectedBalance, await text('#q-balance'));
    const qHead = await cdp.eval(`document.getElementById('q-table').querySelector('thead').textContent`);
    check('quarterly columns separate simplified federal installments from fed plus state reserves', qHead.includes(t('en', 'tax.q.col.safe')) && qHead.includes(t('en', 'tax.q.col.reserve')) && qHead.includes(t('en', 'tax.q.col.vault')), qHead);

    const medState = defaultState('webdesign', 'en');
    zeroRows(medState);
    medState.filingStatus = 'single';
    medState.qbi = false;
    medState.w2Wages = 250000;
    await load(serializeHash(medState));
    const medTable = await text('#tax-table');
    check('250000 W-2 wages with no SE income shows 450 Additional Medicare Tax', medTable.includes(t('en', 'tax.line.addl')) && medTable.includes(money('en', 450, 2)), medTable.replace(/\s+/g, ' ').slice(0, 220));
    const taxPanelText = await text('#panel-taxes');
    check('W-2 note discloses the Box 1, Box 3 and Box 5 simplification', taxPanelText.includes('Box 1') && taxPanelText.includes('Box 3') && taxPanelText.includes('Box 5'));

    const seCutoffState = defaultState('webdesign', 'en');
    zeroRows(seCutoffState);
    seCutoffState.filingStatus = 'single';
    seCutoffState.qbi = false;
    seCutoffState.w2Wages = 200000;
    seCutoffState.streams[0][0] = 400;
    await load(serializeHash(seCutoffState));
    const cutoffZeroRow = await taxRow(t('en', 'tax.line.addl'));
    check('200000 W-2 wages plus 400 profit shows zero Additional Medicare below the SE cutoff', cutoffZeroRow.includes(money('en', 0, 2)) && !cutoffZeroRow.includes(money('en', 3.32, 2)), cutoffZeroRow);
    seCutoffState.streams[0][0] = 500;
    await load(serializeHash(seCutoffState));
    const cutoffAddlRow = await taxRow(t('en', 'tax.line.addl'));
    check('200000 W-2 wages plus 500 profit shows 4.16 Additional Medicare', cutoffAddlRow.includes(money('en', 4.16, 2)), cutoffAddlRow);

    await load(serializeHash(medState));
    const medCsvPath = await downloadCsv('CSV download for 250000 W-2 tax separation');
    const medCsv = medCsvPath ? fs.readFileSync(medCsvPath, 'utf8') : '';
    check('250000 W-2 CSV separates zero Schedule SE tax from 450 Additional Medicare', medCsv.includes(`"${t('en', 'tax.line.se')}",0\r\n`) && medCsv.includes(`"${t('en', 'tax.line.addl')}",450\r\n`) && !medCsv.includes(`"${t('en', 'tax.line.se')}",450\r\n`), medCsvPath || 'no CSV download');

    const qbiState = defaultState('webdesign', 'en');
    zeroRows(qbiState);
    qbiState.streams[0][0] = 400000;
    qbiState.filingStatus = 'single';
    qbiState.qbi = true;
    await load(serializeHash(qbiState));
    const qbiRow = await cdp.eval(`(() => { const row = [...document.querySelectorAll('#tax-table tr')].find((r) => r.querySelector('th')?.textContent === ${JSON.stringify(t('en', 'tax.line.qbi'))}); return row ? row.textContent : ''; })()`);
    check('400000 solo profit shows QBI fully phased out at zero in the page', qbiRow.includes(money('en', 0, 2)) && !qbiRow.includes(money('en', 25697, 2)), qbiRow);

    // ---------- 6c. cash-out and pricing edge cases in the page ----------
    const cfState = defaultState('webdesign', 'en');
    zeroRows(cfState);
    cfState.streams[0][0] = 200;
    cfState.streams[0][2] = 4000;
    cfState.streams[1][1] = 3000;
    cfState.expenses[0][0] = 1000;
    cfState.startingBuffer = 100;
    cfState.setAsideMode = 'manual';
    cfState.setAsidePct = 0;
    cfState.drawMode = 'fixed';
    cfState.fixedDraw = 0;
    cfState.stressStart = 0;
    cfState.stressMode = 'top';
    cfState.bufferMonths = 0;
    cfState.reinvestPct = 0;
    await load(serializeHash(cfState));
    await tab('stress');
    check('negative cumulative cash in the pause is a Shortfall / Cash-Out, never Watch', (await text('#kpi-runway-v')) === t('en', 'st.cashOut') && (await text('#st-runway')) === t('en', 'st.cashOut') && (await text('#st-status')) === t('en', 'st.status.act'), `${await text('#kpi-runway-v')} / ${await text('#st-status')}`);
    check('cash-out month and action explain that later receipts cannot pay earlier bills', (await text('#st-facts')).includes(t('en', 'monthLong.0')) && (await text('#st-actions')).includes('later receipts'));
    const cashCsvPath = await downloadCsv('CSV download for cash-out parity');
    const cashCsv = cashCsvPath ? fs.readFileSync(cashCsvPath, 'utf8') : '';
    const cashRunwayRow = `"${t('en', 'st.runway')}","${t('en', 'st.cashOut')}"\r\n`;
    const cashStatusRow = `"${t('en', 'print.status')}","${t('en', 'st.status.act')}"\r\n`;
    const coveredRunwayRow = `"${t('en', 'st.runway')}","${t('en', 'st.covered')}"\r\n`;
    check('cash-out CSV runway and status match the screen, never Covered', cashCsv.includes(cashRunwayRow) && cashCsv.includes(cashStatusRow) && !cashCsv.includes(coveredRunwayRow), cashCsvPath || 'no CSV download');

    const lossState = defaultState('webdesign', 'en');
    lossState.setAsideMode = 'manual';
    lossState.setAsidePct = 60;
    lossState.currentRate = 0;
    lossState.overheadMonthly = 100;
    await load(serializeHash(lossState));
    await tab('pricing');
    check('zero revenue minus overhead is a full loss, never a negative tax refund', (await text('#pr-facts')).includes(money('en', -100, 2)), (await text('#pr-facts')).replace(/\s+/g, ' '));

    const reserveState = defaultState('webdesign', 'en');
    reserveState.setAsideMode = 'manual';
    reserveState.setAsidePct = 100;
    await load(serializeHash(reserveState));
    await tab('pricing');
    check('100 percent set-aside is infeasible in the pricing UI instead of clamped', (await text('#pr-min')) === t('en', 'pj.na') && (await text('#pr-warn')).includes(t('en', 'pr.invalidReserve')), `${await text('#pr-min')} / ${await text('#pr-warn')}`);
    const reserveFacts = await factsMap('#pr-facts');
    check('100 percent reserve rate makes the 600 monthly revenue target n/a in the UI, never 0.00', reserveFacts[t('en', 'pr.revenue')] === t('en', 'pj.na') && reserveFacts[t('en', 'pr.revenue')] !== money('en', 0, 2), JSON.stringify(reserveFacts));
    const reservePrintFacts = await factsMap('#print-sheet');
    const pricingPrintKeys = ['pr.minHourly', 'pr.minProject', 'pr.revenue'];
    check('100 percent reserve rate pricing rows are n/a in the print sheet', pricingPrintKeys.every((k) => reservePrintFacts[t('en', k)] === t('en', 'pj.na')), JSON.stringify(pricingPrintKeys.map((k) => reservePrintFacts[t('en', k)])));
    const reserveCsvPath = await downloadCsv('CSV download for 100 percent reserve pricing');
    const reserveCsv = reserveCsvPath ? fs.readFileSync(reserveCsvPath, 'utf8') : '';
    check('100 percent reserve rate pricing rows are n/a in CSV, never zero', pricingPrintKeys.every((k) => reserveCsv.includes(`"${t('en', k)}","${t('en', 'pj.na')}"\r\n`)) && !pricingPrintKeys.some((k) => reserveCsv.includes(`"${t('en', k)}",0\r\n`)), reserveCsvPath || 'no CSV download');

    // ---------- 7. invalid link values fall back with a notice ----------
    await load(hashFor('webdesign', 'en').replace(/&sr=[^&]*/, '&sr=1e-7').replace(/&tg=[^&]*/, '&tg=%E0%A4%A') + '&__proto__=x');
    check('a hostile link shows a reset notice and keeps working', !(await cdp.eval(`document.getElementById('link-notice').hidden`)) && (await text('#link-notice')).includes('sr') && (await text('#link-notice')).includes('tg'));

    // ---------- 8. keyboard: tabs, focus ring ----------
    await cdp.eval(`document.getElementById('tab-taxes').focus()`);
    await key('ArrowRight');
    check('ArrowRight on the tab list opens Cash flow and moves focus', (await cdp.eval('document.activeElement.id')) === 'tab-cashflow' && !(await cdp.eval(`document.getElementById('panel-cashflow').hidden`)));
    await key('End');
    check('End jumps to the last tab', (await cdp.eval('document.activeElement.id')) === 'tab-data');
    await key('Home');
    const ring = await cdp.eval(`(() => { const cs = getComputedStyle(document.activeElement); return cs.outlineStyle + ' ' + cs.outlineWidth; })()`);
    check('keyboard focus shows a visible 3px ring', /solid 3px/.test(ring), ring);
    await reload();
    await key('Tab');
    check('first Tab reaches the skip link', (await cdp.eval('document.activeElement.id')) === 'skip-link');
    const beforeSkipHash = await cdp.eval('location.hash');
    await key('Enter');
    check('activating the skip link moves focus to main without changing the saved hash', (await cdp.eval('document.activeElement.id')) === 'main' && (await cdp.eval('location.hash')) === beforeSkipHash);

    // ---------- 8b. focused inputs clear the fixed disclaimer at 320x568 in Spanish ----------
    await viewport(320, 568, true);
    await load(hashFor('tutoring', 'es'));
    await tab('taxes');
    await cdp.eval(`document.getElementById('f-w2Withholding').focus(); true`);
    await sleep(180);
    const disclaim = await cdp.eval(`(() => {
      const input = document.getElementById('f-w2Withholding');
      const r = input.getBoundingClientRect();
      const d = document.getElementById('disclaimer').getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { active: document.activeElement === input, bottom: r.bottom, top: d.top, hit: hit === input, h: d.height };
    })()`);
    check('320x568 Spanish: a focused input is visible above the fixed disclaimer', disclaim.active && disclaim.hit && disclaim.bottom <= disclaim.top + 1, JSON.stringify(disclaim));
    await viewport(1440, 900, false);

    // ---------- 9. self-test ----------
    await click('#btn-selftest', 'self-test button');
    check('self-test button opens the dialog and every check passes', (await cdp.eval(`document.getElementById('selftest-dialog').open && document.documentElement.dataset.selftest === 'pass'`)), await text('#selftest-summary'));
    await click('#selftest-close', 'close self-test');
    await frame();
    check('closing the self-test returns focus to its button', (await cdp.eval(`!document.getElementById('selftest-dialog').open && document.activeElement.id === 'btn-selftest'`)));
    await load(hashFor('lawn', 'es'), '?selftest=1');
    check('?selftest=1 opens the self-test on load in Spanish', (await cdp.eval(`document.getElementById('selftest-dialog').open && document.documentElement.dataset.selftest === 'pass'`)) && (await text('#selftest-summary')).includes('pruebas aprobadas'));
    await cdp.eval(`document.getElementById('selftest-dialog').close(); true`);

    // ---------- 10. reduced motion ----------
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    check('prefers-reduced-motion turns transitions and animations off', await cdp.eval(`matchMedia('(prefers-reduced-motion: reduce)').matches && [...document.querySelectorAll('button, .card, input')].every((e) => { const cs = getComputedStyle(e); return cs.transitionDuration.split(',').every((d) => parseFloat(d) === 0) && cs.animationName === 'none'; })`));
    await cdp.send('Emulation.setEmulatedMedia', { features: [] });

    // ---------- 11. print: strictly one US Letter page ----------
    const maxState = (s) => {
      s.streams = s.streams.map((r) => r.map(() => 999999.99));
      s.expenses = s.expenses.map((r) => r.map(() => 1));
      s.w2Wages = 1000000; s.stateCode = 'OTHER'; s.stateRatePct = 13.3; s.startingBuffer = 1000000;
    };
    check('print sheet is visually hidden on screen without aria-hidden', (await attr('#print-sheet', 'aria-hidden')) === null && (await cdp.eval(`getComputedStyle(document.getElementById('print-sheet')).display`)) === 'none');
    const pdfPages = {};
    const printCases = [...PRESET_IDS.flatMap((id) => ['en', 'es'].map((lang) => [id, lang, null])), ['webdesign', 'en', maxState], ['webdesign', 'es', maxState]];
    for (const [id, lang, mutate] of printCases) {
      const label = `${id}${mutate ? ' max-range' : ''} ${lang}`;
      await viewport(1440, 900);
      await load(hashFor(id, lang, mutate));
      // Lay the sheet out at the printable width of a Letter page (7.7 in x 10.2 in at 96 dpi).
      await viewport(739, 979);
      await cdp.send('Emulation.setEmulatedMedia', { media: 'print' });
      await sleep(150);
      const fit = await cdp.eval(`(() => {
        const sheet = document.getElementById('print-sheet');
        const r = sheet.getBoundingClientRect();
        const sections = [...sheet.querySelectorAll('section, header, .ps-foot')].map((e) => e.getBoundingClientRect());
        const screenHidden = getComputedStyle(document.getElementById('screen')).display === 'none' && getComputedStyle(document.getElementById('disclaimer')).display === 'none';
        return { h: sheet.scrollHeight, w: sheet.scrollWidth, cw: r.width, n: sections.length, empty: sections.filter((s) => s.height < 4).length, screenHidden, overflowY: getComputedStyle(sheet).overflow };
      })()`);
      check(`print ${label}: sheet fits the printable area without clipping`, fit.h <= 979 && fit.w <= fit.cw + 1 && fit.overflowY === 'visible', `${fit.h}px tall, ${fit.w}/${fit.cw} wide`);
      check(`print ${label}: every section has size and the screen UI is hidden`, fit.n >= 8 && fit.empty === 0 && fit.screenHidden, `${fit.n} sections, ${fit.empty} empty`);
      const footerKey = mutate ? 'print.footer.user' : 'print.footer.sample';
      check(`print ${label}: data label matches sample versus user-entered state`, (await text('.ps-foot')) === t(lang, footerKey), await text('.ps-foot'));
      await svgCheck(`print ${label}`, '#print-sheet svg.chart', 2);
      if (shotsDir && !mutate && id === 'webdesign') await shot(`print-${lang}`, true);
      await cdp.send('Emulation.setEmulatedMedia', { media: '' });
      const pdf = await cdp.send('Page.printToPDF', { paperWidth: 8.5, paperHeight: 11, preferCSSPageSize: true, printBackground: true, generateTaggedPDF: true });
      const buf = Buffer.from(pdf.data, 'base64');
      const pdfText = buf.toString('latin1');
      const pages = (pdfText.match(/\/Type\s*\/Page(?!s)/g) || []).length;
      pdfPages[label] = pages;
      check(`print ${label}: PDF is exactly 1 US Letter page`, pages === 1, `${pages} pages`);
      check(`print ${label}: PDF carries an accessibility structure tree`, pdfText.includes('/StructTreeRoot'));
    }
    await viewport(1440, 900);

    await sleep(300);
    check('zero console errors', errors.console.length === 0, errors.console.slice(0, 3).join(' | '));
    check('zero page exceptions', errors.exceptions.length === 0, errors.exceptions.slice(0, 3).join(' | '));
    check('zero failed requests', errors.failed.length === 0, errors.failed.slice(0, 3).join(' | '));
    check('zero HTTP error responses', errors.badStatus.length === 0, errors.badStatus.slice(0, 3).join(' | '));
    check('zero external requests', errors.external.length === 0, errors.external.slice(0, 3).join(' | '));
    console.log(`PDF pages: ${Object.entries(pdfPages).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  } catch (error) {
    check('audit ran to completion', false, String(error && error.stack || error).slice(0, 500));
  } finally {
    try {
      if (cdp) {
        try { await cdp.send('Browser.close'); } catch { if (chrome) chrome.kill('SIGTERM'); }
      } else if (chrome) chrome.kill('SIGTERM');
      if (chrome) {
        const timer = setTimeout(() => chrome.kill('SIGKILL'), 8000);
        await chromeDone;
        clearTimeout(timer);
      }
      if (server) try { server.close(); } catch { /* already closed */ }
    } finally {
      let cleanupError = null;
      try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (error) { cleanupError = error; }
      check('Chrome closed with Browser.close and the temp profile dir is deleted', !fs.existsSync(tmpRoot) && chromeClosed, cleanupError ? String(cleanupError).slice(0, 160) : '');
    }
  }
  // README must state this audit's exact check count (this check included).
  const total = results.length + 1;
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const m = readme.match(/\|\s*Browser audit checks\s*\|\s*(\d+)\s*\|/);
  check('README states the exact browser audit check count', m && Number(m[1]) === total, m ? `README ${m[1]} vs ${total}` : 'no count in README');
  const passed = results.filter((r) => r.ok).length;
  console.log(`\nbrowser audit: ${passed}/${results.length} checks passed`);
  process.exit(failures ? 1 : 0);
}

main();
