/* Об'єднання журналів через закритий репозиторій GitHub. Файл шифрується на пристрої, тому GitHub бачить лише його розмір і час.
   Мережа й сховище таємниць приходять через міст N, однаковий для Android і вебверсії. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make; else root.Cloud = make; })(this, function (N, C, hooks) {
  'use strict';
  const API = 'https://api.github.com/', REPO = 'tysk-data', FILE = 'tysk-data.json';
  const ITER = 600000;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const env = typeof self === 'undefined' ? globalThis : self;

  /* S: { token, repo, salt, key, last, need }. Пароль не зберігаємо, лише ключ із нього. */
  let S = {}, busy = false, again = false, dirty = true, seen = '', error = '', exists = null, timer = 0, gen = 0;
  try { S = JSON.parse(N.secret() || '{}') || {}; } catch (e) { S = {}; }
  const keep = () => N.setSecret(Object.keys(S).length ? JSON.stringify(S) : '');
  const tell = () => hooks.status();

  /* ---------- байти й шифр ---------- */
  const b64 = (buf) => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); return btoa(s); };
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  async function derive(pass, salt) {
    const k = await crypto.subtle.importKey('raw', enc.encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: ITER }, k, 256));
  }
  const aes = (key) => crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
  /* Стискаємо до шифрування: зашифроване вже не стискається, а сховище пам'ятає кожну версію файла. */
  const pipe = (data, t) => new Response(new Blob([data]).stream().pipeThrough(t)).arrayBuffer();
  async function seal(obj) {
    const iv = random(12), data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(S.key), await pipe(enc.encode(JSON.stringify(obj)), new CompressionStream('gzip')));
    return JSON.stringify({ app: 'tysk', v: 2, kdf: 'PBKDF2-SHA256', iter: ITER, salt: S.salt, iv: b64(iv), data: b64(data) });
  }
  /* Хибний пароль видно лише з розшифрування. Збій далі має іншу причину, тому й назву іншу. */
  async function unseal(box, key) {
    let raw; try { raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(box.iv) }, await aes(key), bytes(box.data)); } catch (e) { throw fail('pass'); }
    try { return JSON.parse(dec.decode(await pipe(raw, new DecompressionStream('gzip')))); } catch (e) { throw fail('unpack', e.message || e.name); }
  }

  /* ---------- мережа ---------- */
  const fail = (code, text) => Object.assign(new Error(text || code), { code });
  const waiting = new Map(); let seq = 0;
  const http = (method, url, headers, body) => new Promise((ok) => { const id = ++seq; waiting.set(id, ok); N.http(id, method, url, JSON.stringify(headers), body || ''); });
  function answer(id, status, body) { const f = waiting.get(id); waiting.delete(id); if (f) f({ status, body }); }
  const json = (s) => { try { return JSON.parse(s); } catch (e) { return {}; } };
  async function api(token, method, path, body, raw) {
    const g = gen, r = await http(method, API + path, { Authorization: 'Bearer ' + token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }, body);
    if (g !== gen) throw fail('stop');
    if (!r.status) throw fail('offline');
    if (r.status === 401) throw fail('login');
    if (r.status === 429 || r.status >= 500 || (r.status === 403 && /rate limit/i.test(r.body))) throw fail('server', String(r.status));
    if (r.status === 403) throw fail('rights');
    return r;
  }
  /* Перелік файлів дає sha і тоді, коли сам файл більший за мегабайт. 404 означає порожнє сховище або що ключ його не бачить. */
  async function info(token, repo) {
    const r = await api(token || S.token, 'GET', `repos/${repo || S.repo}/contents`), list = r.status === 200 ? json(r.body) : [];
    if (r.status !== 200 && r.status !== 404) throw fail('server', String(r.status));
    if (r.status === 404 && (await api(token || S.token, 'GET', 'repos/' + (repo || S.repo))).status !== 200) throw fail('repo');
    const f = Array.isArray(list) && list.find((x) => x.name === FILE && x.type === 'file');
    exists = !!f; return f ? f.sha : '';
  }
  async function download(sha) {
    const r = await api(S.token, 'GET', `repos/${S.repo}/git/blobs/${sha}`, '', true);
    if (r.status !== 200) throw fail('server', String(r.status));
    const box = json(r.body);
    if (box.app !== 'tysk' || !box.data || !box.iv || !box.salt) throw fail('file');
    if (box.v !== 2 || box.iter !== ITER) throw fail('version');
    return box;
  }

  const TEXT = {
    offline: 'Немає зв’язку. Зміни збережено тут, об’єднаю пізніше.', server: 'GitHub не відповідає. Спробую ще раз пізніше.',
    login: 'Ключ не діє або його строк минув. Створіть новий.', rights: 'Ключ не дозволяє записувати. Створіть новий із дозволом Contents: Read and write.',
    repo: `Ключ не бачить сховища ${REPO}. Перевірте, що воно створене і вибране в ключі.`,
    pass: 'Пароль не підходить. Введіть той, що задали на іншому пристрої.',
    file: `Файл у сховищі пошкоджено. Видаліть ${FILE} на GitHub і об’єднайте знову.`, version: 'Файл створила інша версія. Оновіть застосунок на обох пристроях.',
  };
  const say = (e) => TEXT[e.code] || (e.code === 'unpack' && `Пароль правильний, але журнал не розпакувався: ${e.message}`) || `Збій об’єднання: ${e.message}`;

  /* Ключ доступу. Повертає текст помилки або ''. Відкрите сховище не приймаємо. */
  async function connect(raw) {
    const token = raw.trim();
    if (!/^(github_pat_|ghp_)\w{20,}$/.test(token)) return 'Ключ має починатися з github_pat_. Скопіюйте його повністю.';
    try {
      const u = json((await api(token, 'GET', 'user')).body); if (!/^[\w-]+$/.test(u.login || '')) throw fail('login');
      const repo = `${u.login}/${REPO}`, r = await api(token, 'GET', 'repos/' + repo);
      if (r.status !== 200) throw fail(r.status === 404 ? 'repo' : 'server', String(r.status));
      if (json(r.body).private !== true) return `Сховище ${REPO} відкрите для всіх. Зробіть його закритим (Private) і спробуйте ще раз.`;
      await info(token, repo);
      S.token = token; S.repo = repo; delete S.need; keep(); error = ''; seen = ''; dirty = true;
    } catch (e) { return e.code === 'stop' ? '' : say(e); }
    tell(); if (S.key) await sync(); return '';
  }

  /* ---------- об'єднання ---------- */
  async function pass() {
    let sha = await info();
    for (let i = 0; i < 6; i++) {
      if (sha && sha !== seen) {
        const box = await download(sha);
        if (box.salt !== S.salt) { delete S.key; delete S.salt; keep(); return; }
        let remote; try { remote = await unseal(box, S.key); } catch (e) { throw e.code === 'pass' ? fail('file') : e; }
        const m = C.syncMerge(hooks.data(), remote);
        if (m.changed && !hooks.merged(m)) throw fail('save');
        seen = sha; dirty = m.push;
      } else if (!sha) dirty = true;
      if (!dirty) break;
      dirty = false;
      const body = { message: 'Журнал', content: btoa(await seal(C.syncPayload(hooks.data()))) }; if (sha) body.sha = sha;
      let r; try { r = await api(S.token, 'PUT', `repos/${S.repo}/contents/${FILE}`, JSON.stringify(body)); } catch (e) { dirty = true; throw e; }
      if (r.status === 200 || r.status === 201) { sha = seen = (json(r.body).content || {}).sha || ''; exists = true; if (!dirty) break; continue; }
      dirty = true;
      /* Другий пристрій записав першим: беремо його версію й повторюємо. */
      if (r.status !== 409 && r.status !== 422) throw fail(r.status === 404 ? 'rights' : 'server', String(r.status));
      await new Promise((ok) => setTimeout(ok, 300 * (i + 1)));
      sha = await info();
    }
    if (dirty) throw fail('server');
    S.last = Date.now(); keep();
  }
  async function sync() {
    if (!S.token || S.need) { tell(); return; }
    if (busy) { again = true; return; }
    const g = gen; busy = true; again = false; clearTimeout(timer); timer = 0; tell();
    try {
      if (S.key) await pass(); else await info();
      if (g === gen) error = '';
    } catch (e) {
      if (g === gen && e.code === 'login') { S.need = true; keep(); } else if (g === gen && e.code !== 'stop' && e.code !== 'save') error = say(e);
    }
    busy = false; tell();
    if (again) sync();
  }
  /* Пароль: для нового файла створює шифр, для наявного перевіряє. Повертає текст помилки або ''. */
  async function password(p) {
    try {
      const sha = await info(), box = sha && await download(sha), salt = box ? box.salt : b64(random(16)), key = await derive(p, salt);
      if (box) await unseal(box, key);
      S.salt = salt; S.key = key; keep(); seen = ''; dirty = true;
    } catch (e) { tell(); return say(e); }
    await sync(); return '';
  }
  /* Новий пароль із пристрою, який уже об'єднано. Інші пристрої побачать нову сіль і запитають його. */
  const idle = async () => { while (busy) await new Promise((ok) => setTimeout(ok, 50)); };
  async function change(p) {
    const g = gen; await idle(); await sync(); await idle();
    if (g !== gen) return '';
    if (!S.key || S.need || error) return error || (S.need ? TEXT.login : 'Спершу введіть чинний пароль.');
    const old = { salt: S.salt, key: S.key }, salt = b64(random(16)), key = await derive(p, salt);
    await idle(); if (g !== gen) return '';
    S.salt = salt; S.key = key; dirty = true; keep(); await sync(); await idle();
    if (g !== gen) return '';
    if (S.key === key && !dirty && !error && !S.need) return '';
    /* Не записалося: лишаємо старий пароль, щоб пристрої не розійшлися. */
    S.salt = old.salt; S.key = old.key; seen = ''; dirty = true; keep(); tell(); return `Пароль не змінено. ${error || (S.need ? TEXT.login : 'Спробуйте ще раз.')}`;
  }
  return {
    answer, sync, password, change, connect,
    changed() { dirty = true; if (S.key && !S.need) { clearTimeout(timer); timer = setTimeout(sync, 2000); } },
    flush() { if (timer) sync(); },
    signOut() { gen++; S = {}; seen = ''; error = ''; exists = null; clearTimeout(timer); timer = 0; keep(); tell(); },
    state: () => ({ can: !!(env.crypto && env.crypto.subtle && env.CompressionStream), on: !!S.token, key: !!S.key, need: !!S.need, exists, busy, error, last: S.last || 0, who: S.repo || '' }),
  };
});
