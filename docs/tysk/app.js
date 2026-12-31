/* Інтерфейс журналу тиску. Дані та системні функції Android приходять через міст Native. */
(function () {
  'use strict';
  const C = window.Core;
  const $ = (id) => document.getElementById(id);
  const esc = C.esc;

  /* Поза Android (перегляд у браузері, тести) міст замінює проста заглушка. */
  const N = window.Native || {
    load: () => localStorage.getItem('tysk') || '', save: (s) => { localStorage.setItem('tysk', s); return true; },
    saveFile() {}, shareFile() {}, sharePdf() {}, shareText() {}, openFile() {}, print: () => window.print(), copy() {},
    setKey: () => false, hasKey: () => false, ask() {}, stopAsk() {}, secret: () => '', setSecret() {}, http(id) { setTimeout(() => window.App.http(id, 0, '')); }, openUrl() {}, isDark: () => matchMedia('(prefers-color-scheme: dark)').matches, bars() {}, version: () => 'перегляд',
  };

  let data, loadFailed = false;
  try { const raw = N.load(); data = C.normalize(raw ? JSON.parse(raw) : null); } catch (e) { data = C.emptyData(); loadFailed = true; }

  const ui = { tab: 'journal', period: { kind: '30', from: '', to: '' }, shown: 60, f: { sys: '', dia: '', pulse: '' }, cur: 'sys', fresh: true, tags: new Set(), when: '', edit: null, first: null, asking: false };

  let snap = C.snapshot(data);
  let unsent = false;
  function persist() {
    let ok = false;
    const next = C.touch(data, snap, Date.now());
    /* Тема, дата копії й аналіз ШІ лише для цього пристрою: через них спільний файл не переписуємо. */
    unsent = unsent || next.size !== snap.size || [...next].some(([k, v]) => snap.get(k) !== v);
    snap = next;
    try { ok = N.save(JSON.stringify(data)); } catch (e) { ok = false; }
    if (!ok) ask('Не вдалося зберегти', 'Журнал не записався на пристрій. Перевірте вільне місце й збережіть резервну копію в налаштуваннях.', 'Зрозуміло');
    if (ok && unsent) { unsent = false; cloud.changed(); }
    return ok;
  }

  /* ---------- дати ---------- */
  const fmtDay = new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' });
  const fmtDayY = new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  function dayName(t) {
    const d = C.parse(t), now = new Date();
    const diff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    const s = (d.getFullYear() === now.getFullYear() ? fmtDay : fmtDayY).format(d);
    if (diff === 0) return 'Сьогодні, ' + s;
    if (diff === 1) return 'Учора, ' + s;
    return s[0].toUpperCase() + s.slice(1);
  }
  const plural = (n, a, b, c) => { const x = n % 100, y = n % 10; return `${n} ${x > 10 && x < 15 ? c : y === 1 ? a : y > 1 && y < 5 ? b : c}`; };
  const nReadings = (n) => plural(n, 'вимір', 'виміри', 'вимірів');

  /* ---------- повідомлення ---------- */
  let toastTimer;
  function toast(text, action, fn) {
    const t = $('toast'), b = t.querySelector('button');
    t.querySelector('span').textContent = text;
    b.hidden = !action; b.textContent = action || '';
    b.onclick = () => { t.hidden = true; fn(); };
    t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, action ? 8000 : 4000);
  }
  function ask(title, text, yes, no) {
    const d = $('dlg'), [bNo, bYes] = d.querySelectorAll('button');
    d.querySelector('h2').textContent = title; d.querySelector('p').textContent = text;
    bYes.textContent = yes; bNo.textContent = no || ''; bNo.hidden = !no;
    if (d.open) d.close();
    return new Promise((res) => {
      bYes.onclick = () => { d.onclose = null; d.close(); res(true); };
      bNo.onclick = () => d.close();
      d.onclose = () => res(false);
      d.showModal();
    });
  }

  /* ---------- панель вводу ---------- */
  const ORDER = ['sys', 'dia', 'pulse'];
  const num = (k) => (ui.f[k] === '' ? null : Number(ui.f[k]));
  const values = () => ({ sys: num('sys'), dia: num('dia'), pulse: num('pulse') });

  function drawEntry() {
    const v = values();
    const good = v.sys != null && v.dia != null && !C.validate({ ...v, pulse: null });
    const a = good && ui.first ? C.pairOf(ui.first, v) : v, c = good ? C.classify(a.sys, a.dia) : null;
    $('entry').dataset.c = c ? c.id : 'idle';
    $('entryTitle').textContent = ui.edit ? 'Зміна виміру' : 'Новий вимір';
    for (const b of $('read').children) {
      const k = b.dataset.f, el = b.querySelector('b');
      el.textContent = ui.f[k] || '0';
      el.className = ui.f[k] ? '' : 'empty';
      b.setAttribute('aria-pressed', String(ui.cur === k));
    }
    $('verdict').textContent = !ui.first ? (c ? c.name : 'Введіть показники з тонометра') : c ? `Середнє ${a.sys}/${a.dia}: ${c.name.toLowerCase()}` : 'Перепочиньте хвилину й введіть другий замір';
    $('firstText').textContent = ui.first ? `1-й замір: ${ui.first.sys}/${ui.first.dia}${ui.first.pulse == null ? '' : `, пульс ${ui.first.pulse}`}` : '';
    $('firstText').hidden = !ui.first;
    $('entry').classList.toggle('pair', !!ui.first);
    $('second').hidden = !ui.first && !c;
    $('second').textContent = ui.first ? 'Без другого' : '+ Другий замір';
    $('editbar').hidden = !ui.edit;
    drawWhen();
  }
  function drawWhen() {
    const t = ui.when || C.stamp(new Date());
    $('whenText').textContent = `${dayName(t)}, ${t.slice(11)}`;
    $('whenNow').hidden = !ui.when || !!ui.edit;
    if (document.activeElement !== $('whenInput')) $('whenInput').value = t;
  }
  function drawChips() {
    const names = data.tags.map((t) => t.name);
    for (const n of ui.tags) if (!names.includes(n)) names.push(n);
    $('chips').innerHTML = names.map((n) => `<button data-n="${esc(n)}" aria-pressed="${ui.tags.has(n)}">${esc(n)}</button>`).join('');
  }
  function press(k) {
    const cur = ui.cur;
    if (k === 'clear') { ui.f = { sys: '', dia: '', pulse: '' }; ui.cur = 'sys'; ui.fresh = true; }
    else if (k === 'next') { ui.cur = ORDER[(ORDER.indexOf(cur) + 1) % 3]; ui.fresh = true; }
    else if (k === 'back') {
      if (ui.f[cur] === '' && cur !== 'sys') ui.cur = ORDER[ORDER.indexOf(cur) - 1];
      ui.f[ui.cur] = ui.f[ui.cur].slice(0, -1); ui.fresh = false;
    } else {
      let s = ui.fresh ? '' : ui.f[cur];
      if (s === '' && k === '0') return;
      s = (s + k).slice(0, 3); ui.f[cur] = s; ui.fresh = false;
      /* 1xx і 2xx мають три цифри, решта дві: далі переходимо самі. */
      if (s.length >= ('12'.includes(s[0]) ? 3 : 2) && cur !== 'pulse') { ui.cur = ORDER[ORDER.indexOf(cur) + 1]; ui.fresh = true; }
    }
    drawEntry();
  }
  function resetEntry() {
    ui.f = { sys: '', dia: '', pulse: '' }; ui.cur = 'sys'; ui.fresh = true; ui.tags.clear(); ui.when = ''; ui.edit = null; ui.first = null;
    $('note').value = ''; drawChips(); drawEntry();
  }
  const fill = (v) => { ui.f = { sys: String(v.sys), dia: String(v.dia), pulse: v.pulse == null ? '' : String(v.pulse) }; ui.cur = 'sys'; ui.fresh = true; };
  const crisis = (v) => v.sys >= 180 || v.dia >= 110;
  function warn(v, tags) {
    const active = !C.isRest({ tags }, data.tags), alarm = C.pulseAlarm({ ...v, tags }, data.tags, data.settings.pulse), pulse = alarm && `${PF[alarm][0]}: ${v.pulse}`;
    /* Порада для дуже високого тиску стосується й пульсу, тому повідомлення лише одне. */
    if (crisis(v)) {
      ask('Дуже високий тиск', (active ? 'Після навантаження тиск тимчасово зростає. ' : '') + (pulse ? pulse + '.\n\n' : '') +
        'Посидьте спокійно 5 хвилин і виміряйте ще раз.\n\nЯкщо болить у грудях, важко дихати, раптово ослабла рука чи нога, порушилися мова або зір, з’явився сильний головний біль, телефонуйте 112 (в Україні також 103).\n\nЯкщо скарг немає, але повторний вимір такий самий, зв’яжіться з лікарем сьогодні.', 'Зрозуміло');
    } else if (alarm) ask(pulse, 'Посидьте спокійно 5 хвилин і виміряйте пульс ще раз.\n\nЯкщо болить у грудях, важко дихати або паморочиться в голові, одразу телефонуйте 112 (в Україні також 103).\n\nЯкщо скарг немає, але повторний вимір такий самий, зв’яжіться з лікарем сьогодні.', 'Зрозуміло');
    else return false;
    return true;
  }
  function invalid(v) {
    const bad = C.validate(v);
    if (bad) { ui.cur = bad.field; ui.fresh = true; drawEntry(); toast(bad.text); }
    return !!bad;
  }
  /* Другий замір за бажанням: перший відкладаємо, а поля звільняємо. */
  $('second').onclick = () => {
    if (ui.first) { fill(ui.first); ui.first = null; drawEntry(); return; }
    const v = values();
    if (invalid(v)) return;
    ui.first = v; ui.f = { sys: '', dia: '', pulse: '' }; ui.cur = 'sys'; ui.fresh = true; drawEntry();
    if (!ui.edit) warn(v, [...ui.tags]);
  };
  function saveReading() {
    /* Другий замір почали, але не ввели: записуємо сам перший. */
    const alone = ui.first && !ui.f.sys && !ui.f.dia && !ui.f.pulse, last = alone ? ui.first : values();
    if (invalid(last)) return;
    const two = ui.first && !alone, v = two ? C.pairOf(ui.first, last) : last;
    const now = C.stamp(new Date()), t = ui.when || now;
    if (t > now) { toast('Час виміру ще не настав. Перевірте дату.'); return; }
    const fields = { t, ...v, tags: [...ui.tags], note: $('note').value.trim() };
    const c = C.classify(v.sys, v.dia), editing = ui.edit;
    let undo;
    if (editing) {
      const r = data.readings.find((x) => x.id === editing);
      const old = JSON.parse(JSON.stringify(r));
      const put = (x) => { delete r.m; Object.assign(r, x); };
      put(fields);
      undo = () => put(old);
    } else {
      const r = { id: C.newId(), ...fields };
      data.readings.push(r);
      undo = () => { data.readings = data.readings.filter((x) => x !== r); };
    }
    C.sortReadings(data.readings);
    if (!persist()) return;
    $('note').blur();
    resetEntry(); draw();
    toast(`${editing ? 'Змінено' : 'Збережено'}${two ? ' середнє' : ''}: ${v.sys}/${v.dia}, ${c.name.toLowerCase()}${flag(fields) ? ', ' + PF[flag(fields)][0].toLowerCase() : ''}`, 'Скасувати', () => { undo(); C.sortReadings(data.readings); persist(); draw(); });
    /* Попереджаємо й тоді, коли середнє нижче межі, а останній замір ні. */
    if (!editing && !alone) warn(v, fields.tags) || (two && warn(last, fields.tags));
  }
  function startEdit(id) {
    const r = data.readings.find((x) => x.id === id);
    if (!r) return;
    ui.edit = id; ui.first = r.m ? C.single(r.m[0]) : null; fill(r.m ? C.single(r.m[1]) : r);
    ui.when = r.t; ui.tags = new Set(r.tags); $('note').value = r.note;
    drawChips(); drawEntry(); draw();
    $('entry').scrollIntoView({ block: 'start' });
  }

  $('read').onclick = (e) => { const b = e.target.closest('button'); if (b) { ui.cur = b.dataset.f; ui.fresh = true; drawEntry(); } };
  $('pad').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'save') saveReading(); else press(b.dataset.k); };
  $('chips').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const n = b.dataset.n; if (!ui.tags.delete(n)) ui.tags.add(n); drawChips(); };
  $('whenInput').onclick = (e) => { try { e.target.showPicker(); } catch (_) { /* старіший WebView відкриє сам */ } };
  $('whenInput').onchange = (e) => { if (e.target.value) { ui.when = e.target.value.slice(0, 16); e.target.blur(); drawWhen(); } };
  $('whenNow').onclick = () => { ui.when = ''; drawWhen(); };
  $('cancelEdit').onclick = () => { resetEntry(); draw(); };
  $('deleteReading').onclick = () => {
    removeReading(ui.edit);
  };
  function removeReading(id) {
    const r = data.readings.find((x) => x.id === id);
    if (!r) return;
    data.readings = data.readings.filter((x) => x !== r);
    persist();
    /* Видалення з журналу не чіпає нового виміру, який саме вводять. */
    if (ui.edit === id) resetEntry();
    draw();
    toast(`Видалено ${r.sys}/${r.dia}`, 'Повернути', () => { data.readings.push(r); C.sortReadings(data.readings); persist(); draw(); });
  }
  $('note').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
  addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA/.test(document.activeElement.tagName) || $('dlg').open || $('menu').open || $('cal').open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') { e.preventDefault(); press('back'); }
    else if (e.key === 'Enter' && document.activeElement.tagName !== 'BUTTON') saveReading();
  });

  /* ---------- перегляд ---------- */
  const target = () => C.TARGETS[data.settings.target];
  const current = () => C.inPeriod(data.readings, ui.period, new Date());
  const chip = (r) => `<span class="bp c-${C.classify(r.sys, r.dia).id}">${r.sys}/${r.dia}</span>`;
  const cat = (a) => { const c = C.classify(a.sys, a.dia); return `<span class="cat c-${c.id}"><i class="dot"></i>${c.name}</span>`; };
  const PF = { low: ['Сповільнений пульс', 'Slow pulse'], high: ['Прискорений пульс', 'Fast pulse'] };
  const flag = (r) => C.pulseFlag(r, data.tags, data.settings.pulse);
  const pulseText = (r, i = 0) => (flag(r) ? ' · ' + PF[flag(r)][i] : '');
  const pulseNum = (r, arrow) => (r.pulse == null ? '–' : flag(r) ? `<span class="pf">${r.pulse}${arrow ? (flag(r) === 'low' ? ' ↓' : ' ↑') : ''}</span>` : r.pulse);
  const pair = (a) => (a ? `${a.sys}/${a.dia}` : '–');
  const noneHere = () => data.readings.length
    ? '<div class="empty-state"><h2>За цей період вимірів немає</h2><p>Виберіть довший період угорі.</p></div>'
    : '<div class="empty-state"><h2>Журнал порожній</h2><p>Наберіть верхній тиск, нижній і пульс, за потреби торкніться обставин і натисніть «Зберегти». Дата й час поставляться самі.</p></div>';

  const signed = (n, lang) => (n > 0 ? '+' : n < 0 ? '−' : '') + C.dec(Math.abs(n), lang);
  function bodyLine() {
    const B = C.body(data);
    if (!B.last && !B.height) return '<button class="bodyline" data-a="body"><u>Додати зріст і вагу</u></button>';
    return `<button class="bodyline" data-a="body">${B.last ? `<span>Вага <b>${C.dec(B.last.kg)} кг</b></span>` : '<u>Додати вагу</u>'}${B.bmi ? `<span>ІМТ <b>${C.dec(B.bmi.value)}</b>, ${B.bmi.c.name.toLowerCase()}</span>` : B.height ? '' : '<u>Додати зріст</u>'}</button>`;
  }
  function drawJournal(list) {
    const el = $('t-journal');
    let h = '';
    const need = data.readings.length >= 20 && (!data.lastBackup || C.parse(data.lastBackup) < Date.now() - 30 * 864e5);
    const cl = cloud.state();
    if (cl.need) h += '<div class="banner"><p>Ключ GitHub більше не діє, тому виміри не об’єднуються.</p><button class="btn main" data-a="login">Оновити ключ</button></div>';
    else if (cl.error && cl.key) h += `<div class="banner"><p>${esc(cl.error)}</p><button class="btn" data-a="sync">Спробувати</button></div>`;
    if (need && !cl.last) h += '<div class="banner"><p>Журнал є лише на цьому пристрої. Збережіть резервну копію.</p><button class="btn main" data-a="backup">Зберегти копію</button></div>';
    if (!list.length) { el.innerHTML = h + noneHere() + bodyLine(); return; }
    const s = C.stats(list, data.tags, target());
    h += `<div class="sum"><div><span>Середній тиск у спокої</span><b class="big">${pair(s.avg)}</b>${s.avg ? cat(s.avg) : ''}</div>
      <div><span>Ранок</span><b>${pair(s.morning)}</b></div><div><span>Вечір</span><b>${pair(s.evening)}</b></div>
      <div><span>У межах цілі</span><b>${s.target == null ? '–' : s.target + '%'}</b></div></div>`;
    h += bodyLine();
    if (s.active) h += `<p class="hint">Без урахування: ${nReadings(s.active)} після навантаження, кави чи стресу.</p>`;
    let day = '';
    for (const r of list.slice(0, ui.shown)) {
      const d = r.t.slice(0, 10);
      if (d !== day) { day = d; h += `<p class="day">${esc(dayName(r.t))}</p>`; }
      const c = C.classify(r.sys, r.dia);
      h += `<button class="item${ui.edit === r.id ? ' sel' : ''}" data-id="${esc(r.id)}"><time>${r.t.slice(11)}</time>${chip(r)}<span class="p">${pulseNum(r)}<small>пульс</small></span>
        <span class="d">${c.name}${pulseText(r)}${r.tags.length || r.note || r.m ? `<br><i>${esc([r.m && `Середнє з ${C.pairText(r, ' і ')}`, ...r.tags, r.note].filter(Boolean).join(' · '))}</i>` : ''}</span></button>`;
    }
    if (list.length > ui.shown) h += `<button class="btn more" data-a="more">Показати ще ${Math.min(60, list.length - ui.shown)}</button>`;
    el.innerHTML = h;
  }
  /* Довге натискання на вимір відкриває меню. Рух пальця (прокрутка) його скасовує. */
  const hold = { timer: 0, x: 0, y: 0, el: null, done: false, fresh: false };
  function release() { clearTimeout(hold.timer); hold.timer = 0; if (hold.el) hold.el.classList.remove('hold'); hold.el = null; }
  function openMenu(id) {
    const r = data.readings.find((x) => x.id === id), d = $('menu');
    if (!r || d.open) return;
    hold.done = true; hold.fresh = false; release();
    d.querySelector('h2').textContent = `${r.sys}/${r.dia}${r.pulse == null ? '' : `, пульс ${r.pulse}`}`;
    d.querySelector('p').textContent = `${dayName(r.t)}, ${r.t.slice(11)}`;
    $('menuEdit').onclick = () => { d.close(); startEdit(id); };
    $('menuDel').onclick = () => { d.close(); removeReading(id); };
    d.showModal();
  }
  /* Палець, що відкрив меню, відпускають уже над ним. Цей дотик не має нічого натиснути, тому чекаємо нового. */
  $('menu').addEventListener('pointerdown', () => { hold.fresh = true; }, true);
  $('menu').addEventListener('click', (e) => { if (!hold.fresh && e.detail) { e.stopPropagation(); e.preventDefault(); } }, true);
  $('menu').addEventListener('close', () => { hold.done = false; });
  $('menuClose').onclick = () => $('menu').close();
  $('menu').onclick = (e) => { if (e.target === $('menu')) $('menu').close(); };
  $('t-journal').addEventListener('pointerdown', (e) => {
    release(); hold.done = false;
    const b = e.target.closest('.item');
    if (!b || e.button || !e.isPrimary) return;
    Object.assign(hold, { x: e.clientX, y: e.clientY, el: b }); b.classList.add('hold');
    hold.timer = setTimeout(() => openMenu(b.dataset.id), 500);
  });
  $('t-journal').addEventListener('pointermove', (e) => { if (hold.el && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) release(); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('t-journal').addEventListener(n, release);
  $('t-journal').addEventListener('contextmenu', (e) => { const b = e.target.closest('.item'); if (b) { e.preventDefault(); openMenu(b.dataset.id); } });
  $('t-journal').onclick = (e) => {
    if (hold.done) { hold.done = false; return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.id) startEdit(b.dataset.id);
    else if (b.dataset.a === 'more') { ui.shown += 60; draw(); }
    else if (b.dataset.a === 'backup') backup();
    else if (b.dataset.a === 'body') go('settings');
    else if (b.dataset.a === 'login') { go('settings'); $('cloudText').scrollIntoView({ block: 'center' }); }
    else if (b.dataset.a === 'sync') cloud.sync();
  };

  /* ---------- графіки ---------- */
  function points(list, max) {
    const asc = list.slice().reverse();
    if (asc.length <= max) return { pts: asc.map((r) => ({ ...r, label: r.t })), by: '' };
    const group = (key, by) => {
      const m = new Map(), calm = asc.filter((r) => C.isRest(r, data.tags));
      for (const r of calm.length ? calm : asc) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
      return { pts: [...m.entries()].map(([k, a]) => ({ ...C.average(a), t: k + 'T00:00', count: a.length, active: !calm.length })), by };
    };
    const day = group((r) => r.t.slice(0, 10), 'день');
    if (day.pts.length <= max) return day;
    const week = group((r) => { const d = C.parse(r.t); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return C.stamp(d).slice(0, 10); }, 'тиждень');
    if (week.pts.length <= max) return week;
    return group((r) => r.t.slice(0, 7) + '-01', 'місяць');
  }
  function chart(P, W, kind, lang = 'uk', H = kind === 'bp' ? 300 : 150) {
    const L = 38, Rr = 58, T = 12, B = 24, pts = P.pts, t = target(), lim = data.settings.pulse;
    const vals = kind === 'bp' ? pts.flatMap((p) => [p.sys, p.dia]).concat(t.s, t.d) : pts.map((p) => p.pulse).filter((x) => x != null);
    if (!vals.length) return '';
    if (kind === 'pulse') vals.push(lim.low, lim.high);
    const lo = Math.floor((Math.min(...vals) - 4) / 20) * 20, hi = Math.ceil((Math.max(...vals) + 4) / 20) * 20;
    const slot = Math.min(46, (W - L - Rr) / pts.length), x = (i) => L + slot * (i + 0.5), y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${kind === 'bp' ? 'Графік тиску' : 'Графік пульсу'}">`;
    for (let v = lo, step = ((H - T - B) * 20) / (hi - lo) < 13 ? 40 : 20; v <= hi; v += step) s += `<line class="grid" x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    let last = -99, prev = '';
    const long = pts.length > 1 && C.parse(pts[pts.length - 1].t) - C.parse(pts[0].t) > 300 * 864e5;
    pts.forEach((p, i) => { const d = p.t.slice(0, 10); if (d !== prev && x(i) - last > 50) { s += `<text x="${x(i)}" y="${H - 5}" text-anchor="middle">${long ? d.slice(5, 7) + '.' + d.slice(0, 4) : d.slice(8) + '.' + d.slice(5, 7)}</text>`; last = x(i); } prev = d; });
    if (kind === 'bp') {
      for (const v of [t.s, t.d]) s += `<line class="goal" x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}"/><text class="goalt" x="${W - Rr + 6}" y="${y(v) + 4}">${lang === 'en' ? 'goal' : 'ціль'} ${v}</text>${lang === 'both' ? `<text class="goalt" x="${W - Rr + 6}" y="${y(v) + 18}">goal ${v}</text>` : ''}`;
      /* дві лінії, а колір кожної точки показує категорію виміру */
      const r = Math.max(2.6, Math.min(5.5, slot * 0.42));
      for (const [k, c] of [['sys', 'ls'], ['dia', 'ld']]) {
        s += `<polyline class="${c}" points="${pts.map((p, i) => `${x(i)},${y(p[k])}`).join(' ')}"/>`;
        s += pts.map((p, i) => `<circle class="bd c-${C.classify(p.sys, p.dia).id}" cx="${x(i)}" cy="${y(p[k])}" r="${r}"/>`).join('');
      }
    } else {
      const pp = pts.map((p, i) => [x(i), p.pulse]).filter((p) => p[1] != null);
      s += `<polyline class="pl" points="${pp.map((p) => `${p[0]},${y(p[1])}`).join(' ')}"/>`;
      if (slot >= 9) s += pp.map((p) => `<circle class="pd" cx="${p[0]}" cy="${y(p[1])}" r="5"/>`).join('');
      for (const v of [lim.high, lim.low]) s += `<line class="goal" x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}"/><text class="goalt" x="${W - Rr + 6}" y="${y(v) + 4}">${v}</text>`;
      pts.forEach((p, i) => { if (flag(p)) s += `<circle class="pr" cx="${x(i)}" cy="${y(p.pulse)}" r="6"/>`; });
    }
    return s + `<line class="cur" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/></svg>`;
  }
  let P = null;
  function drawChart(list) {
    const el = $('t-chart');
    if (!list.length) { el.innerHTML = noneHere(); P = null; return; }
    const W = Math.max(300, Math.min(900, el.clientWidth || 700));
    P = points(list, Math.floor((W - 96) / 7)); P.W = W;
    const s = C.stats(list, data.tags, target()), max = Math.max(...s.counts.map((x) => x.n));
    const pulse = chart(P, W, 'pulse');
    const row = (n, a) => `<tr><td>${n}</td><td>${a ? `<span class="cat c-${C.classify(a.sys, a.dia).id}"><i class="dot"></i><b>${pair(a)}</b></span>` : '–'}</td><td>${a && a.pulse != null ? 'пульс ' + a.pulse : ''}</td><td>${a ? nReadings(a.n) : ''}</td></tr>`;
    el.innerHTML = `<p class="ch" style="margin-top:0">Тиск, мм рт. ст.</p>
      <p class="pick" id="pick">Темна лінія: верхній тиск, сіра: нижній. Колір точки: категорія${P.by ? `. Кожна точка: середнє у спокої за ${P.by}` : ''}. Торкніться графіка, щоб побачити числа.</p>
      <div class="chart">${chart(P, W, 'bp')}</div>
      ${pulse ? `<p class="ch">Пульс, уд/хв</p><p class="hint">Пунктир показує межі пульсу у спокої, кільця показують виміри поза ними. Високий пульс після навантаження, кави чи стресу не виділяється.</p><div class="chart">${pulse}</div>` : ''}
      <p class="ch">Скільки вимірів у кожній категорії</p>
      <div class="dist">${s.counts.filter((x) => x.n || x.c.id !== 'low').map(({ c, n }) => `<span>${c.name}</span><div class="c-${c.id}" style="width:${(100 * n) / max}%"></div><b>${n}</b>`).join('')}</div>
      <p class="ch">Середнє у спокої за часом доби</p>
      <table class="legend">${row('Ранок, 4–12', s.morning)}${row('День, 12–18', s.day)}${row('Вечір, 18–4', s.evening)}</table>`;
  }
  function pick(e) {
    const svg = e.target.closest('.chart') && e.target.closest('.chart').querySelector('svg');
    if (!svg || !P) return;
    const b = svg.getBoundingClientRect(), W = P.W, slot = Math.min(46, (W - 96) / P.pts.length);
    const i = Math.max(0, Math.min(P.pts.length - 1, Math.floor((((e.clientX - b.left) * W) / b.width - 38) / slot)));
    const p = P.pts[i], X = 38 + slot * (i + 0.5);
    for (const l of $('t-chart').querySelectorAll('.cur')) { l.setAttribute('x1', X); l.setAttribute('x2', X); l.setAttribute('visibility', 'visible'); }
    const when = P.by ? `Середнє у спокої за ${P.by} від ${C.dmy(p.t)}, ${nReadings(p.count)}` : `${dayName(p.t)}, ${p.t.slice(11)}`;
    $('pick').innerHTML = `<b>${p.sys}/${p.dia}${p.pulse != null ? `, пульс ${p.pulse}` : ''}</b> · ${C.classify(p.sys, p.dia).name}${pulseText(p)}<br>${esc(when)}${p.tags && p.tags.length ? ' · ' + esc(p.tags.join(', ')) : ''}`;
  }
  $('t-chart').addEventListener('pointerdown', pick);
  $('t-chart').addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e); });

  /* ---------- звіт ---------- */
  const spanText = (a, b) => (a === b ? C.dmy(a) : `${C.dmy(a)} – ${C.dmy(b)}`);
  function periodText(list) {
    if (ui.period.kind === 'custom') return spanText(ui.period.from, ui.period.to);
    if (!list.length) return '';
    const a = C.dmy(list[list.length - 1].t), b = C.dmy(list[0].t);
    return a === b ? a : `${a} – ${b}`;
  }
  const BY_EN = { 'день': 'day', 'тиждень': 'week', 'місяць': 'month' };
  function drawReport(list) {
    const has = list.length > 0, S = data.settings, lang = S.reportLang;
    for (const id of ['pdfShare', 'print', 'csvSave', 'csvShare']) $(id).disabled = !has;
    for (const b of $('repLang').children) b.setAttribute('aria-pressed', String(b.dataset.v === lang));
    const el = $('report'), s = C.stats(list, data.tags, target());
    el.lang = lang === 'en' ? 'en' : 'uk';
    if (!has) { el.innerHTML = noneHere(); return; }
    /* line: другий рядок у клітинці чи заголовку; para: окремий абзац кожною мовою */
    const sub = (en) => `<span class="en" lang="en">${en}</span>`;
    const line = (uk, en) => (lang === 'en' ? en : lang === 'uk' || uk === en ? uk : uk + sub(en));
    const para = (uk, en) => (lang !== 'en' ? `<p>${uk}</p>` : '') + (lang !== 'uk' ? `<p${lang === 'both' ? ' class="enp"' : ''} lang="en">${en}</p>` : '');
    const catCell = (r) => { const c = C.classify(r.sys, r.dia); return line(c.name + pulseText(r), c.en + pulseText(r, 1)); };
    const enN = (n) => `${n} reading${n === 1 ? '' : 's'}`;
    const span = (x) => (x ? `${x[0]}–${x[1]}` : '–');
    const avgRow = (uk, en, a, sum) => `<tr${sum ? ' class="whole"' : ''}><td>${line(uk, en)}</td><td>${a ? chip(a) : '–'}</td><td>${a ? pulseNum(a, true) : '–'}</td><td>${a ? catCell(a) : '–'}</td><td>${a ? a.n : 0}</td></tr>`;
    const th = (...a) => `<thead><tr>${a.map((x) => `<th>${x ? line(...x) : ''}</th>`).join('')}</tr></thead>`;
    const tags = (r) => line(esc(r.tags.join('; ')), esc(r.tags.map((n) => C.tagEn(n, data.tags)).join('; ')));
    const RP = points(list, 88), pulseSvg = chart(RP, 700, 'pulse', lang, 104), byUk = RP.by ? `, середнє у спокої за ${RP.by}` : '', byEn = RP.by ? `, average at rest per ${BY_EN[RP.by]}` : '', per = periodText(list), t = target();
    const who = [S.name && esc(S.name), S.year && C.pick(lang, `${esc(S.year)} р. н.`, `born ${esc(S.year)}`)].filter(Boolean).join(', ');
    const scale = (n, g) => C.CLASSES.filter((c) => c.who).map((c) => `${c[n].toLowerCase()} ${c[g]}`).join('; ');
    const lim = `${S.pulse.low}–${S.pulse.high}`, out = list.filter((r) => flag(r) && C.isRest(r, data.tags)).length;
    const today = C.dmy(C.stamp(new Date()));
    const B = C.body(data, list[list.length - 1].t.slice(0, 10), ui.period.kind === 'custom' ? ui.period.to : '');
    const bodyText = (l) => { const u = l !== 'en', n = (x) => C.dec(x, l); return [
      B.height && (u ? `Зріст: ${n(B.height)} см` : `Height: ${n(B.height)} cm`),
      B.last && (u ? `Вага: ${n(B.last.kg)} кг (${C.dmy(B.last.d)})` : `Weight: ${n(B.last.kg)} kg (${C.dmy(B.last.d)})`),
      B.bmi && (u ? `ІМТ: ${n(B.bmi.value)} кг/м², ${B.bmi.c.name.toLowerCase()}` : `BMI: ${n(B.bmi.value)} kg/m², ${B.bmi.c.en.toLowerCase().replace(/ i+$/, (x) => x.toUpperCase())}`),
      B.change && (u ? `Зміна ваги з ${C.dmy(B.change.from)}: ${signed(B.change.kg, l)} кг` : `Weight change since ${C.dmy(B.change.from)}: ${signed(B.change.kg, l)} kg`),
    ].filter(Boolean).join('. ') + '.'; };
    el.innerHTML = `<h1>${line('Щоденник артеріального тиску', 'Blood pressure diary')}</h1>
      ${who ? `<p><b>${who}</b></p>` : ''}
      ${para(`Період: ${per}, ${nReadings(list.length)}. Ціль: ${t.name} мм рт. ст.`, `Period: ${per}, ${enN(list.length)}. Goal: ${t.en} mmHg.`)}
      ${B.height || B.last ? para(bodyText('uk'), bodyText('en')) : ''}
      ${S.health ? `<p>${C.pick(lang, 'Діагнози й ліки', 'Conditions and medication')}: ${esc(S.health)}</p>` : ''}
      <div class="keep"><h2>${line('Середні значення у спокої', 'Averages at rest')}</h2>
      <table class="avg">${th(null, ['Тиск, мм рт. ст.', 'BP, mmHg'], ['Пульс, уд/хв', 'Pulse, bpm'], ['Категорія', 'Category'], ['Вимірів', 'Readings'])}<tbody>
      ${avgRow('Увесь період', 'Whole period', s.avg, true)}${avgRow('Ранок (4–12)', 'Morning (4–12 h)', s.morning)}${avgRow('День (12–18)', 'Afternoon (12–18 h)', s.day)}${avgRow('Вечір (18–4)', 'Evening (18–4 h)', s.evening)}</tbody></table>
      <div class="gap">${para(
        `${s.target == null ? '' : `У межах цілі: ${s.target}% вимірів у спокої. `}Розмах: верхній ${span(s.sys)}, нижній ${span(s.dia)}, пульс ${span(s.pulse)}.${s.pulse ? ` Пульс у спокої поза межами ${lim}: ${nReadings(out)}.` : ''}${s.active ? ` До середнього не входять ${nReadings(s.active)} після навантаження, кави чи стресу.` : ''}`,
        `${s.target == null ? '' : `Within goal: ${s.target}% of readings at rest. `}Range: systolic ${span(s.sys)}, diastolic ${span(s.dia)}, pulse ${span(s.pulse)}.${s.pulse ? ` Resting pulse outside ${lim} bpm: ${enN(out)}.` : ''}${s.active ? ` Averages exclude ${enN(s.active)} taken after exertion, coffee or stress.` : ''}`)}</div></div>
      <div class="keep"><h2>${line(`Графік тиску, мм рт. ст.${byUk}`, `Blood pressure chart, mmHg${byEn}`)}</h2><div class="chart">${chart(RP, 700, 'bp', lang, 192)}</div>
      <p>${lang === 'both' ? 'Темна лінія: верхній тиск / systolic, сіра: нижній / diastolic. Колір точки: категорія / category.' : C.pick(lang, 'Темна лінія: верхній тиск, сіра: нижній. Колір точки: категорія виміру.', 'Dark line: systolic, grey line: diastolic. Dot colour: category of the reading.')}</p></div>
      ${pulseSvg ? `<div class="keep"><h2>${line(`Графік пульсу, уд/хв${byUk}`, `Pulse chart, bpm${byEn}`)}</h2><div class="chart">${pulseSvg}</div>
      ${RP.pts.some(flag) ? `<p>${lang === 'both' ? `Кільце: пульс у спокої поза межами / resting pulse outside ${lim}.` : C.pick(lang, `Кільце: пульс у спокої поза межами ${lim}.`, `Ring: resting pulse outside ${lim} bpm.`)}</p>` : ''}</div>` : ''}
      <h2>${line('Виміри', 'Readings')}</h2>
      <table>${th(['Дата', 'Date'], ['Час', 'Time'], ['Тиск', 'BP'], ['Пульс', 'Pulse'], ['Категорія', 'Category'], ['Обставини, примітка', 'Circumstances, note'])}<tbody>
      ${list.map((r) => `<tr><td>${C.dmy(r.t)}</td><td>${r.t.slice(11)}</td><td>${chip(r)}</td><td>${pulseNum(r, true)}</td><td class="nw">${catCell(r)}</td><td>${tags(r)}${r.note ? `<span class="note-line">${esc(r.note)}</span>` : ''}</td></tr>`).join('')}</tbody></table>
      <div class="foot">${para(
        `Категорії за класифікацією ВООЗ/МТГ: ${scale('name', 'range')}. «Знижений» (нижче 90 або нижче 60) до неї не входить. Домашні вимірювання; висновок робить лікар. Надруковано ${today}.`,
        `Categories follow the WHO/ISH classification: ${scale('en', 'rangeEn')}. “Low” (below 90 or below 60) is not part of it. Home measurements; to be interpreted by a doctor. Printed on ${today}.`)}</div>`;
  }
  $('repLang').onclick = (e) => { const b = e.target.closest('button'); if (b) { data.settings.reportLang = b.dataset.v; persist(); draw(); } };
  const base = () => (data.settings.reportLang === 'en' ? 'Blood_pressure_' : 'Тиск_') + (ui.period.kind === 'custom' ? [...new Set([ui.period.from, ui.period.to])].join('_') : C.stamp(new Date()).slice(0, 10));
  const csv = () => C.toCSV(current(), data.tags, data.settings.reportLang);
  const fname = (ext) => `Тиск_${C.stamp(new Date()).slice(0, 10)}.${ext}`;
  $('print').onclick = () => N.print(base());
  /* Бібліотека PDF і шрифти важать близько 0,6 МБ, тому завантажуємо їх лише коли треба. */
  const script = (src) => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.body.append(s); });
  let pdfReady = null;
  $('pdfShare').onclick = async () => {
    const b = $('pdfShare');
    b.disabled = true; b.textContent = 'Готую PDF…';
    try {
      pdfReady = pdfReady || Promise.all(['lib/jspdf.umd.min.js', 'lib/pdf-fonts.js', 'pdf.js'].map(script));
      await pdfReady;
      await new Promise((r) => setTimeout(r, 30));
      N.sharePdf(base() + '.pdf', window.reportPdf($('report'), base()));
    } catch (e) {
      pdfReady = null; toast('Не вдалося створити PDF. Спробуйте «Друк» і «Зберегти як PDF».');
    }
    b.disabled = !current().length; b.textContent = 'Поділитися звітом';
  };
  $('csvSave').onclick = () => N.saveFile('csv', base() + '.csv', 'text/csv', csv());
  $('csvShare').onclick = () => N.shareFile(base() + '.csv', 'text/csv', csv());

  /* ---------- аналіз ШІ ---------- */
  let stream = null;
  const aiText = (fn) => { const l = current(); return fn(l, data, periodText(l), $('aiQ').value.trim(), new Date()); };
  function drawAi(list) {
    const has = list.length > 0, key = N.hasKey();
    $('aiShare').disabled = $('aiCopy').disabled = !has;
    $('aiAsk').disabled = !has || ui.asking; $('aiAsk').textContent = key ? 'Аналізувати' : 'Додати ключ';
    if (!key) $('aiAsk').disabled = false;
    $('aiStop').hidden = !ui.asking;
    $('aiKeyText').textContent = key
      ? 'Виміри, примітки, вік, зріст, вага і стан здоров’я з налаштувань підуть до Anthropic і можуть зберігатися там до 30 днів. Запит оплачується з вашого рахунку API.'
      : 'Відповідь з’явиться прямо тут. Потрібен власний ключ Claude API з окремою оплатою.';
    $('aiPreview').textContent = has ? aiText(C.buildPrompt) : 'За вибраний період вимірів немає.';
    if (!ui.asking && !stream) drawAnswer(data.ai && data.ai.text, data.ai && `Аналіз від ${C.dmy(data.ai.t)}, ${data.ai.t.slice(11)}`);
  }
  function drawAnswer(text, meta, err) {
    $('aiOut').innerHTML = (meta ? `<p class="meta">${esc(meta)}</p>` : '') + (text ? C.markdown(text) : '') + (err ? `<p class="err">${esc(err)}</p>` : '') +
      (text && !ui.asking ? '<p class="hint">ШІ може помилятися. Рішення про лікування приймайте з лікарем.</p><div class="actions"><button class="btn" id="ansShare">Поділитися відповіддю</button></div>' : '');
    const b = $('ansShare'); if (b) b.onclick = () => N.shareText('Аналіз тиску', text);
  }
  $('aiQ').oninput = () => { const l = current(); if (l.length) $('aiPreview').textContent = aiText(C.buildPrompt); };
  $('aiShare').onclick = () => N.shareText('Аналіз тиску', aiText(C.shareText));
  $('aiCopy').onclick = () => { N.copy(aiText(C.shareText)); toast('Скопійовано. Вставте текст у чат із ШІ.'); };
  $('aiAsk').onclick = () => {
    if (!N.hasKey()) { go('settings'); $('keyForm').scrollIntoView({ block: 'center' }); $('keyInput').focus(); return; }
    ui.asking = true; stream = C.streamReducer();
    drawAi(current()); drawAnswer('', 'Claude аналізує виміри. Це може тривати до хвилини.');
    N.ask(JSON.stringify(C.buildRequest(data.settings.model, aiText(C.buildPrompt))));
  };
  $('aiStop').onclick = () => { N.stopAsk(); finishAi('Аналіз зупинено.'); };
  function finishAi(err) {
    if (!ui.asking) return;
    ui.asking = false;
    const s = stream; stream = null;
    if (s.text && !err) { data.ai = { t: C.stamp(new Date()), text: s.text }; persist(); }
    drawAi(current());
    if (err) drawAnswer(s.text, '', err);
  }
  let paint = 0;
  const onAi = {
    aiData(json) {
      if (!stream) return;
      stream.push(json);
      if (stream.text && !paint) paint = requestAnimationFrame(() => { paint = 0; if (stream) drawAnswer(stream.text, 'Claude відповідає…'); });
    },
    aiError(status, body) { finishAi(C.apiError(status, body)); },
    aiEnd() {
      if (!stream) return;
      const s = stream;
      finishAi(s.error ? C.apiError(s.error === 'overloaded_error' ? 529 : 500, '') : s.stop === 'refusal' ? 'Claude відмовився аналізувати цей запит. Спробуйте прибрати запитання або скористайтеся кнопкою «Поділитися».'
        : !s.done ? 'Зв’язок обірвався, відповідь неповна. Спробуйте ще раз.' : s.stop === 'max_tokens' ? 'Відповідь задовга й обірвалася. Виберіть коротший період.' : !s.text ? 'Claude повернув порожню відповідь. Спробуйте ще раз.' : '');
    },
  };

  /* ---------- налаштування ---------- */
  function drawSettings() {
    const S = data.settings;
    for (const k of ['name', 'year', 'health', 'model']) if (document.activeElement !== $('s-' + k)) $('s-' + k).value = S[k];
    if (document.activeElement !== $('s-height')) $('s-height').value = S.height ? C.dec(S.height) : '';
    for (const k of ['low', 'high']) if (document.activeElement !== $('s-' + k)) $('s-' + k).value = S.pulse[k];
    const B = C.body(data);
    $('bmi').innerHTML = B.bmi ? `ІМТ <b>${C.dec(B.bmi.value)}</b>${B.bmi.c.name}` : B.last ? 'Вкажіть зріст, щоб порахувати ІМТ.' : B.height ? 'Запишіть вагу, щоб порахувати ІМТ.' : '';
    $('s-weights').innerHTML = data.weights.slice(0, 5).map((w) => { const x = C.bmi(S.height, w.kg); return `<div class="tagrow"><span>${C.dmy(w.d)}: ${C.dec(w.kg)} кг${x ? `, ІМТ ${C.dec(x.value)}` : ''}</span><button class="btn danger" data-d="${w.d}">Прибрати</button></div>`; }).join('');
    for (const r of document.getElementsByName('target')) r.checked = r.value === S.target;
    for (const b of $('s-theme').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.theme));
    $('legend').innerHTML = C.CLASSES.map((c) => `<tr class="c-${c.id}"><td><i class="dot"></i></td><td>${c.name}</td><td>${c.range}</td></tr>`).join('');
    $('s-tags').innerHTML = data.tags.map((t, i) => `<div class="tagrow"><span>${esc(t.name)}<small>${esc(C.tagEn(t.name, data.tags))}</small></span><button class="btn" data-i="${i}" data-a="rest">${t.rest ? 'У середньому' : 'Не в середньому'}</button><button class="btn danger" data-i="${i}" data-a="del" aria-label="Прибрати: ${esc(t.name)}">Прибрати</button></div>`).join('');
    const key = N.hasKey();
    $('keyState').textContent = key ? 'Ключ збережено.' : 'Ключа немає. Без нього працює кнопка «Поділитися».';
    $('keyDel').hidden = !key;
    $('backupState').textContent = data.lastBackup ? `Остання копія: ${C.dmy(data.lastBackup)}, ${data.lastBackup.slice(11)}.` : 'Копії ще не було.';
    drawCloud();
    $('ver').textContent = `Тиск, версія ${N.version()}. Застосунок веде журнал і не замінює лікаря.`;
  }
  for (const k of ['name', 'year', 'health', 'model']) $('s-' + k).onchange = (e) => {
    let v = e.target.value.trim();
    if (k === 'year' && v && !/^(19|20)\d\d$/.test(v)) { toast('Рік має складатися з чотирьох цифр'); drawSettings(); e.target.value = data.settings.year; return; }
    if (k === 'model' && !v) v = C.emptyData().settings.model;
    data.settings[k] = v; e.target.value = v; persist();
  };
  $('s-height').onchange = (e) => {
    const t = e.target.value.trim(), v = t ? C.parseBody(t, 'height') : null;
    if (t && !v) { toast('Зріст: очікую від 100 до 230 см'); e.target.value = data.settings.height ? C.dec(data.settings.height) : ''; return; }
    data.settings.height = v; persist(); drawSettings();
  };
  for (const k of ['low', 'high']) $('s-' + k).onchange = (e) => {
    const t = e.target.value.trim(), [a, b] = C.PULSE[k + 'Range'], n = t ? Number(t) : C.PULSE[k];
    if (Number.isInteger(n) && n >= a && n <= b) { data.settings.pulse[k] = n; persist(); } else toast(`Межа пульсу: очікую від ${a} до ${b}`);
    e.target.value = data.settings.pulse[k];
  };
  const addWeight = (w) => { data.weights = data.weights.filter((x) => x.d !== w.d); data.weights.push(w); data.weights.sort((a, b) => (a.d < b.d ? 1 : -1)); };
  $('weightForm').onsubmit = (e) => {
    e.preventDefault();
    const kg = C.parseBody($('weightNew').value, 'kg');
    if (!kg) { toast('Вага: очікую від 30 до 300 кг'); return; }
    addWeight({ d: C.stamp(new Date()).slice(0, 10), kg });
    $('weightNew').value = ''; $('weightNew').blur(); persist(); drawSettings();
    toast(`Записано: ${C.dec(kg)} кг`);
  };
  $('s-weights').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const w = data.weights.find((x) => x.d === b.dataset.d);
    data.weights = data.weights.filter((x) => x !== w); persist(); drawSettings();
    toast(`Прибрано: ${C.dec(w.kg)} кг`, 'Повернути', () => { addWeight(w); persist(); drawSettings(); });
  };
  $('s-target').onchange = (e) => { data.settings.target = e.target.value; persist(); };
  $('s-theme').onclick = (e) => { const b = e.target.closest('button'); if (b) { data.settings.theme = b.dataset.v; persist(); theme(); drawSettings(); } };
  $('s-tags').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const i = +b.dataset.i;
    if (b.dataset.a === 'rest') data.tags[i].rest = !data.tags[i].rest;
    else {
      const [t] = data.tags.splice(i, 1);
      toast(`Прибрано «${t.name}». Старі записи не змінилися.`, 'Повернути', () => { data.tags.splice(i, 0, t); persist(); drawSettings(); drawChips(); });
    }
    persist(); drawSettings(); drawChips();
  };
  $('tagForm').onsubmit = (e) => {
    e.preventDefault();
    const n = $('tagNew').value.trim();
    if (!n) return;
    if (data.tags.some((t) => t.name.toLowerCase() === n.toLowerCase())) { toast('Така обставина вже є'); return; }
    data.tags.push({ name: n, en: $('tagEn').value.trim(), rest: true }); $('tagNew').value = $('tagEn').value = ''; persist(); drawSettings(); drawChips();
  };
  $('keyForm').onsubmit = (e) => {
    e.preventDefault();
    const k = $('keyInput').value.trim();
    if (!/^sk-ant-\S{10,}$/.test(k)) { toast('Ключ має починатися з sk-ant-'); return; }
    if (N.setKey(k)) { $('keyInput').value = ''; $('keyInput').blur(); toast('Ключ збережено'); } else toast('Не вдалося зберегти ключ');
    drawSettings();
  };
  $('keyDel').onclick = () => { N.setKey(''); toast('Ключ видалено'); drawSettings(); };
  function backup() { N.saveFile('backup', fname('json'), 'application/json', JSON.stringify(data, null, 1)); }
  $('backup').onclick = backup;
  $('restore').onclick = () => N.openFile();
  $('wipe').onclick = async () => {
    const n = data.readings.length;
    if (!n) { toast('Журнал уже порожній'); return; }
    if (!(await ask('Видалити всі виміри?', `Буде видалено ${nReadings(n)} й останній аналіз ШІ${cloud.state().key ? ', а також ці виміри на другому пристрої' : ''}. Повернути їх можна буде лише з резервної копії.`, 'Видалити все', 'Залишити'))) return;
    data.readings = []; data.ai = null; persist(); resetEntry(); draw(); toast('Усі виміри видалено');
  };

  /* ---------- об'єднання через GitHub ---------- */
  const cloud = window.Cloud(N, C, {
    data: () => data,
    merged(m) {
      snap = C.snapshot(data);
      let ok = false; try { ok = N.save(JSON.stringify(data)); } catch (e) { ok = false; }
      if (!ok) { ask('Не вдалося зберегти', 'Виміри з іншого пристрою не записалися на пристрій. Перевірте вільне місце.', 'Зрозуміло'); return false; }
      if (ui.edit && !data.readings.some((r) => r.id === ui.edit)) resetEntry();
      drawChips(); draw();
      if (m.readings) toast(`З іншого пристрою: ${plural(m.readings, 'зміна', 'зміни', 'змін')}`);
      return true;
    },
    status() { if (ui.tab === 'settings') drawCloud(); else if (ui.tab === 'journal' && !hold.el) draw(); },
  });
  function drawCloud() {
    const s = cloud.state(), last = s.last ? C.stamp(new Date(s.last)) : '';
    if (N.keyWhere) $('keyWhere').textContent = N.keyWhere;
    $('cloudText').textContent = !s.can ? 'Цей пристрій не вміє шифрувати файл. Оновіть Android System WebView або iOS.'
      : s.need ? 'Ключ GitHub більше не діє. Створіть новий і вставте його тут. Виміри тим часом зберігаються на пристрої.'
      : s.error ? s.error
      : !s.on ? 'Виміри з планшета й iPhone зійдуться в один журнал. Сховище створюють один раз, а ключ потрібен на кожному пристрої.'
      : s.busy ? (s.key ? 'Об’єдную…' : 'Перевіряю сховище…')
      : !s.key ? (s.exists ? 'Введіть пароль, який ви задали на іншому пристрої.' : 'Придумайте пароль. Ним буде зашифровано журнал на GitHub, і його треба буде ввести на другому пристрої. Відновити пароль неможливо, тому запишіть його.')
      : `Об’єднано: ${C.dmy(last)}, ${last.slice(11)}.`;
    $('cloudWho').textContent = s.on && s.who ? s.who : '';
    $('cloudIn').hidden = !s.can || (s.on && !s.need); $('cloudRepo').hidden = s.need;
    if (!s.key || s.need) ui.newPass = false;
    $('cloudForm').hidden = !s.on || s.need || (s.key ? !ui.newPass : s.exists === null);
    $('cloudAgain').hidden = !s.key && !!s.exists;
    $('cloudForm').querySelector('.main').textContent = s.key ? 'Зберегти новий пароль' : 'Увімкнути об’єднання';
    $('cloudNew').hidden = !s.key || s.need; $('cloudNew').textContent = ui.newPass ? 'Не змінювати' : 'Змінити пароль';
    $('cloudNow').hidden = !s.on || s.need || !(s.key || s.error); $('cloudNow').disabled = s.busy;
    $('cloudOff').hidden = !s.on; $('cloudOff').textContent = s.key ? 'Вимкнути' : 'Вийти';
  }
  $('cloudRepo').onclick = () => N.openUrl('https://github.com/new?name=tysk-data&visibility=private');
  $('cloudToken').onclick = () => N.openUrl(`https://github.com/settings/personal-access-tokens/new?name=${N.installHint ? 'tysk-iphone' : 'tysk-tablet'}-${C.stamp(new Date()).slice(0, 16).replace(/\D/g, '')}&expires_in=366&contents=write`);
  $('cloudIn').onsubmit = async (e) => {
    e.preventDefault();
    const a = $('cloudKey'), b = $('cloudIn').querySelector('.main');
    if (!a.value.trim()) { toast('Вставте ключ'); return; }
    b.disabled = true; a.blur(); toast('Перевіряю ключ…');
    const err = await cloud.connect(a.value);
    b.disabled = false; if (err) ask('Не вдалося підключити', err, 'Зрозуміло'); else { a.value = ''; toast('Сховище підключено'); }
    drawCloud();
  };
  $('cloudNow').onclick = () => cloud.sync();
  $('cloudOff').onclick = async () => {
    if (await ask('Вимкнути об’єднання?', 'Виміри залишаться тут і на GitHub. Нові більше не потраплятимуть на інший пристрій.', 'Вимкнути', 'Залишити')) cloud.signOut();
  };
  const showPass = (on) => { $('cloudPass').type = $('cloudPass2').type = on ? 'text' : 'password'; $('cloudShow').textContent = on ? 'Сховати пароль' : 'Показати пароль'; $('cloudShow').setAttribute('aria-pressed', String(on)); };
  $('cloudShow').onclick = () => showPass($('cloudPass').type === 'password');
  $('cloudNew').onclick = () => { ui.newPass = !ui.newPass; $('cloudPass').value = $('cloudPass2').value = ''; showPass(false); drawCloud(); if (ui.newPass) $('cloudPass').focus(); };
  $('cloudForm').onsubmit = async (e) => {
    e.preventDefault();
    const a = $('cloudPass'), b = $('cloudPass2'), go = $('cloudForm').querySelector('.main'), fresh = cloud.state().key;
    if (a.value.length < 8) { toast('Пароль має бути не коротшим за 8 знаків'); return; }
    if (!$('cloudAgain').hidden && a.value !== b.value) { toast('Паролі не збігаються'); return; }
    go.disabled = true; a.blur(); b.blur(); toast(fresh ? 'Змінюю пароль…' : 'Перевіряю пароль…');
    const err = await (fresh ? cloud.change(a.value) : cloud.password(a.value));
    go.disabled = false;
    if (err) ask(fresh ? 'Пароль не змінено' : 'Не вдалося ввімкнути', err, 'Зрозуміло'); else { a.value = b.value = ''; showPass(false); ui.newPass = false; toast(fresh ? 'Пароль змінено. Введіть його на іншому пристрої.' : 'Об’єднання ввімкнено'); }
    drawCloud();
  };

  function theme() {
    const t = data.settings.theme, dark = t === 'dark' || (t === 'auto' && N.isDark());
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    N.bars(dark);
  }

  /* ---------- навігація ---------- */
  function draw() {
    const list = current();
    for (const b of $('tabs').children) { const on = b.dataset.t === ui.tab; b.setAttribute('aria-selected', String(on)); $('t-' + b.dataset.t).hidden = !on; }
    $('period').hidden = ui.tab === 'settings';
    for (const b of $('period').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.p === ui.period.kind));
    const rep = ui.tab === 'report', P = ui.period;
    $('periodT').hidden = !rep; $('period').querySelector('[data-p=all]').textContent = rep ? 'Увесь період' : 'Усе';
    $('period').querySelector('.pick span').textContent = P.kind === 'custom' ? spanText(P.from, P.to) : rep ? 'Вибрати дати' : 'Дати';
    ({ journal: drawJournal, chart: drawChart, report: drawReport, ai: drawAi, settings: drawSettings })[ui.tab](list);
  }
  /* На вузькому екрані гортається вся сторінка, на широкому лише панель. */
  function go(tab) { ui.tab = tab; draw(); $('panel').scrollTop = 0; const top = document.querySelector('.view').offsetTop; if (scrollY > top) scrollTo(0, top); }
  $('tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.t); };
  const pickDates = window.Calendar($('cal'));
  $('period').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const all = data.readings, now = C.stamp(new Date()).slice(0, 10);
    if (b.dataset.p === 'custom') {
      const own = ui.period.kind === 'custom', x = await pickDates({
        lang: 'uk', text: { title: ui.tab === 'report' ? 'Період звіту' : 'Вибрати дати', from: 'Від', to: 'До', prev: 'Попередній місяць', next: 'Наступний місяць', month: 'Увесь місяць', ok: 'Показати', cancel: 'Скасувати' },
        date: C.dmy, count: (from, to) => nReadings(C.inPeriod(all, { kind: 'custom', from, to }).length), days: new Set(all.map((r) => r.t.slice(0, 10))),
        min: all.length ? all[all.length - 1].t.slice(0, 10) : now, last: all.length ? all[0].t.slice(0, 10) : now, today: now, from: own ? ui.period.from : '', to: own ? ui.period.to : '',
      });
      if (!x) return;
      ui.period = { kind: 'custom', ...x };
    } else ui.period = { kind: b.dataset.p, from: '', to: '' };
    ui.shown = 60; draw();
  };

  /* Виклики з Android */
  window.App = {
    ...onAi,
    http: cloud.answer,
    offer: (title, text, fn) => ask(title, text, 'Поділитися', 'Закрити').then((y) => { if (y) fn(); }),
    saved(kind, ok) {
      if (!ok) { toast('Файл не збережено'); return; }
      if (kind === 'backup') { data.lastBackup = C.stamp(new Date()); persist(); draw(); }
      toast('Файл збережено');
    },
    async opened(text) {
      let raw;
      try { raw = JSON.parse(text); } catch (e) { raw = null; }
      if (!raw || !Array.isArray(raw.readings)) { toast('Це не резервна копія журналу'); return; }
      const n = C.merge(data, raw); persist(); drawChips(); draw();
      toast(n ? `Додано ${nReadings(n)}` : 'Нових вимірів у копії немає');
    },
    message: (t) => toast(t),
    themeChanged: theme,
    /* true, якщо «Назад» оброблено всередині */
    back() {
      if ($('dlg').open) { $('dlg').close(); return true; }
      if ($('cal').open) { $('cal').close(); return true; }
      if ($('menu').open) { $('menu').close(); return true; }
      if (ui.edit) { resetEntry(); draw(); return true; }
      if (ui.tab !== 'journal') { go('journal'); return true; }
      return false;
    },
  };

  let minute = '', rw = 0;
  setInterval(() => { const m = C.stamp(new Date()); if (m !== minute) { minute = m; drawWhen(); } }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cloud.flush(); return; } drawWhen(); if (ui.tab === 'journal') draw(); cloud.sync(); });
  addEventListener('online', () => cloud.sync());
  setInterval(() => { if (!document.hidden) cloud.sync(); }, 300000);
  addEventListener('resize', () => { if (innerWidth !== rw) { rw = innerWidth; if (ui.tab === 'chart') draw(); } });

  theme(); drawChips(); drawEntry(); draw();
  if (loadFailed) ask('Журнал не прочитано', 'Файл журналу пошкоджено. Відновіть виміри з резервної копії в налаштуваннях.', 'Зрозуміло');
  else if (N.installHint && N.installHint()) ask('Додайте «Тиск» на початковий екран', 'У Safari натисніть «Поділитися», потім «На початковий екран» («Add to Home Screen»), і відкривайте застосунок звідти.\n\nУ вкладці Safari виміри можуть зникнути, а в застосунок з екрана вони не перейдуть.', 'Зрозуміло');
  cloud.sync();
})();
