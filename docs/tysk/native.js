/* Міст для вебверсії (iPhone): ті самі методи, що дає MainActivity на Android. */
(function () {
  'use strict';
  const get = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const set = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); return true; } catch (e) { return false; } };
  const later = (fn) => setTimeout(fn, 0);
  const alone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let run = 0, abort = null;

  /* Safari дозволяє «Поділитися» лише одразу після дотику. Якщо файл готувався довше, просимо ще один дотик. */
  function share(what, done) {
    navigator.share(what).then(() => done(true), (e) => {
      if (e.name === 'NotAllowedError') window.App.offer('Файл готовий', 'Натисніть, щоб вибрати, куди його надіслати.', () => navigator.share(what).then(() => done(true), () => done(false)));
      else done(false);
    });
  }
  function give(name, mime, body, done) {
    const file = new File([body], name, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { share({ files: [file] }, done); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000); done(true);
  }
  const none = () => {};

  window.Native = {
    web: true, 
    keyWhere: 'у цьому браузері. Не вводьте його на чужому пристрої',
    installHint: () => apple && !alone,
    load: () => get('tysk'), save: (s) => set('tysk', s),
    saveFile: (kind, name, mime, text) => give(name, mime, text, (ok) => window.App.saved(kind, ok)),
    shareFile: (name, mime, text) => give(name, mime, text, none),
    sharePdf: (name, b64) => give(name, 'application/pdf', Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), none),
    shareText(title, text) { if (navigator.share) share({ title, text }, none); else window.Native.copy(text); },
    openFile() {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.id = 'openFile'; i.hidden = true;
      i.onchange = () => { const f = i.files[0]; i.remove(); if (f) f.text().then((t) => window.App.opened(t), () => window.App.message('Не вдалося прочитати файл')); };
      const old = document.getElementById('openFile'); if (old) old.remove();
      document.body.append(i); i.click();
    },
    print: (name) => { const t = document.title; document.title = name; window.print(); setTimeout(() => { document.title = t; }, 1000); },
    copy: (t) => { if (navigator.clipboard) navigator.clipboard.writeText(t).catch(() => window.App.message('Не вдалося скопіювати')); },
    isDark: () => matchMedia('(prefers-color-scheme: dark)').matches,
    bars: (dark) => { document.querySelector('meta[name=theme-color]').content = dark ? '#12191d' : '#ffffff'; },
    version: () => `${'2.0'} (веб)`,

    hasKey: () => !!get('tysk.key'), setKey: (k) => set('tysk.key', k),
    stopAsk() { run++; if (abort) abort.abort(); abort = null; },
    async ask(body) {
      window.Native.stopAsk(); const mine = run, on = (f, ...a) => { if (mine === run) window.App[f](...a); };
      const headers = { 'content-type': 'application/json', 'x-api-key': get('tysk.key'), 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' };
      if (body.includes('"fallbacks":')) headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
      abort = new AbortController();
      try {
        const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body, signal: abort.signal });
        if (!r.ok) { on('aiError', r.status, await r.text()); return; }
        const rd = r.body.getReader(), dec = new TextDecoder(); let rest = '';
        for (;;) {
          const { done, value } = await rd.read(); if (done) break;
          const lines = (rest + dec.decode(value, { stream: true })).split('\n'); rest = lines.pop();
          for (const l of lines) if (l.startsWith('data:')) on('aiData', l.slice(5).trim());
        }
        on('aiEnd');
      } catch (e) { on('aiError', 0, ''); }
    },

    secret: () => get('tysk.cloud'), setSecret: (s) => { set('tysk.cloud', s); },
    http(id, method, url, headers, body) {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 60000);
      fetch(url, { method, headers: JSON.parse(headers), body: body || undefined, signal: c.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
        .then(async (r) => [r.status, await r.text()]).catch(() => [0, '']).then(([s, b]) => { clearTimeout(t); window.App.http(id, s, b); });
    },
    openUrl: (url) => { if (url.startsWith('https://login.microsoftonline.com/')) location.assign(url); },
    redirectUri: () => location.origin + location.pathname.replace(/index\.html$/, ''),
    redirected() {
      if (!/[#&]state=/.test(location.hash)) return '';
      const url = location.href; history.replaceState(null, '', location.pathname); return url;
    },
  };

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => window.App.themeChanged());
  if (navigator.storage && navigator.storage.persist) later(() => navigator.storage.persist().catch(none));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(none);
})();
