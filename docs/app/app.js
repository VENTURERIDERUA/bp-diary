/* Interface of the diary. Storage and Android functions come through the Native bridge. */
(function () {
  'use strict';
  const C = window.Core, esc = C.esc;
  const $ = (id) => document.getElementById(id);

  /* Outside Android (preview in a browser) a stub replaces the bridge. */
  const N = window.Native || {
    load: () => localStorage.getItem('bp') || '', save: (s) => { localStorage.setItem('bp', s); return true; },
    saveFile() {}, shareFile() {}, sharePdf() {}, openFile() {}, print: () => window.print(), isDark: () => matchMedia('(prefers-color-scheme: dark)').matches, bars() {}, version: () => 'preview',
  };

  let data, broken = false;
  try { const raw = N.load(); data = C.normalize(raw ? JSON.parse(raw) : null); } catch (e) { data = C.emptyData(); broken = true; }
  const ui = { tab: 'journal', period: { kind: '30', from: '', to: '' }, shown: 60, f: { sys: '', dia: '', pulse: '' }, cur: 'sys', fresh: true, tags: new Set(), when: '', edit: null };

  /* ---------- language ---------- */
  let L, T;
  const repLangs = () => { const a = data.settings.rep1 || L.code, b = data.settings.rep2; return [C.lang(a), b && b !== a ? C.lang(b) : null]; };
  function applyLang() {
    const s = data.settings.lang;
    L = C.lang(s === 'auto' ? C.detect(navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]) : s); T = L.T;
    const h = document.documentElement;
    h.lang = L.code; h.dir = L.dir; document.title = T.app;
    for (const e of document.querySelectorAll('[data-i]')) e.textContent = L.fill(T[e.dataset.i], T);
    for (const e of document.querySelectorAll('[data-ia]')) e.setAttribute('aria-label', T[e.dataset.ia]);
    for (const e of document.querySelectorAll('[data-ip]')) { e.placeholder = T[e.dataset.ip]; e.setAttribute('aria-label', T[e.dataset.ip]); }
    $('l-height').textContent = `${T.height}, ${L.cm}`; $('l-weight').textContent = `${T.weightNow}, ${L.kg}`; $('l-low').textContent = `${T.pBelow}, ${T.bpm}`; $('l-high').textContent = `${T.pAbove}, ${T.bpm}`;
    const opts = (first) => first + C.LANGS.map((x) => `<option value="${x[0]}">${x[1]}</option>`).join('');
    $('s-lang').innerHTML = opts(`<option value="auto">${esc(T.auto)}</option>`); $('s-lang').value = s;
    $('rep1').innerHTML = opts(''); $('rep2').innerHTML = opts(`<option value="">${esc(T.none)}</option>`);
  }

  function persist() {
    let ok = false;
    try { ok = N.save(JSON.stringify(data)); } catch (e) { ok = false; }
    if (!ok) ask(T.failT, T.failX, T.ok);
    return ok;
  }

  function dayName(t) {
    const d = C.parse(t), now = new Date();
    const diff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    const s = (d.getFullYear() === now.getFullYear() ? L.long : L.longY)(t), comma = L.code === 'ar' ? '، ' : L.code === 'zh' || L.code === 'ja' ? ' ' : ', ';
    if (diff === 0) return T.today + comma + s;
    if (diff === 1) return T.yesterday + comma + s;
    return s[0].toUpperCase() + s.slice(1);
  }

  /* ---------- messages ---------- */
  let toastTimer;
  function toast(text, action, fn) {
    const t = $('toast'), b = t.querySelector('button');
    t.querySelector('span').textContent = text;
    b.hidden = !action; b.textContent = action || '';
    b.onclick = () => { t.hidden = true; fn(); };
    t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, action ? 8000 : 4500);
  }
  function ask(title, text, yes, no) {
    const d = $('dlg'), bs = d.querySelectorAll('button'), bNo = bs[0], bYes = bs[1];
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

  /* ---------- entry ---------- */
  const ORDER = ['sys', 'dia', 'pulse'];
  const num = (k) => (ui.f[k] === '' ? null : Number(ui.f[k]));
  const values = () => ({ sys: num('sys'), dia: num('dia'), pulse: num('pulse') });
  function drawEntry() {
    const v = values(), c = v.sys != null && v.dia != null && !C.validate({ sys: v.sys, dia: v.dia }) ? C.classify(v.sys, v.dia) : null;
    $('entry').dataset.c = c || 'idle';
    $('entryTitle').textContent = ui.edit ? T.edit : T.new;
    for (const b of $('read').children) {
      const k = b.dataset.f, el = b.querySelector('b');
      el.textContent = ui.f[k] || '0';
      el.className = ui.f[k] ? '' : 'empty';
      b.setAttribute('aria-pressed', String(ui.cur === k));
    }
    $('verdict').textContent = c ? T[c] : T.enter;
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
    $('chips').innerHTML = names.map((n) => `<button data-n="${esc(n)}" aria-pressed="${ui.tags.has(n)}">${esc(L.tag(n))}</button>`).join('');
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
      /* 1xx and 2xx have three digits, others two: then move on by itself. */
      if (s.length >= ('12'.includes(s[0]) ? 3 : 2) && cur !== 'pulse') { ui.cur = ORDER[ORDER.indexOf(cur) + 1]; ui.fresh = true; }
    }
    drawEntry();
  }
  function resetEntry() {
    ui.f = { sys: '', dia: '', pulse: '' }; ui.cur = 'sys'; ui.fresh = true; ui.tags.clear(); ui.when = ''; ui.edit = null;
    $('note').value = ''; drawChips(); drawEntry();
  }
  const limits = (name, a) => toast(L.pair(name, L.range(a[0], a[1])));
  function saveReading() {
    const v = values(), bad = C.validate(v);
    if (bad) { ui.cur = bad.field; ui.fresh = true; drawEntry(); if (bad.order) toast(T.eOrder); else limits(T[bad.field], C.LIMITS[bad.field]); return; }
    const now = C.stamp(new Date()), t = ui.when || now;
    if (t > now) { toast(T.eFuture); return; }
    const fields = { t, sys: v.sys, dia: v.dia, pulse: v.pulse, tags: Array.from(ui.tags), note: $('note').value.trim() }, editing = ui.edit;
    let undo;
    if (editing) {
      const r = data.readings.find((x) => x.id === editing), old = JSON.parse(JSON.stringify(r));
      Object.assign(r, fields);
      undo = () => Object.assign(r, old);
    } else {
      const r = Object.assign({ id: C.newId() }, fields);
      data.readings.push(r);
      undo = () => { data.readings = data.readings.filter((x) => x !== r); };
    }
    C.sortReadings(data.readings);
    if (!persist()) return;
    $('note').blur();
    resetEntry(); draw();
    toast(`${L.pair(editing ? T.changed : T.saved, `${v.sys}/${v.dia}`)} · ${T[C.classify(v.sys, v.dia)]}${pulseText(fields, L)}`, T.undo, () => { undo(); C.sortReadings(data.readings); persist(); draw(); });
    if (editing) return;
    const alarm = C.pulseAlarm(fields, data.tags, data.settings.pulse), pulse = alarm && `${T[PF[alarm]]}: ${v.pulse}`;
    /* The advice for very high pressure covers the pulse too, so there is only one message. */
    if (v.sys >= 180 || v.dia >= 110) ask(T.highT, (C.isRest(fields, data.tags) ? '' : T.highA + '\n\n') + (pulse ? pulse + '\n\n' : '') + T.highX, T.ok);
    else if (alarm) ask(pulse, T.pX, T.ok);
  }
  function startEdit(id) {
    const r = data.readings.find((x) => x.id === id);
    if (!r) return;
    ui.edit = id; ui.f = { sys: String(r.sys), dia: String(r.dia), pulse: r.pulse == null ? '' : String(r.pulse) };
    ui.cur = 'sys'; ui.fresh = true; ui.when = r.t; ui.tags = new Set(r.tags); $('note').value = r.note;
    drawChips(); drawEntry(); draw();
    $('entry').scrollIntoView();
  }
  const on = (id, fn) => { $(id).onclick = (e) => { const b = e.target.closest('button'); if (b) fn(b); }; };
  on('read', (b) => { ui.cur = b.dataset.f; ui.fresh = true; drawEntry(); });
  on('pad', (b) => { if (b.id === 'save') saveReading(); else press(b.dataset.k); });
  on('chips', (b) => { const n = b.dataset.n, x = $('chips').scrollLeft; if (!ui.tags.delete(n)) ui.tags.add(n); drawChips(); $('chips').scrollLeft = x; });
  $('whenInput').onclick = (e) => { try { e.target.showPicker(); } catch (_) { /* older WebViews open it themselves */ } };
  $('whenInput').onchange = (e) => { if (e.target.value) { ui.when = e.target.value.slice(0, 16); e.target.blur(); drawWhen(); } };
  $('whenNow').onclick = () => { ui.when = ''; drawWhen(); };
  $('cancelEdit').onclick = () => { resetEntry(); draw(); };
  $('deleteReading').onclick = () => {
    const r = data.readings.find((x) => x.id === ui.edit);
    data.readings = data.readings.filter((x) => x !== r);
    persist(); resetEntry(); draw();
    toast(L.pair(T.deleted, `${r.sys}/${r.dia}`), T.undo, () => { data.readings.push(r); C.sortReadings(data.readings); persist(); draw(); });
  };
  $('note').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
  addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || $('dlg').open || $('cal').open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') { e.preventDefault(); press('back'); }
    else if (e.key === 'Enter' && document.activeElement.tagName !== 'BUTTON') saveReading();
  });

  /* ---------- diary ---------- */
  const target = () => C.TARGETS[data.settings.target];
  const current = () => C.inPeriod(data.readings, ui.period, new Date());
  const chip = (r) => `<span class="bp c-${C.classify(r.sys, r.dia)}">${r.sys}/${r.dia}</span>`;
  const PF = { low: 'pLow', high: 'pHigh' };
  const flag = (r) => C.pulseFlag(r, data.tags, data.settings.pulse);
  const pulseText = (r, A) => (flag(r) ? ' · ' + A.T[PF[flag(r)]] : '');
  const pulseNum = (r, arrow) => (r.pulse == null ? '–' : flag(r) ? `<span class="pf">${r.pulse}${arrow ? (flag(r) === 'low' ? ' ↓' : ' ↑') : ''}</span>` : r.pulse);
  const pulseRange = (A) => A.range(data.settings.pulse.low, data.settings.pulse.high);
  const pair = (a) => (a ? `${a.sys}/${a.dia}` : '–');
  const cat = (a, text) => `<span class="cat c-${C.classify(a.sys, a.dia)}"><i class="dot"></i>${text || T[C.classify(a.sys, a.dia)]}</span>`;
  const noneHere = () => { const x = data.readings.length ? [T.noneT, T.noneX] : [T.emptyT, T.emptyX]; return `<div class="empty-state"><h2>${x[0]}</h2><p>${x[1]}</p></div>`; };
  function bodyLine() {
    const B = C.body(data);
    if (!B.last) return `<button class="bodyline" data-a="body"><u>${T.addBody}</u></button>`;
    return `<button class="bodyline" data-a="body"><span>${T.weight} <b>${L.num(B.last.kg)} ${L.kg}</b></span>${B.bmi ? `<span>${T.bmi} <b>${L.num(B.bmi.value)}</b> · ${T[B.bmi.key]}</span>` : `<u>${T.addBody}</u>`}</button>`;
  }
  function drawJournal(list) {
    const el = $('t-journal');
    let h = '';
    if (data.readings.length >= 20 && (!data.lastBackup || C.parse(data.lastBackup) < Date.now() - 30 * 864e5)) h += `<div class="banner"><p>${T.banner}</p><button class="btn main" data-a="backup">${T.backup}</button></div>`;
    if (!list.length) { el.innerHTML = h + noneHere() + bodyLine(); return; }
    const s = C.stats(list, data.tags, target());
    h += `<div class="sum"><div><span>${T.avg}</span><b class="big">${pair(s.avg)}</b>${s.avg ? cat(s.avg) : ''}</div>
      <div><span>${T.morning}</span><b>${pair(s.morning)}</b></div><div><span>${T.evening}</span><b>${pair(s.evening)}</b></div>
      <div><span>${T.inGoal}</span><b>${s.target == null ? '–' : s.target + '%'}</b></div></div>` + bodyLine();
    if (s.active) h += `<p class="hint">${L.fill(T.excl, { n: s.active })}</p>`;
    let day = '';
    for (const r of list.slice(0, ui.shown)) {
      const d = r.t.slice(0, 10);
      if (d !== day) { day = d; h += `<p class="day">${esc(dayName(r.t))}</p>`; }
      const more = r.tags.map(L.tag).concat(r.note || []).map((x) => `<bdi>${esc(x)}</bdi>`).join(' · ');
      h += `<button class="item${ui.edit === r.id ? ' sel' : ''}" data-id="${esc(r.id)}"><span class="line"><time>${r.t.slice(11)}</time>${chip(r)}<span class="p">${pulseNum(r)}<small>${T.pulse}</small></span>
        <span class="d">${T[C.classify(r.sys, r.dia)]}${pulseText(r, L)}${more ? `<br><i>${more}</i>` : ''}</span></span></button>`;
    }
    if (list.length > ui.shown) h += `<button class="btn more" data-a="more">${T.more}</button>`;
    el.innerHTML = h;
  }
  on('t-journal', (b) => {
    if (b.dataset.id) startEdit(b.dataset.id);
    else if (b.dataset.a === 'more') { ui.shown += 60; draw(); }
    else if (b.dataset.a === 'backup') backup();
    else if (b.dataset.a === 'body') { go('settings'); $('bodyH').scrollIntoView(); }
  });

  /* ---------- charts ---------- */
  function points(list, max) {
    const asc = list.slice().reverse();
    if (asc.length <= max) return { pts: asc, by: '' };
    const group = (key, by) => {
      const m = new Map(), calm = asc.filter((r) => C.isRest(r, data.tags));
      for (const r of calm.length ? calm : asc) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
      return { pts: Array.from(m).map((x) => Object.assign(C.average(x[1]), { t: x[0] + 'T00:00', active: !calm.length })), by };
    };
    const day = group((r) => r.t.slice(0, 10), 'avgDay');
    if (day.pts.length <= max) return day;
    const week = group((r) => { const d = C.parse(r.t); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return C.stamp(d).slice(0, 10); }, 'avgWeek');
    return week.pts.length <= max ? week : group((r) => r.t.slice(0, 7) + '-01', 'avgMonth');
  }
  const PL = 38, PR = 40;
  function chart(P, W, kind, A) {
    const H = kind === 'bp' ? 300 : 150, top = 12, B = 24, pts = P.pts, t = target(), lim = data.settings.pulse, lines = kind === 'bp' ? [t.s, t.d] : [lim.high, lim.low], vals = [];
    for (const p of pts) { if (kind === 'bp') vals.push(p.sys, p.dia); else if (p.pulse != null) vals.push(p.pulse); }
    if (!vals.length) return '';
    vals.push(lines[0], lines[1]);
    const lo = Math.floor((Math.min.apply(null, vals) - 4) / 20) * 20, hi = Math.ceil((Math.max.apply(null, vals) + 4) / 20) * 20;
    const slot = Math.min(46, (W - PL - PR) / pts.length), x = (i) => PL + slot * (i + 0.5), y = (v) => top + ((hi - v) / (hi - lo)) * (H - top - B);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(kind === 'bp' ? A.T.bp : A.T.pulse)}">`;
    for (let v = lo; v <= hi; v += 20) s += `<line class="grid" x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    let last = -99, prev = '';
    const long = pts.length > 1 && C.parse(pts[pts.length - 1].t) - C.parse(pts[0].t) > 300 * 864e5;
    pts.forEach((p, i) => { const d = p.t.slice(0, 10); if (d !== prev && x(i) - last > (long ? 72 : 56) && x(i) < W - 24) { s += `<text x="${x(i)}" y="${H - 5}" text-anchor="middle">${esc((long ? A.month : A.short)(p.t))}</text>`; last = x(i); } prev = d; });
    if (kind === 'bp') {
      const w = Math.max(3, Math.min(12, slot * 0.55));
      pts.forEach((p, i) => { s += `<rect class="c-${C.classify(p.sys, p.dia)}" x="${x(i) - w / 2}" y="${y(p.sys)}" width="${w}" height="${y(p.dia) - y(p.sys)}" rx="${Math.min(4, w / 2)}"/>`; });
    } else {
      const pp = pts.map((p, i) => [x(i), p.pulse]).filter((p) => p[1] != null);
      s += `<polyline class="pl" points="${pp.map((p) => `${p[0]},${y(p[1])}`).join(' ')}"/>`;
      if (slot >= 9) s += pp.map((p) => `<circle class="pd" cx="${p[0]}" cy="${y(p[1])}" r="5"/>`).join('');
    }
    for (const v of lines) s += `<line class="goal" x1="${PL}" x2="${W - PR}" y1="${y(v)}" y2="${y(v)}"/><text class="goalt" x="${W - PR + 6}" y="${y(v) + 4}">${v}</text>`;
    if (kind === 'pulse') pts.forEach((p, i) => { if (flag(p)) s += `<circle class="pr" cx="${x(i)}" cy="${y(p.pulse)}" r="6"/>`; });
    return s + `<line class="cur" x1="0" x2="0" y1="${top}" y2="${H - B}" visibility="hidden"/></svg>`;
  }
  const HOURS = [['morning', '4', '12'], ['day', '12', '18'], ['evening', '18', '4']];
  let P = null;
  function drawChart(list) {
    const el = $('t-chart');
    if (!list.length) { el.innerHTML = noneHere(); P = null; return; }
    const W = Math.max(280, Math.min(900, el.clientWidth || 700));
    P = points(list, Math.floor((W - PL - PR) / 7)); P.W = W;
    const s = C.stats(list, data.tags, target()), max = Math.max.apply(null, s.counts.map((x) => x.n)), pulse = chart(P, W, 'pulse', L);
    el.innerHTML = `<p class="ch first">${T.bp}, ${T.mm}</p><p class="pick" id="pick">${T.bars} ${P.by ? T[P.by] + ' ' : ''}${T.dash}</p>
      <div class="chart">${chart(P, W, 'bp', L)}</div>${pulse ? `<p class="ch">${T.pulse}, ${T.bpm}</p><p class="hint">${T.pHint}</p><div class="chart">${pulse}</div>` : ''}
      <p class="ch">${T.counts}</p>
      <div class="dist">${s.counts.filter((x) => x.n || x.id !== 'low').map((x) => `<span>${T[x.id]}</span><div><i class="c-${x.id}" style="width:${(100 * x.n) / max}%"></i></div><b>${x.n}</b>`).join('')}</div>
      <p class="ch">${T.byTime}</p>
      <table class="legend">${HOURS.map((h) => { const a = s[h[0]]; return `<tr><td>${T[h[0]]}<small>${L.range(h[1], h[2])}</small></td><td>${a ? cat(a, `<b>${pair(a)}</b>`) : '–'}</td><td>${a && a.pulse != null ? `${T.pulse} ${a.pulse}` : ''}</td></tr>`; }).join('')}</table>`;
  }
  const weekEnd = (t) => { const d = C.parse(t); d.setDate(d.getDate() + 6); return C.stamp(d); };
  function pick(e) {
    const box = e.target.closest('.chart'), svg = box && box.querySelector('svg');
    if (!svg || !P) return;
    const b = svg.getBoundingClientRect(), W = P.W, slot = Math.min(46, (W - PL - PR) / P.pts.length);
    const i = Math.max(0, Math.min(P.pts.length - 1, Math.floor((((e.clientX - b.left) * W) / b.width - PL) / slot))), p = P.pts[i], X = PL + slot * (i + 0.5);
    for (const l of $('t-chart').querySelectorAll('.cur')) { l.setAttribute('x1', X); l.setAttribute('x2', X); l.setAttribute('visibility', 'visible'); }
    const when = P.by ? `${T.avg}, ${P.by === 'avgMonth' ? L.month(p.t) : P.by === 'avgWeek' ? `${L.date(p.t)} – ${L.date(weekEnd(p.t))}` : L.date(p.t)} · ${L.pair(T.readings, p.n)}` : `${dayName(p.t)}, ${p.t.slice(11)}`;
    $('pick').innerHTML = `<b>${pair(p)}${p.pulse != null ? ` · ${T.pulse} ${p.pulse}` : ''}</b> · ${T[C.classify(p.sys, p.dia)]}${pulseText(p, L)}<br>${esc(when)}${p.tags && p.tags.length ? ' · ' + esc(p.tags.map(L.tag).join(', ')) : ''}`;
  }
  $('t-chart').addEventListener('pointerdown', pick);
  $('t-chart').addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e); });

  /* ---------- report ---------- */
  const spanText = (X, a, b) => (X.date(a) === X.date(b) ? X.date(a) : `${X.date(a)} – ${X.date(b)}`);
  function drawReport(list) {
    const has = list.length > 0, S = data.settings, two = repLangs(), A = two[0], B = two[1], el = $('report');
    for (const id of ['pdfShare', 'print', 'csvSave', 'csvShare']) $(id).disabled = !has;
    $('rep1').value = A.code; $('rep2').value = B ? B.code : '';
    for (const o of $('rep2').options) o.disabled = o.value === A.code;
    el.lang = A.code; el.dir = A.dir;
    if (!has) { el.lang = L.code; el.dir = L.dir; el.innerHTML = noneHere(); return; }
    /* line: second language below in the same cell; para: its own paragraph */
    const line = (f) => { const a = f(A), b = B && f(B); return b && a !== b ? `${a}<span class="l2" lang="${B.code}" dir="${B.dir}">${b}</span>` : a; };
    const para = (f) => { const a = f(A), b = B && f(B); return `<p>${a}</p>${b && a !== b ? `<p class="l2" lang="${B.code}" dir="${B.dir}">${b}</p>` : ''}`; };
    const dot = (a) => a.filter(Boolean).join(' · ');
    const first = list[list.length - 1].t, lastT = list[0].t, t = target(), s = C.stats(list, data.tags, t), RP = points(list, 88);
    const P = ui.period, per = (X) => (P.kind === 'custom' ? spanText(X, P.from, P.to) : spanText(X, first, lastT)), now = C.stamp(new Date());
    const W = C.body(data, first.slice(0, 10), ui.period.kind === 'custom' ? ui.period.to : '');
    const catCell = (r) => line((X) => X.T[C.classify(r.sys, r.dia)] + pulseText(r, X)), th = (a) => `<thead><tr>${a.map((f) => `<th>${f ? line(f) : ''}</th>`).join('')}</tr></thead>`;
    const avgRow = (f, a) => `<tr><td>${line(f)}</td><td>${a ? chip(a) : '–'}</td><td>${a ? pulseNum(a, true) : '–'}</td><td>${a ? catCell(a) : '–'}</td><td>${a ? a.n : 0}</td></tr>`;
    const span = (X, k) => s[k] && `${X.T[k]} ${X.range(s[k][0], s[k][1])}`;
    el.innerHTML = `<h1>${line((X) => X.T.app)}</h1>
      ${S.name ? `<p dir="auto"><b>${esc(S.name)}</b></p>` : ''}${S.year ? para((X) => X.pair(X.T.born, esc(S.year))) : ''}
      ${para((X) => dot([X.pair(X.T.period, per(X)), X.pair(X.T.readings, list.length), X.pair(X.T.goalT, `${X.T[t.key]} ${X.T.mm}`)]))}
      ${W.height || W.last ? para((X) => dot([W.height && X.pair(X.T.height, `${X.num(W.height)} ${X.cm}`), W.last && X.pair(X.T.weight, `${X.num(W.last.kg)} ${X.kg} (${X.date(W.last.d)})`), W.bmi && X.pair(X.T.bmi, `${X.num(W.bmi.value)} ${X.kgm2} (${X.T[W.bmi.key]})`), W.change && X.pair(X.fill(X.T.change, { d: X.date(W.change.from) }), `${X.signed(W.change.kg)} ${X.kg}`)])) : ''}
      ${S.health ? para((X) => X.pair(X.T.health, '')) + `<p dir="auto">${esc(S.health)}</p>` : ''}
      <div class="keep"><h2>${line((X) => X.T.avg)}</h2>
      <table>${th([null, (X) => `${X.T.bp}, ${X.T.mm}`, (X) => `${X.T.pulse}, ${X.T.bpm}`, (X) => X.T.cat, (X) => X.T.readings])}<tbody>
      ${avgRow((X) => X.T.whole, s.avg)}${HOURS.map((h) => avgRow((X) => `${X.T[h[0]]} (${X.range(h[1], h[2])})`, s[h[0]])).join('')}</tbody></table>
      <div class="gap">${para((X) => dot([s.target != null && X.pair(X.T.inGoal, s.target + '%'), X.pair(X.T.range, [span(X, 'sys'), span(X, 'dia'), span(X, 'pulse')].filter(Boolean).join(', '))]))}${s.pulse || s.active ? para((X) => dot([s.pulse && X.fill(X.T.pOut, { r: pulseRange(X), n: list.filter((r) => flag(r) && C.isRest(r, data.tags)).length }), s.active && X.fill(X.T.excl, { n: s.active })])) : ''}</div></div>
      <div class="keep"><h2>${line((X) => X.T.trend)}</h2><div class="chart">${chart(RP, 700, 'bp', A)}</div>${para((X) => (RP.by ? X.T[RP.by] + ' ' : '') + X.T.dash)}</div>
      <h2>${line((X) => X.T.readings)}</h2>
      <table>${th([(X) => X.T.date, (X) => X.T.time, (X) => X.T.bp, (X) => X.T.pulse, (X) => X.T.cat, (X) => X.T.circ])}<tbody>
      ${list.map((r) => `<tr><td class="nw">${A.date(r.t)}</td><td>${r.t.slice(11)}</td><td>${chip(r)}</td><td>${pulseNum(r, true)}</td><td>${catCell(r)}</td><td>${r.tags.length ? line((X) => esc(r.tags.map(X.tag).join('; '))) : ''}${r.note ? `<span class="note-line" dir="auto">${esc(r.note)}</span>` : ''}</td></tr>`).join('')}</tbody></table>
      <div class="foot">${para((X) => X.fill(X.T.foot, X.T))}<p dir="ltr">${C.CLASSES.map((c) => `${c.sys} / ${c.dia}`).slice(1).join(' · ')}</p>${para((X) => X.pair(X.T.made, X.date(now)))}</div>`;
  }
  $('rep1').onchange = (e) => { const S = data.settings; S.rep1 = e.target.value; if (S.rep2 === S.rep1) S.rep2 = ''; persist(); draw(); };
  $('rep2').onchange = (e) => { data.settings.rep2 = e.target.value; persist(); draw(); };
  const base = (kind) => { const p = ui.period, d = C.stamp(new Date()).slice(0, 10); return `${kind || 'blood-pressure'}_${kind || p.kind !== 'custom' ? d : p.from === p.to ? p.from : `${p.from}_${p.to}`}`; };
  const csv = () => { const x = repLangs(); return C.toCSV(current(), x[0], x[1]); };
  $('print').onclick = () => N.print(base());
  /* The PDF library is large, so it is loaded only when needed. */
  const script = (src) => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.body.appendChild(s); });
  let pdfReady = null;
  $('pdfShare').onclick = async () => {
    const b = $('pdfShare');
    b.disabled = true; b.textContent = T.making;
    try {
      pdfReady = pdfReady || Promise.all(['lib/jspdf.js', 'lib/pdf-fonts.js', 'pdf.js'].map(script));
      await pdfReady;
      await new Promise((r) => setTimeout(r, 30));
      N.sharePdf(base() + '.pdf', window.reportPdf($('report'), repLangs()[0].T.app), T.share);
    } catch (e) {
      console.warn('PDF', e && (e.stack || e.type));
      pdfReady = null; toast(T.pdfFail);
    }
    b.disabled = !current().length; b.textContent = T.share;
  };
  $('csvSave').onclick = () => N.saveFile('csv', base() + '.csv', 'text/csv', csv());
  $('csvShare').onclick = () => N.shareFile(base() + '.csv', 'text/csv', csv(), T.csvShare);

  /* ---------- settings ---------- */
  function drawSettings() {
    const S = data.settings, set = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
    for (const k of ['name', 'year', 'health']) set('s-' + k, S[k]);
    set('s-height', S.height ? L.num(S.height) : '');
    for (const k of ['low', 'high']) set('s-' + k, S.pulse[k]);
    const B = C.body(data);
    $('bmi').innerHTML = B.bmi ? `${T.bmi} <b>${L.num(B.bmi.value)}</b> ${T[B.bmi.key]}` : '';
    $('s-weights').innerHTML = data.weights.slice(0, 5).map((w) => { const x = C.bmi(S.height, w.kg); return `<div class="tagrow"><span>${L.pair(L.date(w.d), `${L.num(w.kg)} ${L.kg}`)}${x ? ` · ${T.bmi} ${L.num(x.value)}` : ''}</span><button class="btn danger" data-d="${w.d}">${T.remove}</button></div>`; }).join('');
    for (const r of document.getElementsByName('target')) r.checked = r.value === S.target;
    for (const b of $('s-theme').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.theme));
    $('legend').innerHTML = `<tr><th></th><th></th><th>${T.sys}</th><th>${T.dia}</th></tr>` + C.CLASSES.map((c) => `<tr class="c-${c.id}"><td><i class="dot"></i></td><td>${T[c.id]}</td><td><bdi dir="ltr">${c.sys}</bdi></td><td><bdi dir="ltr">${c.dia}</bdi></td></tr>`).join('');
    $('s-tags').innerHTML = data.tags.map((t, i) => `<div class="tagrow"><span>${esc(L.tag(t.name))}</span><button class="btn" data-row="${i}" data-a="rest">${t.rest ? T.inAvg : T.notAvg}</button><button class="btn danger" data-row="${i}" data-a="del" aria-label="${esc(T.remove)}: ${esc(L.tag(t.name))}">${T.remove}</button></div>`).join('');
    $('backupState').textContent = data.lastBackup ? L.pair(T.lastB, `${L.date(data.lastBackup)}, ${data.lastBackup.slice(11)}`) : T.never;
    $('ver').textContent = `${T.app} ${N.version()}`;
  }
  $('s-lang').onchange = (e) => { data.settings.lang = e.target.value; e.target.blur(); persist(); applyLang(); drawChips(); drawEntry(); draw(); };
  for (const k of ['name', 'year', 'health']) $('s-' + k).onchange = (e) => {
    const v = e.target.value.trim();
    if (k === 'year' && v && !/^(19|20)\d\d$/.test(v)) { limits(T.born, [1900, new Date().getFullYear()]); e.target.value = data.settings.year; return; }
    data.settings[k] = v; e.target.value = v; persist();
  };
  $('s-height').onchange = (e) => {
    const t = e.target.value.trim(), v = t ? C.parseBody(t, 'height') : null;
    if (t && !v) { limits(`${T.height}, ${L.cm}`, C.BODY.height); e.target.value = data.settings.height ? L.num(data.settings.height) : ''; return; }
    data.settings.height = v; persist(); drawSettings();
  };
  for (const k of ['low', 'high']) $('s-' + k).onchange = (e) => {
    const t = e.target.value.trim(), r = C.PULSE[k + 'Range'], n = t ? Number(t) : C.PULSE[k];
    if (Number.isInteger(n) && n >= r[0] && n <= r[1]) { data.settings.pulse[k] = n; persist(); } else limits($('l-' + k).textContent, r);
    e.target.value = data.settings.pulse[k];
  };
  const addWeight = (w) => { data.weights = data.weights.filter((x) => x.d !== w.d); data.weights.push(w); data.weights.sort((a, b) => (a.d < b.d ? 1 : -1)); };
  $('weightForm').onsubmit = (e) => {
    e.preventDefault();
    const kg = C.parseBody($('weightNew').value, 'kg');
    if (!kg) { limits(`${T.weight}, ${L.kg}`, C.BODY.kg); return; }
    addWeight({ d: C.stamp(new Date()).slice(0, 10), kg });
    $('weightNew').value = ''; $('weightNew').blur(); persist(); drawSettings();
    toast(L.pair(T.saved, `${L.num(kg)} ${L.kg}`));
  };
  on('s-weights', (b) => {
    const w = data.weights.find((x) => x.d === b.dataset.d);
    data.weights = data.weights.filter((x) => x !== w); persist(); drawSettings();
    toast(L.pair(T.deleted, `${L.num(w.kg)} ${L.kg}`), T.undo, () => { addWeight(w); persist(); drawSettings(); });
  });
  $('s-target').onchange = (e) => { data.settings.target = e.target.value; persist(); };
  on('s-theme', (b) => { data.settings.theme = b.dataset.v; persist(); theme(); drawSettings(); });
  on('s-tags', (b) => {
    const i = +b.dataset.row;
    if (b.dataset.a === 'rest') data.tags[i].rest = !data.tags[i].rest;
    else {
      const t = data.tags.splice(i, 1)[0];
      toast(L.pair(T.deleted, L.tag(t.name)), T.undo, () => { data.tags.splice(i, 0, t); persist(); drawSettings(); drawChips(); });
    }
    persist(); drawSettings(); drawChips();
  });
  $('tagForm').onsubmit = (e) => {
    e.preventDefault();
    const n = $('tagNew').value.trim().replace(/^#+/, '');
    if (!n) return;
    if (data.tags.some((t) => L.tag(t.name).toLowerCase() === n.toLowerCase())) { toast(T.tagExists); return; }
    data.tags.push({ name: n, rest: true }); $('tagNew').value = ''; persist(); drawSettings(); drawChips();
  };
  function backup() { N.saveFile('backup', base('blood-pressure-backup') + '.json', 'application/json', JSON.stringify(data, null, 1)); }
  $('backup').onclick = backup;
  $('restore').onclick = () => N.openFile();
  $('wipe').onclick = async () => {
    if (!data.readings.length || !(await ask(T.wipeT, `${L.pair(T.readings, data.readings.length)}\n${T.wipeX}`, T.wipeY, T.keep))) return;
    data.readings = []; persist(); resetEntry(); draw(); toast(T.deleted);
  };
  function theme() {
    const t = data.settings.theme, dark = t === 'dark' || (t === 'auto' && N.isDark());
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    N.bars(dark);
  }

  /* ---------- navigation ---------- */
  function draw() {
    const list = current();
    for (const b of $('tabs').children) { const is = b.dataset.t === ui.tab; b.setAttribute('aria-selected', String(is)); $('t-' + b.dataset.t).hidden = !is; }
    $('period').hidden = ui.tab === 'settings';
    for (const b of $('period').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.p === ui.period.kind));
    const rep = ui.tab === 'report', P = ui.period;
    $('periodT').hidden = !rep; $('period').querySelector('[data-p=all]').textContent = rep ? T.whole : T.all;
    $('period').querySelector('.pick span').textContent = P.kind === 'custom' ? spanText(L, P.from, P.to) : rep ? T.pickDates : T.dates;
    ({ journal: drawJournal, chart: drawChart, report: drawReport, settings: drawSettings })[ui.tab](list);
  }
  function go(tab) {
    ui.tab = tab; draw(); $('panel').scrollTop = 0;
    /* On phones the tabs are below the keypad: bring the chosen one up. */
    if (innerWidth < 960) $('tabs').parentNode.scrollIntoView();
  }
  on('tabs', (b) => go(b.dataset.t));
  const pickDates = window.Calendar($('cal'));
  on('period', (b) => {
    const all = data.readings, now = C.stamp(new Date()).slice(0, 10), own = ui.period.kind === 'custom', set = (p) => { ui.period = p; ui.shown = 60; draw(); };
    if (b.dataset.p !== 'custom') { set({ kind: b.dataset.p, from: '', to: '' }); return; }
    pickDates({
      lang: L.code, text: { title: ui.tab === 'report' ? T.repPeriod : T.pickDates, from: T.from, to: T.to, prev: T.calPrev, next: T.calNext, month: T.calMonth, ok: T.show, cancel: T.cancel },
      date: L.date, count: (from, to) => L.pair(T.readings, C.inPeriod(all, { kind: 'custom', from, to }).length), days: new Set(all.map((r) => r.t.slice(0, 10))),
      min: all.length ? all[all.length - 1].t.slice(0, 10) : now, last: all.length ? all[0].t.slice(0, 10) : now, today: now, from: own ? ui.period.from : '', to: own ? ui.period.to : '',
    }).then((x) => { if (x) set({ kind: 'custom', from: x.from, to: x.to }); });
  });

  /* Calls from Android */
  window.App = {
    saved(kind, ok) {
      if (ok && kind === 'backup') { data.lastBackup = C.stamp(new Date()); persist(); draw(); }
      toast(ok ? T.fileSaved : T.fileNot);
    },
    opened(text) {
      let raw;
      try { raw = JSON.parse(text); } catch (e) { raw = null; }
      if (!raw || !Array.isArray(raw.readings)) { toast(T.notBackup); return; }
      const n = C.merge(data, raw); persist(); drawChips(); draw(); toast(L.fill(T.added, { n }));
    },
    fail: (key) => toast(T[key]),
    /* Only the web version: one more tap before sharing (texts in web/strings.js) */
    offer: (key, fn) => ask(T[key + 'T'], T[key + 'X'], T.ok, T.cancel).then((yes) => { if (yes) fn(); }),
    themeChanged: theme,
    /* true if Back was handled inside */
    back() {
      if ($('dlg').open) { $('dlg').close(); return true; }
      if ($('cal').open) { $('cal').close(); return true; }
      if (ui.edit) { resetEntry(); draw(); return true; }
      if (ui.tab !== 'journal') { go('journal'); scrollTo(0, 0); return true; }
      return false;
    },
  };

  /* Before Chrome 84 "gap" does not work in flex rows; the style sheet then uses margins. */
  const probe = document.createElement('div');
  probe.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute';
  probe.appendChild(document.createElement('i')); probe.appendChild(document.createElement('i')); document.body.appendChild(probe);
  if (probe.scrollHeight !== 1) document.documentElement.classList.add('nogap');
  probe.remove();

  let minute = '', rw = innerWidth;
  setInterval(() => { const m = C.stamp(new Date()); if (m !== minute) { minute = m; drawWhen(); } }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { drawWhen(); if (ui.tab === 'journal') draw(); } });
  addEventListener('resize', () => { if (innerWidth !== rw) { rw = innerWidth; if (ui.tab === 'chart') draw(); } });
  addEventListener('languagechange', () => { if (data.settings.lang === 'auto') { applyLang(); drawChips(); drawEntry(); draw(); } });

  applyLang(); theme(); drawChips(); drawEntry(); draw();
  if (broken) ask(T.app, T.broken, T.ok);
  else if (N.installHint && N.installHint()) ask(T.homeT, T.homeX, T.ok);
})();
