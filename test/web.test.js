/* iPhone (web) version in Chromium that imitates an iPhone. First run ./web.sh, then: node test/web.test.js [folder for screenshots] */
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs'), http = require('node:http');
const I18N = require('./i18n.js'), C = require('../app/assets/core.js')(I18N), root = path.resolve(__dirname, '../docs'), out = process.argv[2];
(0, eval)(fs.readFileSync(path.join(__dirname, '../web/strings.js'), 'utf8'));
if (out) fs.mkdirSync(out, { recursive: true });
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
(async () => {
  let up = true;
  const srv = http.createServer((q, r) => {
    let f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/bp-diary/, '')); if (f.endsWith('/')) f += 'index.html';
    if (!up || !fs.existsSync(f)) { r.writeHead(up ? 404 : 503); r.end(); return; }
    r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'text/plain' }); r.end(fs.readFileSync(f));
  });
  await new Promise((ok) => srv.listen(0, ok));
  const origin = `http://localhost:${srv.address().port}`, url = origin + '/bp-diary/app/';
  for (const f of ['app.js', 'calendar.js', 'core.js', 'check.js', 'pdf.js', 'style.css']) assert.equal(fs.readFileSync(path.join(root, 'app', f), 'utf8'), fs.readFileSync(path.join(__dirname, '../app/assets', f), 'utf8'), `${f} is current, otherwise run ./web.sh`);
  assert.equal(fs.readFileSync(path.join(root, 'app/strings.js'), 'utf8'), fs.readFileSync(path.join(__dirname, '../web/strings.js'), 'utf8'));
  const b = await chromium.launch(), errors = [], problems = [], keep = Object.keys(I18N.en).sort().join();
  const open = async (device, locale, alone, extra) => {
    const c = await b.newContext({ ...devices[device], locale, ...extra });
    await c.addInitScript((alone) => { if (alone) Object.defineProperty(navigator, 'standalone', { value: true }); window.shared = []; navigator.canShare = () => true; navigator.share = async (x) => { if (window.lateShare) { window.lateShare = false; throw new DOMException('late', 'NotAllowedError'); } window.shared.push({ name: x.files[0].name, type: x.files[0].type, text: await x.files[0].text() }); }; }, alone);
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && up && errors.push(m.text()));
    p.on('request', (q) => { if (!q.url().startsWith(url) && !/^(blob|data):/.test(q.url())) errors.push('request to ' + q.url()); });
    await p.goto(url); await p.evaluate(() => document.fonts.ready); return p;
  };
  const shot = async (p, n) => { if (out) await p.screenshot({ path: path.join(out, n + '.png') }); };
  const keys = async (p, s) => { for (const k of s) await p.click(`#pad [data-k="${k}"]`); };
  const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('bpdiary') || '{"readings":[]}'));
  const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  async function flow() {
    const p = await open('iPhone 14', 'en-US', true); assert.equal(await p.isVisible('#dlg'), false);
    await p.evaluate(() => { localStorage.setItem('tysk', 'other app'); return caches.open('tysk-1'); });
    await keys(p, '1288264'); await p.click('#save'); assert.equal((await db(p)).readings.length, 1); await shot(p, 'flow-entry');
    await p.evaluate(() => navigator.serviceWorker.ready); up = false; await p.reload(); await p.waitForSelector('#save'); assert.equal((await db(p)).readings.length, 1); await keys(p, '1458862'); await p.click('#save'); assert.equal((await db(p)).readings.length, 2, 'works without internet');
    await p.click('#tabs [data-t=report]'); await p.click('#pdfShare'); await p.waitForFunction(() => window.shared.length === 1); let s = await p.evaluate(() => window.shared[0]); assert.equal(s.type, 'application/pdf'); assert.ok(s.text.startsWith('%PDF-')); await shot(p, 'flow-report');
    await p.evaluate(() => { window.lateShare = true; }); await p.click('#csvShare'); await p.waitForSelector('#dlg[open]'); assert.match(await p.textContent('#dlg'), /The file is ready/); await p.click('#dlg [value=yes]'); await p.waitForFunction(() => window.shared.length === 2); assert.match((await p.evaluate(() => window.shared[1])).name, /\.csv$/);
    await p.click('#tabs [data-t=settings]'); assert.match(await p.textContent('#panel'), /does not send your readings anywhere/); assert.match(await p.textContent('#panel'), /delete the icon/); assert.doesNotMatch(await p.textContent('#panel'), /internet permission/); assert.match(await p.textContent('#ver'), /\(web\)/);
    await p.click('#backup'); await p.waitForFunction(() => window.shared.length === 3); s = await p.evaluate(() => window.shared[2]); assert.ok((await db(p)).lastBackup);
    await p.click('#wipe'); await p.click('#dlg [value=yes]'); await p.waitForFunction(() => JSON.parse(localStorage.getItem('bpdiary')).readings.length === 0);
    const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#restore')]); await ch.setFiles({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(s.text) }); await p.waitForFunction(() => JSON.parse(localStorage.getItem('bpdiary')).readings.length === 2);
    assert.deepEqual(await p.evaluate(async () => [localStorage.getItem('tysk'), (await caches.keys()).includes('tysk-1')]), ['other app', true], 'the neighbouring app is untouched');
    assert.equal(await p.evaluate(() => fetch('https://example.com').then(() => 'sent', () => 'blocked')), 'blocked'); errors.splice(0, errors.length, ...errors.filter((e) => !/example\.com/.test(e)));
    up = true; await p.context().close();
    const d = await open('Desktop Chrome', 'en-US', false); assert.equal(await d.isVisible('#dlg'), false, 'no Home Screen hint outside iPhone'); await d.context().close();
  }
  async function lang(l) {
    const tag = { zh: 'zh-CN', pt: 'pt-BR', en: 'en-US' }[l] || l;
    assert.equal(Object.keys(I18N[l]).sort().join(), keep, l); assert.equal(new Set(['homeX', 'privacy', 'backupHint', 'webview'].map((k) => I18N[l][k])).size, 4); assert.ok(I18N[l].homeX.includes('Safari') && I18N[l].webview.includes('iOS'), l);
    let p = await open('iPhone SE', tag, false); assert.equal(await p.textContent('#dlg h2'), I18N[l].homeT);
    const box = await p.locator('#dlg').boundingBox(), h = devices['iPhone SE'].viewport.height; if (box.y < 0 || box.y + box.height > h) problems.push(`${l}: hint ${Math.round(box.height)} of ${h}`); await shot(p, 'hint-' + l); await p.context().close();
    for (const dev of ['iPhone SE', 'iPhone 14', 'iPad (gen 7) landscape']) {
      p = await open(dev, tag, true); assert.equal(await p.evaluate(() => document.documentElement.lang), l); await keys(p, '1448862');
      const s = await p.locator('#save').boundingBox(), vh = devices[dev].viewport.height; if (s.y < 0 || s.y + s.height > vh) problems.push(`${l}/${dev}: Save ends at ${Math.round(s.y + s.height)} of ${vh}`);
      if (dev === 'iPhone 14') await shot(p, 'entry-' + l); await p.click('#save');
      for (const t of ['journal', 'chart', 'report', 'settings']) { await p.click(`#tabs [data-t=${t}]`); const w = await wide(p); if (w > 0) problems.push(`${l}/${dev}/${t}: ${w}px too wide`); if (t === 'settings') for (const k of ['privacy', 'backupHint']) assert.ok((await p.textContent('#panel')).includes(I18N[l][k]), `${l}.${k}`); }
      await p.click('#tabs [data-t=report]'); await p.click('[data-p=custom]'); await p.click('#calMonth'); { const r = await p.locator('#cal').boundingBox(), v = devices[dev].viewport; if (r.x < 0 || r.y < 0 || r.x + r.width > v.width || r.y + r.height > v.height) problems.push(`${l}/${dev}: calendar`); } await p.click('#cal [value=yes]'); if (await p.locator('#report table').count() !== 2) problems.push(`${l}/${dev}: report for the month`);
      await p.context().close();
    }
  }
  await flow();
  const queue = C.LANGS.map((x) => () => lang(x[0]));
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) await queue.shift()(); }));
  await b.close(); srv.close();
  assert.deepEqual({ errors, problems }, { errors: [], problems: [] });
  console.log('iPhone version: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
