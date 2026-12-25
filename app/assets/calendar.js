/* Calendar for choosing a period: tap the first and the last day. Days with readings have a dot. The same file serves both diaries. */
window.Calendar = function (box) {
  'use strict';
  const pad = (n) => String(n).padStart(2, '0'), iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const parts = (s) => { const a = s.split('-').map(Number); return [a[0], a[1] - 1, a[2]]; };
  const SUN = ['ja', 'ko', 'hi', 'pt', 'id'];
  /* 0 = Sunday. The device knows best; older engines get a short table. */
  function firstDay(code) {
    const nav = String(navigator.language || '');
    if (nav.toLowerCase().split('-')[0] === code) {
      try { const l = new Intl.Locale(nav), w = l.getWeekInfo ? l.getWeekInfo() : l.weekInfo; if (w) return w.firstDay % 7; } catch (e) { /* the table below */ }
      if (code === 'en') return /-(US|CA)$/i.test(nav) || nav.length === 2 ? 0 : 1;
    }
    return code === 'ar' ? 6 : SUN.indexOf(code) >= 0 ? 0 : 1;
  }
  const arrow = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  /* o: lang, text {title, from, to, prev, next, month, ok, cancel}, date(iso), count(from, to), days: Set, min, today, from, to. Resolves to {from, to} or null. */
  return function pick(o) {
    const t = o.text, loc = (o.lang === 'en' ? 'en-GB' : o.lang) + '-u-ca-gregory-nu-latn', first = firstDay(o.lang);
    const F = (x) => new Intl.DateTimeFormat(loc, x), fMonth = F({ month: 'long', year: 'numeric' }), fDay = F({ day: 'numeric', month: 'long', year: 'numeric' }), fWeek = F({ weekday: o.lang === 'ar' ? 'narrow' : 'short' });
    const min = o.min && o.min < o.today ? o.min : o.today;
    let from = o.from || '', to = o.to || '', view = parts(to || o.last || o.today).slice(0, 2);
    box.innerHTML = `<h2></h2><div class="calft"><div><span></span><b></b></div><div><span></span><b></b></div></div>
      <div class="calnav"><button class="btn" data-go="-1">${arrow('M15 5l-7 7l7 7')}</button><b aria-live="polite"></b><button class="btn" data-go="1">${arrow('M9 5l7 7l-7 7')}</button></div>
      <div class="calgrid calweek" aria-hidden="true"></div><div class="calgrid" id="calDays"></div>
      <div class="calsum"><button class="btn" id="calMonth"></button><span aria-live="polite"></span></div>
      <div class="actions"><button class="btn" value="no"></button><button class="btn main" value="yes"></button></div>`;
    const q = (s) => box.querySelector(s), all = (s) => box.querySelectorAll(s), days = q('#calDays');
    q('h2').textContent = t.title; all('.calft span')[0].textContent = t.from; all('.calft span')[1].textContent = t.to;
    q('[data-go="-1"]').setAttribute('aria-label', t.prev); q('[data-go="1"]').setAttribute('aria-label', t.next);
    q('#calMonth').textContent = t.month; q('[value=no]').textContent = t.cancel; q('[value=yes]').textContent = t.ok;
    for (let i = 0; i < 7; i++) { const e = document.createElement('span'); e.textContent = fWeek.format(new Date(2023, 0, 1 + ((first + i) % 7))); q('.calweek').appendChild(e); }

    const key = (y, m) => y * 12 + m, end = () => to || from;
    const last = (y, m) => new Date(y, m + 1, 0).getDate();
    function draw() {
      const y = view[0], m = view[1], a = parts(min), z = parts(o.today);
      q('.calnav b').textContent = fMonth.format(new Date(y, m, 1)).replace(/ [рг]\.$/, '');
      q('[data-go="-1"]').disabled = key(y, m) <= key(a[0], a[1]); q('[data-go="1"]').disabled = key(y, m) >= key(z[0], z[1]);
      let h = '';
      for (let i = 1, n = last(y, m); i <= n; i++) {
        const d = iso(y, m, i), on = from && d >= from && d <= end(), c = [o.days.has(d) ? 'has' : '', on ? 'in' : '', on && (d === from || d === end()) ? 'edge' : '', d === o.today ? 'now' : ''].join(' ');
        h += `<button data-d="${d}" class="${c}" aria-pressed="${!!on}" aria-label="${fDay.format(new Date(y, m, i))}"${d > o.today ? ' disabled' : ''}${i === 1 ? ` style="grid-column-start:${((new Date(y, m, 1).getDay() - first + 7) % 7) + 1}"` : ''}>${i}</button>`;
      }
      days.innerHTML = h;
      const f = all('.calft>div'); f[0].className = from && !to ? '' : 'next'; f[1].className = from && !to ? 'next' : '';
      f[0].querySelector('b').textContent = from ? o.date(from) : '–'; f[1].querySelector('b').textContent = to ? o.date(to) : '–';
      q('.calsum span').textContent = from ? o.count(from, end()) : ''; q('[value=yes]').disabled = !from;
    }
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.go) { const d = new Date(view[0], view[1] + Number(b.dataset.go), 1); view = [d.getFullYear(), d.getMonth()]; draw(); }
      else if (b.dataset.d) {
        const d = b.dataset.d;
        if (!from || to) { from = d; to = ''; } else if (d < from) { to = from; from = d; } else to = d;
        draw(); q(`[data-d="${d}"]`).focus();
      } else if (b.id === 'calMonth') { from = iso(view[0], view[1], 1); to = iso(view[0], view[1], last(view[0], view[1])); if (to > o.today) to = o.today; draw(); }
    };
    draw();
    return new Promise((done) => {
      q('[value=yes]').onclick = () => { box.onclose = null; box.close(); done({ from, to: end() }); };
      q('[value=no]').onclick = () => box.close();
      box.onclose = () => done(null);
      box.showModal();
    });
  };
};
