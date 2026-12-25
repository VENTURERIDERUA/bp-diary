/* Bridge for the iPhone (web) version: the same methods that MainActivity gives on Android. */
(function () {
  'use strict';
  const KEY = 'bpdiary', none = () => {};
  const alone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

  /* Safari allows sharing only right after a tap. If the file took longer to make, ask for one more tap. */
  function share(what, done) {
    navigator.share(what).then(() => done(true), (e) => {
      if (e.name === 'NotAllowedError') window.App.offer('ready', () => navigator.share(what).then(() => done(true), () => done(false)));
      else done(false);
    });
  }
  function give(name, mime, body, done) {
    const file = new File([body], name, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { share({ files: [file] }, done); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000); done(true);
  }

  window.Native = {
    installHint: () => apple && !alone,
    load: () => localStorage.getItem(KEY) || '',
    save(s) { try { localStorage.setItem(KEY, s); return true; } catch (e) { return false; } },
    saveFile: (kind, name, mime, text) => give(name, mime, text, (ok) => window.App.saved(kind, ok)),
    shareFile: (name, mime, text) => give(name, mime, text, none),
    sharePdf: (name, b64) => give(name, 'application/pdf', Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), none),
    openFile() {
      const old = document.getElementById('openFile'); if (old) old.remove();
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.id = 'openFile'; i.hidden = true;
      i.onchange = () => { const f = i.files[0]; i.remove(); if (f) f.text().then((t) => window.App.opened(t), () => window.App.fail('readFail')); };
      document.body.append(i); i.click();
    },
    print: (name) => { const t = document.title; document.title = name; window.print(); setTimeout(() => { document.title = t; }, 1000); },
    isDark: () => matchMedia('(prefers-color-scheme: dark)').matches,
    bars: (dark) => { document.querySelector('meta[name=theme-color]').content = dark ? '#12191d' : '#ffffff'; },
    version: () => '__VERSION__ (web)',
  };

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => window.App.themeChanged());
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(none);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(none);
})();
