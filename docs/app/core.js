/* Blood pressure diary logic without any interface. Runs in the app and in Node (tests).
   The syntax stays within what Chrome 57 understands, because old devices keep old WebViews. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make;
  else root.Core = make(root.I18N);
})(typeof self !== 'undefined' ? self : this, function (I18N) {
  'use strict';

  const LANGS = [['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['pl', 'Polski'], ['ro', 'Română'], ['uk', 'Українська'], ['ru', 'Русский'], ['tr', 'Türkçe'], ['ar', 'العربية'], ['hi', 'हिन्दी'], ['id', 'Bahasa Indonesia'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어']];
  const isLang = (l) => typeof l === 'string' && LANGS.some((x) => x[0] === l);
  const RTL = ['ar'];
  /* First device language that we have; "in" is the old Android code for Indonesian. */
  function detect(list) {
    for (const x of list || []) {
      let l = String(x).toLowerCase().split(/[-_]/)[0];
      if (l === 'in') l = 'id';
      if (l === 'mo') l = 'ro';
      if (isLang(l)) return l;
    }
    return 'en';
  }

  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const parse = (t) => {
    const [d, h] = t.split('T');
    const [y, m, day] = d.split('-').map(Number);
    const [hh, mm] = (h || '00:00').split(':').map(Number);
    return new Date(y, m - 1, day, hh, mm);
  };

  /* Texts plus date and number formats of one language. Western digits and the Gregorian calendar everywhere. */
  const cache = {};
  function lang(code) {
    if (cache[code]) return cache[code];
    const T = I18N[code], loc = (code === 'en' ? 'en-GB' : code) + '-u-ca-gregory-nu-latn', en = code === 'en';
    const f = (o) => { const x = new Intl.DateTimeFormat(loc, o); return (t) => x.format(parse(t)).replace(/[\u200e\u200f]/g, ''); };
    /* English dates get the month as a word: 03/04 means different days in London and New York. */
    const m = en ? 'short' : '2-digit', d = en ? 'numeric' : '2-digit', rtl = RTL.includes(code);
    const nf = new Intl.NumberFormat(loc, { maximumFractionDigits: 1 }), cyr = code === 'uk' || code === 'ru';
    const L = {
      code, T, rtl, dir: rtl ? 'rtl' : 'ltr', cm: cyr ? 'см' : rtl ? 'سم' : 'cm', kg: cyr ? 'кг' : rtl ? 'كغ' : 'kg', kgm2: cyr ? 'кг/м²' : rtl ? 'كغ/م²' : 'kg/m²',
      date: f({ day: d, month: m, year: 'numeric' }), short: f({ day: d, month: m }), month: f({ month: m, year: 'numeric' }),
      long: f({ weekday: 'long', day: 'numeric', month: 'long' }), longY: f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      num: (n) => nf.format(n), signed: (n) => { const s = (n > 0 ? '+' : n < 0 ? '−' : '') + nf.format(Math.abs(n)); return rtl ? `\u2066${s}\u2069` : s; },
      /* Right-to-left text would swap the ends of a range, so it is isolated. */
      range: (a, b) => (rtl ? `\u2066${a}–${b}\u2069` : `${a}–${b}`),
      pair: (k, v) => k + (code === 'fr' ? '\u00a0: ' : code === 'zh' || code === 'ja' ? '：' : ': ') + v,
      fill: (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]),
      tag: (x) => (x[0] === '#' && T.t[x.slice(1)]) || x,
    };
    return (cache[code] = L);
  }

  /* WHO/ISH classification (1999, confirmed 2003). The higher of the two categories counts.
     "Low" (<90 or <60) is not part of it; it is the usual clinical limit. */
  const CLASSES = [
    { id: 'low', sys: '<90', dia: '<60' },
    { id: 'opt', sys: '<120', dia: '<80' },
    { id: 'norm', sys: '120–129', dia: '80–84', s: 120, d: 80 },
    { id: 'high', sys: '130–139', dia: '85–89', s: 130, d: 85 },
    { id: 'g1', sys: '140–159', dia: '90–99', s: 140, d: 90 },
    { id: 'g2', sys: '160–179', dia: '100–109', s: 160, d: 100 },
    { id: 'g3', sys: '≥180', dia: '≥110', s: 180, d: 110 },
  ];
  function classify(sys, dia) {
    let hit = 'opt';
    for (const c of CLASSES) if (c.s && (sys >= c.s || dia >= c.d)) hit = c.id;
    return (hit === 'opt' || hit === 'norm') && (sys < 90 || dia < 60) ? 'low' : hit;
  }

  /* WHO 2021: below 140/90 without comorbidities; systolic below 130 with CVD, diabetes, CKD or high risk. */
  const TARGETS = { general: { s: 140, d: 90, key: 'gen' }, risk: { s: 130, d: 90, key: 'risk' } };
  const inTarget = (r, t) => r.sys < t.s && r.dia < t.d;

  /* BMI = kg / m²; WHO categories for adults, chosen by the shown value with one decimal. */
  const BMI_FROM = [0, 18.5, 25, 30, 35, 40];
  const BODY = { height: [100, 230], kg: [30, 300] };
  function parseBody(text, kind) {
    const s = String(text).trim().replace(',', '.');
    if (!/^\d{1,3}(\.\d+)?$/.test(s)) return null;
    const n = Math.round(Number(s) * 10) / 10;
    return n >= BODY[kind][0] && n <= BODY[kind][1] ? n : null;
  }
  function bmi(height, kg) {
    if (!height || !kg) return null;
    const value = Math.round((kg / Math.pow(height / 100, 2)) * 10) / 10;
    let i = 0;
    BMI_FROM.forEach((x, k) => { if (value >= x) i = k; });
    return { value, key: 'b' + i };
  }
  /* weights: [{ d: 'YYYY-MM-DD', kg }], newest first */
  function body(data, from, to) {
    const w = data.weights.filter((x) => !to || x.d <= to), last = w[0] || null, first = w.filter((x) => !from || x.d >= from).pop();
    return { height: data.settings.height, last, bmi: last && bmi(data.settings.height, last.kg),
      change: last && first && first !== last ? { from: first.d, kg: Math.round((last.kg - first.kg) * 10) / 10 } : null };
  }

  /* Resting pulse. WHO has no categories for it: 60–100 is the usual clinical range, and the default lower limit is 50
     because trained people and some medicines have a slower pulse. The limits can be changed; the advice to measure
     again (below 40, from 130) cannot. A fast pulse after exertion, coffee or stress is expected and not marked. */
  const PULSE = { low: 50, high: 100, lowRange: [40, 70], highRange: [80, 130], alarmLow: 40, alarmHigh: 130 };
  const pulseLimits = (x) => { const ok = (v, r, d) => (Number.isInteger(v) && v >= r[0] && v <= r[1] ? v : d); return { low: ok(x && x.low, PULSE.lowRange, PULSE.low), high: ok(x && x.high, PULSE.highRange, PULSE.high) }; };
  function pulseFlag(r, tags, lim) {
    if (r.pulse == null) return '';
    if (r.pulse < lim.low) return 'low';
    return (r.pulse > lim.high || r.pulse >= PULSE.alarmHigh) && !r.active && isRest({ tags: r.tags || [] }, tags) ? 'high' : '';
  }
  const pulseAlarm = (r, tags, lim) => { const f = pulseFlag(r, tags, lim); return (f === 'low' && r.pulse < PULSE.alarmLow) || (f === 'high' && r.pulse >= PULSE.alarmHigh) ? f : ''; };

  const LIMITS = { sys: [60, 280], dia: [30, 180], pulse: [30, 230] };
  /* Returns null or { field, order }: order means systolic is not above diastolic, otherwise the value is missing or out of limits. */
  function validate(v) {
    for (const k of ['sys', 'dia', 'pulse']) {
      if (v[k] == null && k === 'pulse') continue;
      if (!Number.isInteger(v[k]) || v[k] < LIMITS[k][0] || v[k] > LIMITS[k][1]) return { field: k };
    }
    return v.sys <= v.dia ? { field: 'dia', order: true } : null;
  }

  /* Built-in circumstances are stored as "#id" and shown in the current language; own ones are stored as typed. */
  const TAGS = [['wake', 1], ['bed', 1], ['rest', 1], ['pre', 1], ['post', 1], ['unwell', 1], ['run', 0], ['exert', 0], ['coffee', 0], ['stress', 0]];
  /* Names from the first, Ukrainian-only app, so that its backup copies open here too. */
  const OLD = { 'Одразу як прокинувся': 'wake', 'Перед сном': 'bed', 'У спокої': 'rest', 'До ліків': 'pre', 'Після ліків': 'post', 'Погане самопочуття': 'unwell', 'Після бігу': 'run', 'Після навантаження': 'exert', 'Після кави': 'coffee', 'Після стресу': 'stress' };
  const tagKey = (s) => (Object.prototype.hasOwnProperty.call(OLD, s) ? '#' + OLD[s] : s.slice(0, 60));

  const emptyData = () => ({
    v: 2, readings: [], weights: [], lastBackup: '',
    tags: TAGS.map((t) => ({ name: '#' + t[0], rest: !!t[1] })),
    settings: { lang: 'auto', rep1: '', rep2: '', name: '', year: '', health: '', target: 'general', theme: 'auto', height: null, pulse: pulseLimits() },
  });
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const sortReadings = (list) => list.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : a.id < b.id ? 1 : -1));

  /* Data from a file or storage: keep only what really looks like a reading. */
  function normalize(raw) {
    const d = emptyData();
    if (!raw || typeof raw !== 'object') return d;
    const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
    const seen = new Set();
    for (const r of Array.isArray(raw.readings) ? raw.readings : []) {
      if (!r || typeof r.t !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(r.t) || isNaN(parse(r.t))) continue;
      const v = { sys: r.sys, dia: r.dia, pulse: r.pulse == null ? null : r.pulse };
      if (validate(v)) continue;
      let id = str(r.id, 40) || newId();
      if (seen.has(id)) id = newId();
      seen.add(id);
      d.readings.push(Object.assign({ id, t: r.t }, v, { tags: (Array.isArray(r.tags) ? r.tags : []).filter((x) => typeof x === 'string' && x).map(tagKey), note: str(r.note, 500) }));
    }
    if (Array.isArray(raw.tags)) {
      const names = new Set();
      d.tags = [];
      for (const t of raw.tags) {
        if (!t || typeof t.name !== 'string' || !t.name.trim()) continue;
        const name = tagKey(t.name);
        if (!names.has(name)) { names.add(name); d.tags.push({ name, rest: t.rest !== false }); }
      }
    }
    const s = raw.settings || {};
    d.settings = {
      lang: isLang(s.lang) ? s.lang : 'auto', rep1: isLang(s.rep1) ? s.rep1 : '', rep2: isLang(s.rep2) ? s.rep2 : '',
      name: str(s.name, 100), year: str(s.year, 4), health: str(s.health, 1000),
      target: TARGETS[s.target] ? s.target : 'general', theme: ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto',
      height: parseBody(s.height, 'height'), pulse: pulseLimits(s.pulse),
    };
    const days = new Set();
    for (const w of Array.isArray(raw.weights) ? raw.weights : []) {
      const kg = w && parseBody(w.kg, 'kg');
      if (!kg || typeof w.d !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(w.d) || days.has(w.d)) continue;
      days.add(w.d); d.weights.push({ d: w.d, kg });
    }
    d.weights.sort((a, b) => (a.d < b.d ? 1 : -1));
    d.lastBackup = str(raw.lastBackup, 16);
    sortReadings(d.readings);
    return d;
  }

  const sig = (r) => [r.t, r.sys, r.dia, r.pulse].join('|');
  /* Restoring adds what is missing and never erases. */
  function merge(cur, incoming) {
    const inc = normalize(incoming), ids = new Set(cur.readings.map((r) => r.id)), sigs = new Set(cur.readings.map(sig));
    let added = 0;
    for (const r of inc.readings) {
      if (ids.has(r.id) || sigs.has(sig(r))) continue;
      cur.readings.push(r); ids.add(r.id); sigs.add(sig(r)); added++;
    }
    sortReadings(cur.readings);
    for (const t of inc.tags) if (!cur.tags.some((x) => x.name === t.name)) cur.tags.push(t);
    for (const w of inc.weights) if (!cur.weights.some((x) => x.d === w.d)) cur.weights.push(w);
    cur.weights.sort((a, b) => (a.d < b.d ? 1 : -1));
    for (const k of ['name', 'year', 'health', 'height']) if (!cur.settings[k]) cur.settings[k] = inc.settings[k];
    for (const k of ['low', 'high']) if (cur.settings.pulse[k] === PULSE[k]) cur.settings.pulse[k] = inc.settings.pulse[k];
    return added;
  }

  const isRest = (r, tags) => !r.tags.some((n) => { const t = tags.find((x) => x.name === n); return t && !t.rest; });
  function inPeriod(list, p, now) {
    if (p.kind === 'all') return list.slice();
    if (p.kind === 'custom') return list.filter((r) => (!p.from || r.t.slice(0, 10) >= p.from) && (!p.to || r.t.slice(0, 10) <= p.to));
    const from = stamp(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (Number(p.kind) - 1))).slice(0, 10);
    return list.filter((r) => r.t.slice(0, 10) >= from);
  }
  const mean = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const average = (list) => (list.length ? { n: list.length, sys: mean(list.map((r) => r.sys)), dia: mean(list.map((r) => r.dia)), pulse: mean(list.filter((r) => r.pulse != null).map((r) => r.pulse)) } : null);
  const partOfDay = (t) => { const h = +t.slice(11, 13); return h >= 4 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'day' : 'evening'; };
  function stats(list, tags, target) {
    const rest = list.filter((r) => isRest(r, tags)), part = (p) => average(rest.filter((r) => partOfDay(r.t) === p));
    const span = (k) => { let a = null; for (const r of list) if (r[k] != null) a = a ? [Math.min(a[0], r[k]), Math.max(a[1], r[k])] : [r[k], r[k]]; return a; };
    return {
      n: list.length, active: list.length - rest.length, avg: average(rest), morning: part('morning'), day: part('day'), evening: part('evening'),
      sys: span('sys'), dia: span('dia'), pulse: span('pulse'),
      target: rest.length ? Math.round((100 * rest.filter((r) => inTarget(r, target)).length) / rest.length) : null,
      counts: CLASSES.map((c) => ({ id: c.id, n: list.filter((r) => classify(r.sys, r.dia) === c.id).length })),
    };
  }

  /* Languages with a decimal comma expect semicolons in Excel. */
  function toCSV(list, A, B) {
    const sep = ['en', 'zh', 'ja', 'ko', 'hi'].includes(A.code) ? ',' : ';';
    const cell = (s) => {
      s = String(s == null ? '' : s).replace(/\r?\n/g, ' ');
      if (/^[=+\-@\t]/.test(s)) s = "'" + s;
      return /[;,"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const two = (f) => { const a = f(A), b = B && f(B); return b && b !== a ? `${a} / ${b}` : a; };
    const rows = [[two((L) => L.T.date), two((L) => L.T.time), two((L) => `${L.T.sys} (${L.T.mm})`), two((L) => `${L.T.dia} (${L.T.mm})`), two((L) => `${L.T.pulse} (${L.T.bpm})`), two((L) => L.T.cat), two((L) => L.T.tags), two((L) => L.T.note)]];
    for (const r of list.slice().reverse()) rows.push([r.t.slice(0, 10), r.t.slice(11), r.sys, r.dia, r.pulse, two((L) => L.T[classify(r.sys, r.dia)]), two((L) => r.tags.map(L.tag).join(', ')), r.note]);
    return '\ufeff' + rows.map((r) => r.map(cell).join(sep)).join('\r\n') + '\r\n';
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  return { LANGS, detect, lang, CLASSES, TARGETS, LIMITS, BODY, PULSE, pulseFlag, pulseAlarm, classify, validate, parseBody, bmi, body, emptyData, normalize, merge, sortReadings, isRest, inPeriod, average, stats, toCSV, esc, stamp, parse, newId };
});
