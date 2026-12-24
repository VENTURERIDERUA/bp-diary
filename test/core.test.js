const test = require('node:test'), assert = require('node:assert/strict');
const I18N = require('./i18n.js'), C = require('../app/assets/core.js')(I18N);

test('every language has every text, placeholder and number', () => {
  const E = I18N.en, sign = (s) => (s.match(/\{\w+\}/g) || []).sort().join() + '|' + (s.match(/\d{2,}/g) || []).sort().join();
  assert.deepEqual(Object.keys(I18N).sort(), C.LANGS.map((x) => x[0]).sort());
  for (const l of Object.keys(I18N)) {
    assert.deepEqual(Object.keys(I18N[l]).sort(), Object.keys(E).sort(), l);
    assert.deepEqual(Object.keys(I18N[l].t).sort(), Object.keys(E.t).sort(), l);
    for (const k of Object.keys(E)) if (k !== 't') { assert.ok(I18N[l][k].trim(), `${l}.${k}`); assert.equal(sign(I18N[l][k]), sign(E[k]), `${l}.${k}`); }
    assert.equal(new Set(Object.values(I18N[l].t)).size, 10, l + ': circumstances differ');
  }
});
test('WHO/ISH limits: the higher category counts', () => {
  for (const [s, d, c] of [[119, 79, 'opt'], [120, 79, 'norm'], [119, 80, 'norm'], [130, 70, 'high'], [118, 85, 'high'], [139, 89, 'high'], [140, 70, 'g1'], [120, 90, 'g1'], [160, 70, 'g2'], [120, 100, 'g2'], [180, 70, 'g3'], [120, 110, 'g3'], [89, 70, 'low'], [110, 59, 'low'], [145, 55, 'g1']]) assert.equal(C.classify(s, d), c, `${s}/${d}`);
});
test('validation', () => {
  assert.equal(C.validate({ sys: 120, dia: 80, pulse: null }), null);
  assert.deepEqual(C.validate({ sys: 80, dia: 90 }), { field: 'dia', order: true });
  assert.equal(C.validate({ sys: null, dia: 80 }).field, 'sys'); assert.equal(C.validate({ sys: 120, dia: 80, pulse: 20 }).field, 'pulse');
});
test('BMI and body', () => {
  assert.deepEqual(C.bmi(180, 84.5), { value: 26.1, key: 'b2' });
  for (const [kg, k] of [[59, 'b0'], [60, 'b1'], [81, 'b2'], [97.2, 'b3'], [113.4, 'b4'], [129.6, 'b5']]) assert.equal(C.bmi(180, kg).key, k);
  assert.equal(C.parseBody('84,5', 'kg'), 84.5); assert.equal(C.parseBody('84.5', 'kg'), 84.5); assert.equal(C.parseBody('500', 'kg'), null); assert.equal(C.parseBody('x', 'kg'), null);
});
test('language choice', () => {
  assert.equal(C.detect(['uk-UA', 'en']), 'uk'); assert.equal(C.detect(['in-ID']), 'id'); assert.equal(C.detect(['zh-Hant-TW']), 'zh'); assert.equal(C.detect(['nl-NL', 'de-DE']), 'de'); assert.equal(C.detect(['nl']), 'en'); assert.equal(C.detect(undefined), 'en');
});
test('dates and numbers: western digits, Gregorian calendar, no mix-up of day and month', () => {
  for (const [l] of C.LANGS) { const L = C.lang(l), t = '2026-12-24T07:15'; for (const s of [L.date(t), L.short(t), L.long(t)]) assert.match(s, /24/, l + ' ' + s); assert.match(L.date(t), /2026/, l); assert.match(L.num(84.5), /^84[.,]5$/, l); }
  assert.equal(C.lang('en').date('2026-04-03T00:00'), '3 Apr 2026'); assert.equal(C.lang('uk').date('2026-04-03T00:00'), '03.04.2026');
});
test('damaged or foreign data', () => {
  for (const x of [null, 5, [], {}, { readings: 'x' }, { readings: [null, {}, { t: 'x', sys: 1 }] }]) assert.equal(C.normalize(x).readings.length, 0);
  assert.equal(C.normalize({ settings: { lang: 'xx', rep2: '__proto__' } }).settings.lang, 'auto');
});
test('a copy from the first Ukrainian app opens here', () => {
  const d = C.emptyData(), old = { v: 1, readings: [{ id: 'a', t: '2026-12-01T08:00', sys: 130, dia: 80, pulse: 60, tags: ['Після бігу', 'Після сауни'], note: '' }], tags: [{ name: 'Після бігу', en: 'After running', rest: false }, { name: 'Після сауни', en: '', rest: false }], settings: { height: 180, name: 'Т' }, weights: [{ d: '2026-12-01', kg: 80 }] };
  assert.equal(C.merge(d, old), 1); assert.deepEqual(d.readings[0].tags, ['#run', 'Після сауни']); assert.equal(C.lang('es').tag('#run'), 'Después de correr');
  assert.equal(d.tags.filter((t) => t.name === '#run').length, 1); assert.ok(d.tags.some((t) => t.name === 'Після сауни')); assert.equal(d.settings.height, 180); assert.equal(C.merge(d, old), 0);
});
test('statistics leave out exertion', () => {
  const r = (t, s, d, tags) => ({ id: t, t, sys: s, dia: d, pulse: 60, tags, note: '' });
  const s = C.stats([r('2026-12-01T08:00', 130, 80, []), r('2026-12-01T19:00', 170, 90, ['#run']), r('2026-12-01T21:00', 120, 70, ['#bed'])], C.emptyData().tags, C.TARGETS.general);
  assert.equal(s.avg.sys, 125); assert.equal(s.active, 1); assert.equal(s.evening.sys, 120); assert.deepEqual(s.sys, [120, 170]); assert.equal(s.target, 100);
});
test('pulse: limits, exertion, advice', () => {
  const tags = C.emptyData().tags, d = C.emptyData().settings.pulse, f = (p, t, l) => { const r = { pulse: p, tags: t || [] }; return C.pulseFlag(r, tags, l || d) + '/' + C.pulseAlarm(r, tags, l || d); };
  for (const [p, want] of [[null, '/'], [39, 'low/low'], [40, 'low/'], [49, 'low/'], [50, '/'], [100, '/'], [101, 'high/'], [129, 'high/'], [130, 'high/high']]) assert.equal(f(p), want, String(p));
  assert.equal(f(150, ['#run']), '/'); assert.equal(f(150, ['#wake', '#coffee']), '/'); assert.equal(f(150, ['#wake']), 'high/high'); assert.equal(f(38, ['#run']), 'low/low');
  assert.equal(f(130, [], { low: 40, high: 130 }), 'high/high'); assert.equal(f(110, [], { low: 60, high: 120 }), '/'); assert.equal(f(55, [], { low: 60, high: 120 }), 'low/');
  assert.deepEqual(C.normalize({ settings: { pulse: { low: 55, high: 'x' } } }).settings.pulse, { low: 55, high: 100 }); assert.deepEqual(C.normalize({ settings: { pulse: { low: 10, high: 400 } } }).settings.pulse, { low: 50, high: 100 });
  const x = C.emptyData(); C.merge(x, { readings: [], settings: { pulse: { low: 45, high: 110 } } }); assert.deepEqual(x.settings.pulse, { low: 45, high: 110 });
  C.merge(x, { readings: [], settings: { pulse: { low: 60, high: 90 } } }); assert.deepEqual(x.settings.pulse, { low: 45, high: 110 }, 'own limits stay');
});
test('CSV', () => {
  const l = [{ id: '1', t: '2026-12-01T08:00', sys: 130, dia: 80, pulse: null, tags: ['#wake'], note: '=1+1, "x"' }];
  assert.match(C.toCSV(l, C.lang('en')), /2026-12-01,08:00,130,80,,High-normal,Right after waking up,"'=1\+1, ""x"""/);
  assert.match(C.toCSV(l, C.lang('de'), C.lang('en')), /Datum \/ Date;.*\r\n2026-12-01;08:00;130;80;;Hochnormal \/ High-normal;/);
});
