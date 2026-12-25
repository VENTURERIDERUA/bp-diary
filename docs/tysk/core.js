/* Логіка журналу тиску без інтерфейсу. Працює і в застосунку, і в Node (тести). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Core = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Класифікація ВООЗ/МТГ (1999, підтверджена 2003). Показник відносять до вищої з двох категорій.
     «Знижений» (<90 або <60) не входить до класифікації ВООЗ, це загальноприйнята клінічна межа. */
  const CLASSES = [
    { id: 'low', name: 'Знижений', en: 'Low', rangeEn: 'below 90 or below 60', range: 'нижче 90 або нижче 60', who: false },
    { id: 'opt', name: 'Оптимальний', en: 'Optimal', rangeEn: 'below 120 and below 80', range: 'до 120 і до 80', who: true },
    { id: 'norm', name: 'Нормальний', en: 'Normal', rangeEn: '120–129 or 80–84', range: '120–129 або 80–84', who: true, s: 120, d: 80 },
    { id: 'high', name: 'Високий нормальний', en: 'High-normal', rangeEn: '130–139 or 85–89', range: '130–139 або 85–89', who: true, s: 130, d: 85 },
    { id: 'g1', name: 'Гіпертензія 1 ступеня', en: 'Grade 1 hypertension', rangeEn: '140–159 or 90–99', range: '140–159 або 90–99', who: true, s: 140, d: 90 },
    { id: 'g2', name: 'Гіпертензія 2 ступеня', en: 'Grade 2 hypertension', rangeEn: '160–179 or 100–109', range: '160–179 або 100–109', who: true, s: 160, d: 100 },
    { id: 'g3', name: 'Гіпертензія 3 ступеня', en: 'Grade 3 hypertension', rangeEn: '180 or above, or 110 or above', range: 'від 180 або від 110', who: true, s: 180, d: 110 },
  ];
  const byId = Object.fromEntries(CLASSES.map((c) => [c.id, c]));

  function classify(sys, dia) {
    let hit = byId.opt;
    for (const c of CLASSES) if (c.s && (sys >= c.s || dia >= c.d)) hit = c;
    if ((hit.id === 'opt' || hit.id === 'norm') && (sys < 90 || dia < 60)) return byId.low;
    return hit;
  }

  /* ВООЗ 2021: ціль <140/90 без супутніх хвороб; систолічний <130 при ССЗ, діабеті, ХХН, високому ризику. */
  const TARGETS = {
    general: { s: 140, d: 90, name: 'нижче 140/90', en: 'below 140/90' },
    risk: { s: 130, d: 90, name: 'систолічний нижче 130', en: 'systolic below 130' },
  };
  const inTarget = (r, t) => r.sys < t.s && r.dia < t.d;

  /* ІМТ = кг / м²; категорії ВООЗ для дорослих. Категорію визначаємо за показаним числом, з одним знаком. */
  const BMI_CLASSES = [
    { from: 0, name: 'Недостатня вага', en: 'Underweight' },
    { from: 18.5, name: 'Нормальна вага', en: 'Normal weight' },
    { from: 25, name: 'Надлишкова вага', en: 'Overweight' },
    { from: 30, name: 'Ожиріння I ступеня', en: 'Obesity class I' },
    { from: 35, name: 'Ожиріння II ступеня', en: 'Obesity class II' },
    { from: 40, name: 'Ожиріння III ступеня', en: 'Obesity class III' },
  ];
  const BODY = { height: [100, 230], kg: [30, 300] };
  /* «84,5» і «84.5» однаково придатні; повертає null, якщо це не число в межах. */
  function parseBody(text, kind) {
    const s = String(text).trim().replace(',', '.');
    if (!/^\d{1,3}(\.\d+)?$/.test(s)) return null;
    const n = Math.round(Number(s) * 10) / 10, [a, b] = BODY[kind];
    return n >= a && n <= b ? n : null;
  }
  function bmi(height, kg) {
    if (!height || !kg) return null;
    const value = Math.round((kg / Math.pow(height / 100, 2)) * 10) / 10;
    let c = BMI_CLASSES[0];
    for (const x of BMI_CLASSES) if (value >= x.from) c = x;
    return { value, c };
  }
  const dec = (n, lang) => { const s = n.toFixed(1).replace(/\.0$/, ''); return lang === 'en' ? s : s.replace('.', ','); };
  /* weights: [{ d: 'РРРР-ММ-ДД', kg }], від нового до старого. Остання вага на кінець періоду та зміна за період. */
  function body(data, from, to) {
    const w = data.weights.filter((x) => !to || x.d <= to), last = w[0] || null, first = w.filter((x) => !from || x.d >= from).pop();
    return { height: data.settings.height, last, bmi: last && bmi(data.settings.height, last.kg),
      change: last && first && first !== last ? { from: first.d, kg: Math.round((last.kg - first.kg) * 10) / 10 } : null };
  }

  /* Пульс у спокої. Категорій ВООЗ для нього немає: 60–100 це звичайна клінічна норма, а нижню межу взято 50, бо у тих,
     хто тренується, і з деякими ліками пульс повільніший. Межі можна змінити; пораду переміряти (нижче 40, від 130) ні.
     Швидкий пульс після навантаження, кави чи стресу очікуваний, його не виділяємо. */
  const PULSE = { low: 50, high: 100, lowRange: [40, 70], highRange: [80, 130], alarmLow: 40, alarmHigh: 130 };
  const pulseLimits = (x) => { const ok = (v, r, d) => (Number.isInteger(v) && v >= r[0] && v <= r[1] ? v : d); return { low: ok(x && x.low, PULSE.lowRange, PULSE.low), high: ok(x && x.high, PULSE.highRange, PULSE.high) }; };
  function pulseFlag(r, tags, lim) {
    if (r.pulse == null) return '';
    if (r.pulse < lim.low) return 'low';
    return (r.pulse > lim.high || r.pulse >= PULSE.alarmHigh) && !r.active && isRest({ tags: r.tags || [] }, tags) ? 'high' : '';
  }
  const pulseAlarm = (r, tags, lim) => { const f = pulseFlag(r, tags, lim); return (f === 'low' && r.pulse < PULSE.alarmLow) || (f === 'high' && r.pulse >= PULSE.alarmHigh) ? f : ''; };

  const LIMITS = { sys: [60, 280], dia: [30, 180], pulse: [30, 230] };
  const LABEL = { sys: 'Верхній', dia: 'Нижній', pulse: 'Пульс' };

  function validate(v) {
    for (const k of ['sys', 'dia', 'pulse']) {
      if (v[k] == null) {
        if (k === 'pulse') continue;
        return { field: k, text: `Введіть ${k === 'sys' ? 'верхній' : 'нижній'} тиск` };
      }
      const [a, b] = LIMITS[k];
      if (!Number.isInteger(v[k]) || v[k] < a || v[k] > b) return { field: k, text: `${LABEL[k]}: очікую від ${a} до ${b}` };
    }
    if (v.sys <= v.dia) return { field: 'dia', text: 'Верхній має бути більшим за нижній' };
    return null;
  }

  /* Два заміри поспіль: у записі лежить середнє, а самі заміри в полі m: [[верхній, нижній, пульс або null], …]. */
  function pairOf(a, b) {
    const half = (x, y) => (x == null ? y : y == null ? x : Math.round((x + y) / 2));
    const arr = (v) => [v.sys, v.dia, v.pulse == null ? null : v.pulse];
    return { sys: half(a.sys, b.sys), dia: half(a.dia, b.dia), pulse: half(arr(a)[2], arr(b)[2]), m: [arr(a), arr(b)] };
  }
  const single = (x) => ({ sys: x[0], dia: x[1], pulse: x[2] });
  /* Заміри з файла беремо, лише якщо вони справні й дають саме записане середнє. */
  function cleanPair(m, v) {
    if (!Array.isArray(m) || m.length !== 2 || !m.every((x) => Array.isArray(x) && !validate(single(x)))) return null;
    const p = pairOf(single(m[0]), single(m[1]));
    return p.sys === v.sys && p.dia === v.dia && p.pulse === v.pulse ? p.m : null;
  }
  const pairText = (r, and) => r.m.map((x) => `${x[0]}/${x[1]}${x[2] == null ? '' : ` (${x[2]})`}`).join(and);

  const DEFAULT_TAGS = [
    { name: 'Одразу як прокинувся', en: 'Right after waking up', rest: true },
    { name: 'Перед сном', en: 'Before bed', rest: true },
    { name: 'У спокої', en: 'At rest', rest: true },
    { name: 'До ліків', en: 'Before medication', rest: true },
    { name: 'Після ліків', en: 'After medication', rest: true },
    { name: 'Погане самопочуття', en: 'Feeling unwell', rest: true },
    { name: 'Після бігу', en: 'After running', rest: false },
    { name: 'Після навантаження', en: 'After exertion', rest: false },
    { name: 'Після кави', en: 'After coffee', rest: false },
    { name: 'Після стресу', en: 'After stress', rest: false },
  ];

  /* Мова звіту: 'both' | 'uk' | 'en' */
  const LANGS = ['both', 'uk', 'en'];
  const pick = (lang, uk, en, sep = ' / ') => (lang === 'en' ? en : lang === 'both' && uk !== en ? uk + sep + en : uk);
  /* Журнали з версії 1.0 не мають поля en, тому для стандартних обставин є запасний пошук за назвою. */
  function tagEn(name, tags) {
    const t = tags.find((x) => x.name === name), d = DEFAULT_TAGS.find((x) => x.name === name);
    return (t && t.en) || (d && d.en) || name;
  }
  const tagList = (r, tags, lang, sep) => (r.tags.length ? pick(lang, r.tags.join(sep), r.tags.map((n) => tagEn(n, tags)).join(sep)) : '');

  const emptyData = () => ({
    v: 1,
    readings: [],
    tags: DEFAULT_TAGS.map((t) => ({ ...t })),
    settings: { name: '', year: '', health: '', target: 'general', theme: 'auto', reportLang: 'both', height: null, pulse: pulseLimits(), model: 'claude-opus-5-6' },
    weights: [],
    lastBackup: '',
    ai: null,
    u: {},
  });

  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const parse = (t) => {
    const [d, h] = t.split('T');
    const [y, m, day] = d.split('-').map(Number);
    const [hh, mm] = (h || '00:00').split(':').map(Number);
    return new Date(y, m - 1, day, hh, mm);
  };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const sortReadings = (list) => list.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : a.id < b.id ? 1 : -1));

  /* Дані з файла чи сховища: пропускаємо лише те, що справді схоже на вимір. */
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
      const m = cleanPair(r.m, v);
      d.readings.push({ id, t: r.t, ...v, ...(m ? { m } : {}), tags: (Array.isArray(r.tags) ? r.tags : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 60)), note: str(r.note, 500) });
    }
    if (Array.isArray(raw.tags)) {
      const names = new Set();
      d.tags = raw.tags
        .filter((t) => t && typeof t.name === 'string' && t.name.trim() && !names.has(t.name) && names.add(t.name))
        .map((t) => ({ name: t.name.slice(0, 60), en: str(t.en, 60), rest: t.rest !== false }));
    }
    const s = raw.settings || {};
    d.settings = {
      name: str(s.name, 100), year: str(s.year, 4), health: str(s.health, 1000),
      target: TARGETS[s.target] ? s.target : 'general',
      theme: ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto',
      height: parseBody(s.height, 'height'), pulse: pulseLimits(s.pulse),
      reportLang: LANGS.includes(s.reportLang) ? s.reportLang : 'both',
      model: str(s.model, 80).trim() || 'claude-opus-5-6',
    };
    const days = new Set();
    for (const w of Array.isArray(raw.weights) ? raw.weights : []) {
      const kg = w && parseBody(w.kg, 'kg');
      if (!kg || typeof w.d !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(w.d) || days.has(w.d)) continue;
      days.add(w.d); d.weights.push({ d: w.d, kg });
    }
    d.weights.sort((a, b) => (a.d < b.d ? 1 : -1));
    d.lastBackup = str(raw.lastBackup, 16);
    if (raw.ai && typeof raw.ai.text === 'string') d.ai = { t: str(raw.ai.t, 16), text: raw.ai.text };
    sortReadings(d.readings);
    d.u = stamps(d, raw);
    return d;
  }

  /* Об'єднання двох пристроїв. Кожен запис має ключ і час останньої зміни в data.u:
     r:ід вимір, w:дата вага, t обставини, s:назва налаштування. Ключ є, а запису немає: його видалено.
     Перемагає пізніша зміна, тому обидва пристрої приходять до того самого, хоч би в якому порядку вони зустрілися. */
  const SHARED = ['name', 'year', 'health', 'target', 'height', 'pulse'];
  const KEY = /^(r:.+|w:\d{4}-\d\d-\d\d|t|s:(name|year|health|target|height|pulse))$/;
  function snapshot(d) {
    const m = new Map();
    for (const r of d.readings) m.set('r:' + r.id, JSON.stringify([r.t, r.sys, r.dia, r.pulse, r.m || 0, r.tags, r.note]));
    for (const w of d.weights) m.set('w:' + w.d, JSON.stringify(w.kg));
    m.set('t', JSON.stringify(d.tags.map((t) => [t.name, t.en || '', t.rest])));
    for (const k of SHARED) m.set('s:' + k, JSON.stringify(k === 'pulse' ? [d.settings.pulse.low, d.settings.pulse.high] : d.settings[k]));
    return m;
  }
  let initial = null;
  function stamps(d, raw) {
    const u = {}, now = snapshot(d), src = raw.u && typeof raw.u === 'object' ? raw.u : {};
    initial = initial || snapshot(emptyData());
    for (const k of Object.keys(src)) if (KEY.test(k) && Number.isSafeInteger(src[k]) && src[k] > 0) u[k] = src[k];
    /* Запис є у файлі, але перевірки не пройшов: це не видалення. */
    for (const r of Array.isArray(raw.readings) ? raw.readings : []) if (r && !now.has('r:' + r.id)) delete u['r:' + r.id];
    for (const w of Array.isArray(raw.weights) ? raw.weights : []) if (w && !now.has('w:' + w.d)) delete u['w:' + w.d];
    /* Журнали до версії 2.0 часу змін не мають: будь-яка справжня зміна буде новішою. */
    for (const [k, v] of now) if (!u[k] && initial.get(k) !== v) u[k] = 1;
    return u;
  }
  /* Позначає часом усе, що змінилося від попереднього знімка, і повертає новий знімок. */
  function touch(d, before, time) {
    const now = snapshot(d), mark = (k) => { d.u[k] = Math.max(time, (d.u[k] || 0) + 1); };
    for (const [k, v] of now) if (before.get(k) !== v) mark(k);
    for (const k of before.keys()) if (!now.has(k)) mark(k);
    return now;
  }
  const syncPayload = (d) => {
    const settings = {};
    for (const k of SHARED) settings[k] = d.settings[k];
    return { v: 1, app: 'tysk', readings: d.readings, weights: d.weights, tags: d.tags, settings, u: d.u };
  };
  /* got: змінилося тут; push: у хмарі бракує того, що є тут. */
  function syncMerge(cur, remote) {
    const inc = normalize(remote), A = snapshot(cur), B = snapshot(inc);
    const keys = new Set([...Object.keys(cur.u), ...Object.keys(inc.u)]), take = [];
    let push = !remote, got = 0;
    for (const k of keys) {
      const a = cur.u[k] || 0, b = inc.u[k] || 0, x = A.get(k), y = B.get(k);
      if (x !== y && (b > a || (b === a && (x === undefined || (y !== undefined && y > x))))) { take.push(k); cur.u[k] = b; continue; }
      if (a < b) cur.u[k] = b;
      if (a > b || x !== y) push = true;
    }
    if (take.length) {
      const R = new Map(cur.readings.map((r) => [r.id, r])), W = new Map(cur.weights.map((w) => [w.d, w]));
      const RI = new Map(inc.readings.map((r) => [r.id, r])), WI = new Map(inc.weights.map((w) => [w.d, w]));
      const put = (to, from, id) => { if (from.has(id)) to.set(id, from.get(id)); else to.delete(id); };
      for (const k of take) {
        const id = k.slice(2);
        if (k === 't') cur.tags = inc.tags;
        else if (k[0] === 'r') { put(R, RI, id); got++; }
        else if (k[0] === 'w') put(W, WI, id);
        else cur.settings[id] = inc.settings[id];
      }
      cur.readings = sortReadings([...R.values()]);
      cur.weights = [...W.values()].sort((a, b) => (a.d < b.d ? 1 : -1));
    }
    return { changed: take.length > 0, readings: got, push };
  }

  const sig = (r) => [r.t, r.sys, r.dia, r.pulse].join('|');
  /* Відновлення додає відсутнє й нічого не стирає. */
  function merge(cur, incoming) {
    const inc = normalize(incoming);
    const ids = new Set(cur.readings.map((r) => r.id));
    const sigs = new Set(cur.readings.map(sig));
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
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (Number(p.kind) - 1));
    const from = stamp(d).slice(0, 10);
    return list.filter((r) => r.t.slice(0, 10) >= from);
  }

  const mean = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  function average(list) {
    if (!list.length) return null;
    return { n: list.length, sys: mean(list.map((r) => r.sys)), dia: mean(list.map((r) => r.dia)), pulse: mean(list.filter((r) => r.pulse != null).map((r) => r.pulse)) };
  }
  const partOfDay = (t) => { const h = +t.slice(11, 13); return h >= 4 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'day' : 'evening'; };

  function stats(list, tags, target) {
    const rest = list.filter((r) => isRest(r, tags));
    const span = (k, src) => { const a = src.map((r) => r[k]).filter((x) => x != null); return a.length ? [Math.min(...a), Math.max(...a)] : null; };
    const part = (p) => average(rest.filter((r) => partOfDay(r.t) === p));
    return {
      n: list.length, active: list.length - rest.length, avg: average(rest),
      morning: part('morning'), day: part('day'), evening: part('evening'),
      sys: span('sys', list), dia: span('dia', list), pulse: span('pulse', list),
      target: rest.length ? Math.round((100 * rest.filter((r) => inTarget(r, target)).length) / rest.length) : null,
      counts: CLASSES.map((c) => ({ c, n: list.filter((r) => classify(r.sys, r.dia).id === c.id).length })),
    };
  }

  const cell = (s) => {
    s = String(s == null ? '' : s).replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t]/.test(s)) s = "'" + s;
    return /[;"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const dmy = (t) => `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}`;
  function toCSV(list, tags = DEFAULT_TAGS, lang = 'uk') {
    const head = [['Дата', 'Date'], ['Час', 'Time'], ['Верхній, мм рт. ст.', 'Systolic, mmHg'], ['Нижній, мм рт. ст.', 'Diastolic, mmHg'], ['Пульс, уд/хв', 'Pulse, bpm'], ['Категорія', 'Category'], ['Обставини', 'Circumstances'], ['Примітка', 'Note']];
    const two = list.some((r) => r.m);
    if (two) head.push(['Два заміри (пульс)', 'Two measurements (pulse)']);
    const rows = [head.map(([uk, en]) => pick(lang, uk, en))];
    for (const r of list.slice().reverse()) { const c = classify(r.sys, r.dia); rows.push([dmy(r.t), r.t.slice(11), r.sys, r.dia, r.pulse, pick(lang, c.name, c.en), tagList(r, tags, lang, ', '), r.note, ...(two ? [r.m ? pairText(r, ' + ') : ''] : [])]); }
    return '\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
  }

  const SYSTEM = `Ти допомагаєш людині розібратися в домашньому щоденнику артеріального тиску. Відповідай українською, просто й по суті, до 450 слів.
Спирайся тільки на надані виміри. Якщо даних замало для висновку, скажи це прямо.
Не став діагнозів і не раджи починати, змінювати чи припиняти ліки: це рішення лікаря.
Пороги ВООЗ (140/90) стосуються вимірів у лікаря; для середнього домашнього тиску зазвичай орієнтуються на 135/85. Виміри після навантаження, кави чи стресу розглядай окремо від вимірів у спокої.
Структура відповіді: загальна картина; закономірності (ранок і вечір, обставини, пульс, зміни з часом); на що звернути увагу; що запитати в лікаря; як покращити самі виміри.`;

  function buildPrompt(list, data, periodText, question, now) {
    const s = data.settings;
    const t = TARGETS[s.target];
    const st = stats(list, data.tags, t);
    const a = (x) => (x ? `${x.sys}/${x.dia}${x.pulse != null ? `, пульс ${x.pulse}` : ''} (вимірів: ${x.n})` : 'немає даних');
    const age = /^\d{4}$/.test(s.year) ? now.getFullYear() - Number(s.year) : null;
    const B = body(data, list.length ? list[list.length - 1].t.slice(0, 10) : '');
    const lines = [
      `Проаналізуй мій щоденник тиску. Період: ${periodText}. Сьогодні ${dmy(stamp(now))}.`,
      age > 0 && age < 120 ? `Вік: близько ${age} р.` : '',
      s.height || B.last ? [s.height && `Зріст ${dec(s.height)} см`, B.last && `вага ${dec(B.last.kg)} кг (${dmy(B.last.d)})`, B.bmi && `ІМТ ${dec(B.bmi.value)}`, B.change && `зміна ваги з ${dmy(B.change.from)}: ${B.change.kg > 0 ? '+' : ''}${dec(B.change.kg)} кг`].filter(Boolean).join('; ') : '',
      s.health ? `Стан здоров'я та ліки з моїх слів: ${s.health}` : '',
      `Моя ціль: ${t.name} мм рт. ст. Межі пульсу у спокої: ${s.pulse.low}–${s.pulse.high} уд/хв.`,
      '',
      `Середнє у спокої: ${a(st.avg)}`,
      `Ранок (4–12 год): ${a(st.morning)}; день (12–18): ${a(st.day)}; вечір (18–4): ${a(st.evening)}`,
      '',
      'Виміри (дата; час; верхній; нижній; пульс; обставини; примітка):',
      ...list.slice().reverse().map((r) => [dmy(r.t), r.t.slice(11), r.sys, r.dia, r.pulse == null ? '–' : r.pulse, r.tags.join(', '), r.note.replace(/\s+/g, ' ') + (r.m ? ` [середнє з двох замірів: ${pairText(r, ' і ')}]` : '')].join('; ')),
      '',
      question ? `Моє запитання: ${question}` : '',
    ];
    return lines.filter((x, i, arr) => x !== '' || (i && arr[i - 1] !== '')).join('\n').trim();
  }
  const shareText = (...args) => `${SYSTEM}\n\n${buildPrompt(...args)}`;

  function buildRequest(model, prompt) {
    const body = { model, max_tokens: 16000, stream: true, output_config: { effort: 'medium' }, system: SYSTEM, messages: [{ role: 'user', content: prompt }] };
    /* Якщо захисний фільтр помилково відхилить запит, API сам передасть його резервній моделі. */
    if (/^claude-(opus-5|sonnet-5-[56]|fable-5-[12])/.test(model)) body.fallbacks = 'default';
    return body;
  }

  /* Складає відповідь Claude з подій потоку. */
  function streamReducer() {
    const s = { text: '', stop: null, error: null, done: false };
    s.push = (json) => {
      let e;
      try { e = JSON.parse(json); } catch (_) { return s; }
      if (e.type === 'content_block_delta' && e.delta && e.delta.type === 'text_delta') s.text += e.delta.text;
      else if (e.type === 'message_delta' && e.delta) s.stop = e.delta.stop_reason || s.stop;
      else if (e.type === 'message_stop') s.done = true;
      else if (e.type === 'error') s.error = (e.error && e.error.type) || 'error';
      return s;
    };
    return s;
  }

  function apiError(status, body) {
    let msg = '';
    try { msg = JSON.parse(body).error.message; } catch (_) { /* тіло не JSON */ }
    if (status === 0) return 'Немає зв’язку з api.anthropic.com. Перевірте інтернет і спробуйте ще раз.';
    if (status === 401) return 'Ключ не прийнято. Перевірте його в налаштуваннях.';
    if (status === 429) return 'Забагато запитів або вичерпано ліміт. Спробуйте за хвилину.';
    if (status === 529 || status >= 500) return 'Сервіс Claude зараз перевантажений. Спробуйте за кілька хвилин.';
    return `Claude відхилив запит (${status}).${msg ? ' ' + msg : ''}`;
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  /* Невеликий безпечний Markdown: спершу екрануємо, потім розмічаємо. */
  function markdown(src) {
    const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|\W)\*(?!\s)([^*]+?)\*(?=\W|$)/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '$1');
    const out = [];
    let list = null, table = false;
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } if (table) { out.push('</table></div>'); table = false; } };
    for (const line of src.split('\n')) {
      let m;
      if (/^\s*\|.*\|\s*$/.test(line)) {
        if (/^[\s|:-]+$/.test(line)) continue;
        if (!table) { close(); out.push('<div class="scroll"><table>'); table = true; }
        out.push('<tr>' + line.trim().slice(1, -1).split('|').map((c) => `<td>${inline(c.trim())}</td>`).join('') + '</tr>');
      } else if ((m = line.match(/^\s*[-*•]\s+(.*)/))) {
        if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; }
        out.push(`<li>${inline(m[1])}</li>`);
      } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) {
        if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; }
        out.push(`<li>${inline(m[1])}</li>`);
      } else if ((m = line.match(/^#{1,6}\s+(.*)/))) { close(); out.push(`<h3>${inline(m[1])}</h3>`); }
      else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) close();
      else if (line.trim()) { close(); out.push(`<p>${inline(line)}</p>`); }
      else if (table) close();
    }
    close();
    return out.join('');
  }

  return { snapshot, touch, syncPayload, syncMerge, pairOf, single, pairText, PULSE, pulseFlag, pulseAlarm, BMI_CLASSES, parseBody, bmi, body, dec, LANGS, pick, tagEn, tagList, CLASSES, TARGETS, LIMITS, DEFAULT_TAGS, SYSTEM, classify, validate, inTarget, emptyData, normalize, merge, sortReadings, isRest, inPeriod, average, stats, toCSV, buildPrompt, shareText, buildRequest, streamReducer, apiError, markdown, esc, stamp, parse, newId, dmy, pad };
});
