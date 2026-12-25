/* Interface test in Chromium with a fake Android bridge. Run: node test/ui.test.js [folder for screenshots and PDF files] */
const { chromium } = require('playwright');
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const I18N = require('./i18n.js'), C = require('../app/assets/core.js')(I18N);
const out = process.argv[2], url = 'file://' + path.resolve(__dirname, '../app/assets/index.html'), NOW = new Date(2026, 11, 24, 7, 15);
const css = fs.readFileSync(path.resolve(__dirname, '../app/assets/style.css'), 'utf8');
if (out) fs.mkdirSync(out, { recursive: true });

function sample(days, set) {
  const d = C.emptyData(); let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let i = days; i > 0; i--) {
    const s = C.stamp(new Date(2026, 11, 24 - i)).slice(0, 10), lift = Math.round((i / days) * 14), add = (id, h, a, b, c, tag, note) => d.readings.push({ id: id + i, t: `${s}T${h}:${String(rnd(50)).padStart(2, '0')}`, sys: a, dia: b, pulse: c, tags: [tag], note });
    add('m', '07', 124 + lift + rnd(10), 78 + Math.round(lift / 2) + rnd(8), 58 + rnd(9), '#wake', i === 3 ? 'Slept badly, <b>hot</b> 😴' : '');
    add('e', '21', 116 + lift + rnd(11), 74 + rnd(9), 62 + rnd(9), '#bed', '');
    if (i % 9 === 2) add('p', '12', 122, 78, i % 2 ? 46 : 108, '#rest', '');
    if (i % 4 === 1) add('r', '18', 146 + rnd(24), 80 + rnd(9), 108 + rnd(30), '#run', '5 km');
  }
  d.weights = [{ d: '2026-12-20', kg: 84.5 }, { d: '2026-12-01', kg: 86 }];
  Object.assign(d.settings, { height: 180 }, set);
  return d;
}

