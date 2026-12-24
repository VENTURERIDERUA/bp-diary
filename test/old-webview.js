/* Runs the app in an old Chromium over the DevTools protocol, since current Playwright cannot drive it.
   node test/old-webview.js <port of a running browser> [folder for screenshots] */
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert/strict');
const port = process.argv[2], out = process.argv[3], url = 'file://' + path.resolve(__dirname, '../app/assets/index.html');
const errors = [];
(async () => {
  const get = async (p) => (await fetch(`http://127.0.0.1:${port}${p}`)).json();
  const v = await get('/json/version'), t = (await get('/json')).find((x) => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)(d); wait.delete(d.id); } else if (d.method === 'Runtime.consoleAPICalled') console.log(JSON.stringify(d.params.args.map((a) => a.value)).slice(0, 500)); else if (d.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(d.params.exceptionDetails).slice(0, 400)); };
  const send = (method, params) => new Promise((ok, bad) => { wait.set(++id, (d) => (d.error ? bad(new Error(method + ': ' + d.error.message)) : ok(d.result))); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (f, ...a) => { const r = await send('Runtime.evaluate', { expression: `Promise.resolve((${f})(${a.map((x) => JSON.stringify(x)).join(',')}))`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500)); return r.result.value; };
  const shot = async (n) => { await new Promise((r) => setTimeout(r, 350)); if (out) fs.writeFileSync(path.join(out, `${v.Browser.replace(/\W+/g, '-')}-${n}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); };
  await send('Page.enable'); await send('Runtime.enable');
  const stub = '(' + (() => {
    window.calls = []; window.Native = { load: () => '', save: (s) => { window.stored = s; return true; }, isDark: () => false, version: () => '0' };
    ['saveFile', 'shareFile', 'sharePdf', 'openFile', 'print', 'bars'].forEach((n) => { window.Native[n] = function () { window.calls.push([n].concat([].slice.call(arguments))); }; });
  }) + ')()';
  try { await send('Page.addScriptToEvaluateOnNewDocument', { source: stub }); } catch (e) { await send('Page.addScriptToEvaluateOnLoad', { scriptSource: stub }); }
  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false, fitWindow: false });
  await size(360, 616); await send('Page.navigate', { url }); await new Promise((r) => setTimeout(r, 1500));
  assert.ok(await ev(() => !!window.App), 'the app has started');
  await ev(() => {
    const click = (s) => document.querySelector(s).click();
    [[128, 82, 64], [145, 92, 70], [165, 80, 118], [118, 76, 61], [133, 84, 66]].forEach((r, i) => { r.forEach((n, k) => { String(n).split('').forEach((c) => click(`#pad [data-k="${c}"]`)); }); click(`#chips button:nth-child(${i + 1})`); if (i === 2) document.getElementById('note').value = 'note 😴'; click('#save'); });
  });
  assert.equal(await ev(() => JSON.parse(window.stored).readings.length), 5);
  await shot('phone');
  for (const l of ['uk', 'ar', 'hi', 'ja']) {
    await ev((l) => { const s = document.getElementById('s-lang'); s.value = l; s.onchange({ target: s }); }, l);
    for (const w of [[360, 616], [1280, 752]]) {
      await size(w[0], w[1]);
      for (const tab of ['journal', 'chart', 'report', 'settings']) {
        await ev((t) => document.querySelector(`#tabs [data-t=${t}]`).click(), tab);
        assert.ok(await ev(() => document.documentElement.scrollWidth <= innerWidth), `${l} ${w[0]} ${tab}: width`);
        if (l === 'uk' || l === 'ar') await shot(`${l}-${w[0]}-${tab}`);
      }
    }
    await ev(() => document.querySelector('#tabs [data-t=report]').click());
    const pdf = await ev(() => new Promise((ok) => { window.calls = []; document.getElementById('pdfShare').click(); const t = setInterval(() => { const c = window.calls.find((x) => x[0] === 'sharePdf'); const m = document.getElementById('toast'); if (c || !m.hidden && /PDF/.test(m.textContent)) { clearInterval(t); ok(c ? c[2] : 'FAIL ' + m.textContent); } }, 100); setTimeout(() => ok('FAIL timeout'), 15000); }));
    assert.equal(Buffer.from(pdf, 'base64').subarray(0, 5).toString(), '%PDF-', pdf.slice(0, 100));
    if (out) fs.writeFileSync(path.join(out, `${v.Browser.replace(/\W+/g, '-')}-${l}.pdf`), Buffer.from(pdf, 'base64'));
  }
  assert.ok(await ev(() => { document.querySelector('#tabs [data-t=journal]').click(); const t = document.querySelector('.item time').getBoundingClientRect(), b = document.querySelector('.item .bp').getBoundingClientRect(); return Math.abs(t.top - b.top) < 20; }), 'time and pressure stand side by side');
  assert.deepEqual(errors, []);
  console.log(v.Browser + ': passed'); process.exit(0);
})().catch((e) => { console.error(port, e.message || e, errors.join('\n')); process.exit(1); });
