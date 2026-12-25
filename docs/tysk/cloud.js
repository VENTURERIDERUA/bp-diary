/* Об'єднання журналів через OneDrive. Файл шифрується на пристрої, тому Microsoft бачить лише його розмір і час.
   Мережа, сховище таємниць і браузер приходять через міст N, однаковий для Android і вебверсії. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make; else root.Cloud = make; })(this, function (N, C, hooks) {
  'use strict';
  /* Номер застосунку в Microsoft Entra. Це не таємниця: без входу власника він нічого не відкриває. */
  const CLIENT = N.client || '';
  const LOGIN = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/';
  const FILE = 'https://graph.microsoft.com/v1.0/me/drive/root:/blood%20pressure%20app/tysk-data.json';
  const SCOPE = 'openid profile offline_access Files.ReadWrite';
  const ITER = 600000;
  const enc = new TextEncoder(), dec = new TextDecoder();

  let S = {}, busy = false, again = false, dirty = true, etag = '', error = '', exists = null, timer = 0, gen = 0;
  try { S = JSON.parse(N.secret() || '{}') || {}; } catch (e) { S = {}; }
  const keep = () => N.setSecret(Object.keys(S).length ? JSON.stringify(S) : '');
  const tell = () => hooks.status();

  /* ---------- байти й шифр ---------- */
  const b64 = (buf) => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); return btoa(s); };
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const url64 = (buf) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  async function derive(pass, salt) {
    const k = await crypto.subtle.importKey('raw', enc.encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: ITER }, k, 256));
  }
  const aes = (key) => crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function seal(obj) {
    const iv = random(12), data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(S.key), enc.encode(JSON.stringify(obj)));
    return JSON.stringify({ app: 'tysk', v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: S.salt, iv: b64(iv), data: b64(data) });
  }
  const unseal = async (box, key) => JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(box.iv) }, await aes(key), bytes(box.data))));

  /* ---------- мережа ---------- */
  const fail = (code, text) => Object.assign(new Error(text || code), { code });
  const waiting = new Map(); let seq = 0;
  const http = (method, url, headers, body) => new Promise((ok) => { const id = ++seq; waiting.set(id, ok); N.http(id, method, url, JSON.stringify(headers || {}), body || ''); });
  function answer(id, status, body) { const f = waiting.get(id); waiting.delete(id); if (f) f({ status, body }); }
  const json = (s) => { try { return JSON.parse(s); } catch (e) { return {}; } };
  const form = (o) => Object.keys(o).map((k) => k + '=' + encodeURIComponent(o[k])).join('&');

  function granted(t) {
    S.at = t.access_token; S.exp = Date.now() + (t.expires_in - 120) * 1000;
    if (t.refresh_token) S.rt = t.refresh_token;
    if (t.id_token) { try { const c = JSON.parse(dec.decode(bytes(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))); S.who = c.preferred_username || S.who || ''; } catch (e) { /* ім'я лише для підказки */ } }
    delete S.need; keep();
  }
  async function token(fresh) {
    if (!fresh && S.at && Date.now() < S.exp) return S.at;
    if (!S.rt) throw fail('login');
    const g = gen, r = await http('POST', LOGIN + 'token', { 'Content-Type': 'application/x-www-form-urlencoded' }, form({ client_id: CLIENT, grant_type: 'refresh_token', refresh_token: S.rt, scope: SCOPE }));
    if (g !== gen) throw fail('stop');
    if (r.status === 200) { granted(json(r.body)); return S.at; }
    if (r.status === 400 || r.status === 401) { S.rt = S.at = ''; S.need = true; keep(); throw fail('login'); }
    throw fail(r.status ? 'server' : 'offline', String(r.status));
  }
  async function graph(method, url, headers, body) {
    for (let i = 0; ; i++) {
      const h = Object.assign({ Authorization: 'Bearer ' + await token(i > 0) }, headers), g = gen;
      const r = await http(method, url, h, body);
      if (g !== gen) throw fail('stop');
      if (r.status === 401 && !i) continue;
      if (r.status === 401) { S.need = true; keep(); throw fail('login'); }
      if (!r.status) throw fail('offline');
      if (r.status === 507) throw fail('full');
      if (r.status === 429 || r.status >= 500) throw fail('server', String(r.status));
      return r;
    }
  }
  async function info() {
    const r = await graph('GET', FILE);
    if (r.status === 404) { exists = false; return null; }
    if (r.status !== 200) throw fail('server', String(r.status));
    exists = true; return json(r.body);
  }
  async function download(meta) {
    /* Адреса вже містить дозвіл, тому токен туди не надсилаємо. */
    const r = await http('GET', meta['@microsoft.graph.downloadUrl']);
    if (r.status !== 200) throw fail(r.status ? 'server' : 'offline', String(r.status));
    const box = json(r.body);
    if (box.app !== 'tysk' || !box.data || !box.iv || !box.salt) throw fail('file');
    if (box.v !== 1 || box.iter !== ITER) throw fail('version');
    return box;
  }

  /* ---------- вхід ---------- */
  async function signIn(silent) {
    const verifier = url64(random(48)), state = url64(random(16));
    S.auth = { verifier, state, silent: !!silent }; if (silent) S.tried = Date.now(); keep();
    const q = { client_id: CLIENT, response_type: 'code', redirect_uri: N.redirectUri(), response_mode: N.web ? 'fragment' : 'query', scope: SCOPE, state,
      code_challenge: url64(await crypto.subtle.digest('SHA-256', enc.encode(verifier))), code_challenge_method: 'S256', prompt: silent ? 'none' : 'select_account' };
    if (silent && S.who) q.login_hint = S.who;
    N.openUrl(LOGIN + 'authorize?' + form(q));
  }
  /* Повернення з браузера. Чужі або застарілі посилання відсіює state. */
  async function redirected() {
    const url = N.redirected(); if (!url) return false;
    const q = {}; for (const p of url.replace(/^[^?#]*[?#]/, '').split('&')) { const i = p.indexOf('='); q[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1).replace(/\+/g, ' ')); }
    const a = S.auth;
    if (!a || !q.state || q.state !== a.state) return false;
    const end = a.silent ? 'quiet' : true;
    delete S.auth; keep();
    if (!q.code) { if (a.silent) { S.need = true; keep(); } else error = q.error === 'access_denied' ? 'Вхід скасовано.' : `Microsoft не дозволив вхід: ${(q.error_description || q.error || '').slice(0, 200)}`; tell(); return end; }
    const r = await http('POST', LOGIN + 'token', { 'Content-Type': 'application/x-www-form-urlencoded' }, form({ client_id: CLIENT, grant_type: 'authorization_code', code: q.code, redirect_uri: N.redirectUri(), code_verifier: a.verifier, scope: SCOPE }));
    if (r.status !== 200) { error = r.status ? `Вхід не завершено: ${(json(r.body).error_description || String(r.status)).slice(0, 200)}` : 'Немає зв’язку. Увійдіть ще раз.'; tell(); return end; }
    error = ''; granted(json(r.body)); await sync();
    return end;
  }
  /* У браузері вхід діє добу. Поновлюємо його тихо, але не частіше ніж раз на годину і не посеред введення. */
  function renew() {
    if (N.web && S.need && S.key && navigator.onLine && hooks.idle() && Date.now() - (S.tried || 0) > 3600000) signIn(true);
  }

  /* ---------- об'єднання ---------- */
  const TEXT = {
    offline: 'Немає зв’язку. Зміни збережено тут, об’єднаю пізніше.', full: 'В OneDrive закінчилося місце.', server: 'OneDrive не відповідає. Спробую ще раз пізніше.',
    file: 'Файл в OneDrive пошкоджено. Видаліть tysk-data.json з теки «blood pressure app» і об’єднайте знову.', version: 'Файл створила новіша версія. Оновіть застосунок на цьому пристрої.',
  };
  async function pass() {
    let meta = await info(), sent = 0;
    for (let i = 0; i < 6; i++) {
      if (meta && meta.eTag !== etag) {
        const box = await download(meta);
        if (box.salt !== S.salt) { delete S.key; delete S.salt; keep(); return; }
        let remote; try { remote = await unseal(box, S.key); } catch (e) { throw fail('file'); }
        const m = C.syncMerge(hooks.data(), remote);
        if (m.changed && !hooks.merged(m)) throw fail('save');
        etag = meta.eTag; dirty = m.push;
      } else if (!meta) dirty = true;
      if (!dirty) break;
      dirty = false;
      const body = await seal(C.syncPayload(hooks.data()));
      const r = await graph('PUT', FILE + ':/content', Object.assign({ 'Content-Type': 'application/octet-stream' }, meta ? { 'If-Match': meta.eTag } : {}), body);
      if (r.status === 200 || r.status === 201) { etag = json(r.body).eTag || ''; exists = true; sent++; if (!dirty) break; meta = { eTag: etag }; continue; }
      dirty = true;
      /* Другий пристрій записав першим: беремо його версію й повторюємо. */
      if (r.status !== 412 && r.status !== 409 && r.status !== 404) throw fail('server', String(r.status));
      etag = ''; meta = await info();
    }
    if (dirty) throw fail('server');
    S.last = Date.now(); keep();
    return sent;
  }
  async function sync() {
    if (!CLIENT || !S.rt && !S.at || S.need) { tell(); return; }
    if (busy) { again = true; return; }
    const g = gen; busy = true; again = false; clearTimeout(timer); timer = 0; tell();
    try {
      if (S.key) await pass(); else await info();
      if (g === gen) error = '';
    } catch (e) {
      if (g === gen && e.code !== 'stop' && e.code !== 'login' && e.code !== 'save') error = TEXT[e.code] || `Збій об’єднання: ${e.message}`;
    }
    busy = false; tell();
    if (S.need) renew(); else if (again) sync();
  }
  /* Пароль: для нового файла створює шифр, для наявного перевіряє. Повертає текст помилки або ''. */
  async function password(p) {
    try {
      const meta = await info();
      const box = meta && await download(meta), salt = box ? box.salt : b64(random(16)), key = await derive(p, salt);
      if (box) { try { await unseal(box, key); } catch (e) { return 'Пароль не підходить. Введіть той, що задали на іншому пристрої.'; } }
      S.salt = salt; S.key = key; keep(); etag = '';
    } catch (e) { tell(); return e.code === 'login' ? 'Увійдіть в OneDrive ще раз.' : TEXT[e.code] || `Збій: ${e.message}`; }
    await sync(); return '';
  }
  return {
    answer, redirected, sync, password, signIn: () => { error = ''; return signIn(false); }, renew,
    changed() { dirty = true; if (S.key && !S.need) { clearTimeout(timer); timer = setTimeout(sync, 2000); } },
    flush() { if (timer) sync(); },
    signOut() { gen++; S = {}; etag = ''; error = ''; exists = null; clearTimeout(timer); timer = 0; keep(); tell(); },
    state: () => ({ ready: !!CLIENT, can: !!(root().crypto && crypto.subtle), on: !!(S.rt || S.at || S.need), key: !!S.key, need: !!S.need, exists, busy, error, last: S.last || 0, who: S.who || '' }),
  };
  function root() { return typeof self === 'undefined' ? globalThis : self; }
});