(async () => {
  const b = await chromium.launch(), errors = [];
  async function open(data, size, opt = {}) {
    const ctx = await b.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, locale: opt.locale || 'en-US', deviceScaleFactor: opt.scale || 1 }), p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await p.clock.install({ time: NOW });
    await p.addInitScript(([raw, dark]) => {
      window.calls = []; window.stored = raw;
      window.Native = { load: () => window.stored, save: (s) => { if (window.failSave) return false; window.stored = s; return true; }, isDark: () => dark, version: () => '0' };
      for (const n of ['saveFile', 'shareFile', 'sharePdf', 'openFile', 'print', 'bars']) window.Native[n] = (...a) => { window.calls.push([n, ...a]); };
    }, [typeof data === 'string' ? data : data ? JSON.stringify(data) : '', !!opt.dark]);
    await p.goto(url); await p.evaluate(() => document.fonts.ready);
    return p;
  }
  const shot = async (p, n) => { if (out) { await p.waitForTimeout(280); await p.screenshot({ path: path.join(out, n + '.png') }); } };
  const keys = async (p, s) => { for (const k of s) await p.click(`#pad [data-k="${k}"]`); };
  const db = (p) => p.evaluate(() => JSON.parse(window.stored)), tab = (p, t) => p.click(`#tabs [data-t=${t}]`);
  const last = (p, n) => p.evaluate((n) => window.calls.filter((c) => c[0] === n).pop(), n);
  const pdf = async (p) => { await p.evaluate(() => { window.calls = []; }); await p.click('#pdfShare'); await p.waitForFunction(() => window.calls.some((c) => c[0] === 'sharePdf')); const c = await last(p, 'sharePdf'), x = Buffer.from(c[2], 'base64'); assert.equal(x.subarray(0, 5).toString(), '%PDF-'); return x; };

  async function flow() {
    let p = await open(null, [1280, 752]);
    assert.equal(await p.textContent('#entryTitle'), 'New reading');
    await keys(p, '1288264');
    assert.deepEqual(await p.$$eval('#read b', (x) => x.map((e) => e.textContent)), ['128', '82', '64']); assert.equal(await p.getAttribute('#entry', 'data-c'), 'norm');
    await p.click('#chips [data-n="#wake"]'); await p.clock.runFor(3 * 60000); await p.click('#save');
    let r = (await db(p)).readings; assert.deepEqual([r[0].t, r[0].sys, r[0].dia, r[0].pulse, r[0].tags[0]], ['2026-12-24T07:18', 128, 82, 64, '#wake']);
    await p.click('#toast button'); assert.equal((await db(p)).readings.length, 0, 'undo');
    await p.click('#save'); assert.match(await p.textContent('#toast'), /Systolic: 60–280/);
    await keys(p, '8090'); await p.click('#save'); assert.match(await p.textContent('#toast'), /higher/); assert.equal((await db(p)).readings.length, 0);
    await keys(p, ['clear']); await p.evaluate(() => { const i = document.getElementById('whenInput'); i.value = '2026-12-25T07:00'; i.dispatchEvent(new Event('change')); });
    await keys(p, '12080'); await p.click('#save'); assert.match(await p.textContent('#toast'), /future/); await p.click('#whenNow');
    await keys(p, ['clear', ...'185115']); await p.click('#save'); assert.match(await p.textContent('#dlg'), /emergency number/); await p.click('#dlg [value=yes]');
    await p.evaluate(() => { window.failSave = true; }); await keys(p, '1207060'); await p.click('#save'); assert.match(await p.textContent('#dlg'), /Could not save/);

    p = await open(null, [1280, 752]);
    const add = async (n, tag) => { await keys(p, n); if (tag) await p.click(`#chips [data-n="${tag}"]`); await p.click('#save'); };
    await add('12080104'); assert.match(await p.textContent('#toast'), /Fast pulse/); assert.equal(await p.isVisible('#dlg'), false);
    await add('12080140', '#run'); assert.doesNotMatch(await p.textContent('#toast'), /pulse/); assert.equal(await p.isVisible('#dlg'), false);
    await add('12080135'); assert.match(await p.textContent('#dlg'), /Fast pulse: 135.*dizziness/s); await p.click('#dlg [value=yes]');
    await add('1208038'); assert.match(await p.textContent('#dlg'), /Slow pulse: 38/); await p.click('#dlg [value=yes]');
    await add('19080138'); assert.match(await p.textContent('#dlg'), /Very high reading.*Fast pulse: 138.*emergency/s); await p.click('#dlg [value=yes]');
    assert.deepEqual(await p.$$eval('.item .pf', (x) => x.map((e) => e.textContent).sort()), ['104', '135', '138', '38']); await shot(p, 'pulse-journal');
    await tab(p, 'chart'); assert.equal(await p.locator('.chart .pr').count(), 4); await shot(p, 'pulse-chart');
    await tab(p, 'report'); assert.match(await p.textContent('#report'), /Resting pulse outside 50–100 bpm: 4/); assert.match(await p.textContent('#report'), /38 ↓/); await shot(p, 'pulse-report'); { const x = await pdf(p); if (out) fs.writeFileSync(path.join(out, 'pulse.pdf'), x); }
    await tab(p, 'settings'); await p.fill('#s-high', '300'); await p.press('#s-high', 'Tab'); assert.match(await p.textContent('#toast'), /80–130/); assert.equal(await p.inputValue('#s-high'), '100');
    await p.fill('#s-high', '110'); await p.press('#s-high', 'Tab'); assert.equal((await db(p)).settings.pulse.high, 110); await tab(p, 'journal'); assert.equal(await p.locator('.item .pf').count(), 3);

    const D = sample(24); p = await open(D, [1280, 752]);
    assert.equal(await p.locator('.item b').count(), 0, 'a note does not become markup');
    await p.click('#panel .item >> nth=1'); assert.equal(await p.textContent('#entryTitle'), 'Edit reading'); await keys(p, '131'); await p.click('#save'); assert.equal((await db(p)).readings[1].sys, 131);
    await p.click('#panel .item >> nth=0'); await p.click('#deleteReading'); assert.equal((await db(p)).readings.length, D.readings.length - 1); await p.click('#toast button'); assert.equal((await db(p)).readings.length, D.readings.length);
    await p.click('.bodyline'); await p.fill('#weightNew', '500'); await p.click('#weightForm button'); assert.match(await p.textContent('#toast'), /30–300/);
    await p.fill('#weightNew', '83,5'); await p.click('#weightForm button'); assert.match(await p.textContent('#bmi'), /25\.8/); assert.equal((await db(p)).weights[0].kg, 83.5);
    await tab(p, 'chart'); const bx = await p.locator('#t-chart svg').first().boundingBox(); await p.mouse.click(bx.x + bx.width / 2, bx.y + 100); assert.match(await p.textContent('#pick'), /\d+\/\d+/);
    await tab(p, 'report'); await p.click('#csvSave'); const f = await last(p, 'saveFile'); assert.equal(f[2], 'blood-pressure_2026-12-24.csv'); assert.equal(f[4].trim().split('\r\n').length, D.readings.length + 1);
    await p.click('#csvShare'); assert.equal((await last(p, 'shareFile'))[4], 'Send CSV'); await p.click('#print'); assert.ok(await last(p, 'print'));
    assert.equal(await p.textContent('#periodT'), 'Report period'); assert.equal(await p.textContent('[data-p=all]'), 'Whole period'); await p.click('[data-p=custom]'); assert.equal(await p.isDisabled('#cal [value=yes]'), true); assert.equal(await p.isDisabled('#cal [data-d="2026-12-25"]'), true);
    await p.click('#cal [data-d="2026-12-15"]'); await p.click('#cal [data-d="2026-12-05"]'); await shot(p, 'calendar'); await p.click('#cal [value=yes]'); const inR = (await db(p)).readings.filter((r) => r.t >= '2026-12-05' && r.t < '2026-12-16').length;
    assert.match(await p.textContent('#report'), /Period: 5 Dec 2026 – 15 Dec 2026/); assert.equal(await p.locator('#report table').nth(1).locator('tbody tr').count(), inR); await p.click('#csvSave'); assert.equal((await last(p, 'saveFile'))[2], 'blood-pressure_2026-12-05_2026-12-15.csv');
    await p.click('[data-p=custom]'); await p.click('#cal [data-d="2026-12-10"]'); await p.click('#cal [value=no]'); assert.match(await p.textContent('#report'), /5 Dec 2026 – 15 Dec/); await p.click('[data-p=custom]'); assert.equal(await p.evaluate(() => App.back()), true); assert.equal(await p.isVisible('#cal'), false);
    await p.click('[data-p=custom]'); await p.click('#calMonth'); await p.click('#cal [value=yes]'); assert.match(await p.textContent('#report'), /1 Dec 2026 – 24 Dec 2026/); await p.click('[data-p=all]'); assert.equal(await p.locator('#report table').nth(1).locator('tbody tr').count(), (await db(p)).readings.length); await p.click('[data-p="30"]');
    await p.selectOption('#rep1', 'ro'); await p.selectOption('#rep2', 'en'); const txt = await p.textContent('#report'); assert.match(txt, /Jurnal de tensiune/); assert.match(txt, /Blood pressure diary/); assert.match(txt, /Imediat după trezire/); assert.deepEqual([(await db(p)).settings.rep1, (await db(p)).settings.rep2], ['ro', 'en']);
    await tab(p, 'settings'); await p.selectOption('#s-lang', 'de'); assert.equal(await p.textContent('#save'), 'Speichern'); assert.equal((await db(p)).settings.lang, 'de');
    await p.fill('#tagNew', '#Sauna'); await p.click('#tagForm button'); assert.ok(await p.isVisible('#chips [data-n="Sauna"]')); await p.fill('#tagNew', 'sauna'); await p.click('#tagForm button'); assert.match(await p.textContent('#toast'), /gibt es schon/);
    await p.click('#backup'); const bk = await last(p, 'saveFile'); await p.evaluate(() => App.saved('backup', true)); assert.ok((await db(p)).lastBackup);
    await p.click('#wipe'); await p.click('#dlg [value=yes]'); await p.waitForFunction(() => JSON.parse(window.stored).readings.length === 0);
    await p.evaluate((t) => App.opened(t), bk[4]); assert.equal((await db(p)).readings.length, D.readings.length); await p.evaluate(() => App.opened('nonsense')); assert.match(await p.textContent('#toast'), /keine Sicherung/);
    await p.evaluate(() => App.fail('noApp')); assert.match(await p.textContent('#toast'), /Keine App/);
    assert.equal(await p.evaluate(() => App.back()), true); assert.equal(await p.evaluate(() => App.back()), false);
    p = await open('{broken', [1280, 752]); assert.match(await p.textContent('#dlg'), /damaged/);
  }
  async function big() {
    const p = await open(sample(700), [1280, 752]); await p.click('[data-p=all]'); await tab(p, 'chart'); assert.match(await p.textContent('#pick'), /one (day|week|month)/); await tab(p, 'report');
    await p.selectOption('#rep1', 'zh'); await p.selectOption('#rep2', 'ar'); const t = Date.now(), x = await pdf(p); console.log(`PDF, 1575 readings, Chinese and Arabic: ${Math.round(x.length / 1024)} KB in ${Date.now() - t} ms`);
  }
  /* Every language on every screen: nothing sticks out, buttons hold their labels, Save is visible without scrolling. */
  async function fit(l) {
    const tag = { zh: 'zh-CN', pt: 'pt-BR', en: 'en-US' }[l] || l;
    for (const [n, size, zoom] of [['phone', [360, 616]], ['tiny', [320, 508]], ['phone-large-text', [360, 616], 1.3], ['tablet', [1280, 752]], ['tablet-large-text', [1280, 752], 1.3], ['portrait', [800, 1232]], ['low', [960, 552]], ['landscape-phone', [740, 336]]]) {
      const p = await open(sample(24, l === 'en' ? {} : { rep2: 'en' }), size, { locale: tag, scale: 1 });
      if (zoom) await p.addStyleTag({ content: css.replace(/@font-face\{[^}]*\}/g, '').replace(/(font(?:-size)?:)([\d.]+)px/g, (_, a, x) => a + x * zoom + 'px') });
      assert.equal(await p.evaluate(() => document.documentElement.lang), l); assert.equal(await p.textContent('#save'), I18N[l].save);
      await keys(p, '1448862');
      if (!zoom && n !== 'landscape-phone') { const bx = await p.locator('#save').boundingBox(); assert.ok(bx.y >= 0 && bx.y + bx.height <= size[1], `${l}/${n}: Save is visible, bottom ${bx.y + bx.height}`); }
      if (n === 'phone' || n === 'tablet') await shot(p, `${n}-${l}`);
      for (const t of ['journal', 'chart', 'report', 'settings']) {
        await tab(p, t);
        const bad = await p.evaluate(() => {
          const res = [], de = document.documentElement;
          if (de.scrollWidth > innerWidth) res.push('page ' + de.scrollWidth + ' ' + Array.from(document.querySelectorAll('.panel *')).filter((e) => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('#report')).slice(0, 2).map((e) => e.className + e.tagName + ':' + e.textContent.slice(0, 20)));
          for (const e of document.querySelectorAll('.pad button,.ghost,.btn,.sum b,.sum span,.read span,.period button,.tagrow span,.item .d,.item .p,.dist span,.legend td')) if (e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') res.push(`${e.className || e.tagName} "${e.textContent.slice(0, 30)}" ${e.scrollWidth}>${e.clientWidth}`);
          return res;
        });
        if (bad.length) problems.push(`${l}/${n}/${t}: ${bad.slice(0, 3).join('; ')}`);
        if ((n === 'phone' || n === 'tablet') && (t === 'report' || t === 'settings' || t === 'chart') && ['ar', 'de', 'ja', 'hi'].includes(l)) await shot(p, `${n}-${l}-${t}`);
      }
      await tab(p, 'report'); await p.click('[data-p=custom]'); await p.click('#calMonth');
      { const c = await p.evaluate(() => { const d = document.getElementById('cal'), r = d.getBoundingClientRect(), res = []; if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) res.push('outside the screen'); if (d.scrollWidth > d.clientWidth) res.push('too wide'); for (const e of d.querySelectorAll('button,.calft b')) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') res.push('cut: ' + e.textContent); return res; }); if (c.length) problems.push(`${l}/${n}/calendar: ${c.join('; ')}`); }
      if (n === 'phone' || (n === 'tiny' && l === 'de')) await shot(p, `${n}-${l}-calendar`); await p.click('#cal [value=yes]'); if (n === 'phone') await shot(p, `${n}-${l}-range`);
      if (n === 'tablet') { await tab(p, 'report'); const x = await pdf(p); if (out) fs.writeFileSync(path.join(out, `report-${l}.pdf`), x); }
      await p.context().close();
    }
  }
  const problems = [], shard = (process.env.SHARD || '1/1').split('/').map(Number); /* SHARD=1/3 runs a third of the test */
  const queue = [flow, big].concat(C.LANGS.map((x) => () => fit(x[0]))).filter((_, i) => i % shard[1] === shard[0] - 1);
  await Promise.all([1, 2].map(async () => { while (queue.length) await queue.shift()(); }));
  await b.close();
  assert.deepEqual({ errors, problems }, { errors: [], problems: [] });
  console.log('Interface: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
