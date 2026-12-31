/* Перетворює готовий звіт (#report) на PDF формату A4. Тексти й кольори беремо зі сторінки, тому PDF завжди збігається зі звітом. */
(function () {
  'use strict';
  const W = 595.28, H = 841.89, M = 40, CW = W - 2 * M, BOTTOM = H - 46;
  const INK = [23, 34, 42], DIM = [76, 90, 98], LINE = [207, 214, 218], SOFT = [240, 243, 244];
  const COLS = { 5: [0.24, 0.2, 0.17, 0.27, 0.12], 6: [0.135, 0.075, 0.12, 0.08, 0.235, 0.355] };
  const rgb = (css) => (css.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);

  window.reportPdf = function (root, title) {
    const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', compress: true });
    for (const k of ['reg', 'bold']) { doc.addFileToVFS(k + '.ttf', window.PDF_FONTS[k]); doc.addFont(k + '.ttf', 'Golos', k === 'reg' ? 'normal' : 'bold'); }
    doc.setProperties({ title });
    let y = M;

    const known = new Map();
    /* Символи, яких немає у шрифті (емодзі тощо), пропускаємо, щоб не друкувати порожні квадрати. */
    const clean = (s) => Array.from(s.replace(/\s+/g, ' ').trim()).filter((c) => {
      if (!known.has(c)) known.set(c, c.length === 1 && doc.getFont().metadata.characterToGlyph(c.charCodeAt(0)) > 0);
      return known.get(c);
    }).join('').replace(/ {2,}/g, ' ').trim();
    const font = (bold, size) => { doc.setFont('Golos', bold ? 'bold' : 'normal'); doc.setFontSize(size); };
    const wrap = (text, w, bold, size, color) => { font(bold, size); const s = clean(text); return s ? doc.splitTextToSize(s, w).map((t) => ({ t, bold, size, color })) : []; };
    const lh = (l) => l.size * 1.32;
    const height = (ls) => ls.reduce((a, l) => a + lh(l), 0);
    function put(lines, x, top) {
      for (const l of lines) { font(l.bold, l.size); doc.setTextColor(...l.color); doc.text(l.t, x, top + l.size); top += lh(l); }
      return top;
    }
    const room = (h) => { if (y + h > BOTTOM && y > M) { doc.addPage(); y = M; } };
    const own = (el) => Array.from(el.childNodes).filter((n) => n.nodeType === 3 || !n.matches('.en,.note-line,.bp')).map((n) => n.textContent).join('');

    /* Основний текст, під ним англійський дрібніше, далі примітка */
    function lines(el, w, bold, size, enSize) {
      const out = wrap(own(el), w, bold, size, INK), en = el.querySelector('.en'), note = el.querySelector('.note-line');
      if (en) out.push(...wrap(en.textContent, w, false, enSize, DIM));
      if (note) out.push(...wrap(note.textContent, w, false, size, INK));
      return out;
    }
    function heading(el) {
      const big = el.tagName === 'H1', ls = lines(el, CW, true, big ? 18 : 12, big ? 13 : 9.5), next = el.nextElementSibling;
      const svg = next && next.querySelector('svg');
      if (!big) y += 12;
      room(height(ls) + (svg ? chartHeight(svg) + 5 : 80));
      y = put(ls, M, y) + 5;
    }
    function para(el) {
      const b = el.querySelector('b'), small = !!el.closest('.foot');
      const ls = wrap(el.textContent, CW, !!b && b.textContent === el.textContent, small ? 8 : 9.5, el.className === 'enp' || small ? DIM : INK);
      for (const l of ls) { room(lh(l)); y = put([l], M, y); }
      y += 3;
    }
    function table(el) {
      const rows = Array.from(el.rows), widths = COLS[rows[0].cells.length].map((k) => k * CW), IN = el.classList.contains('avg') ? 7 : 0;
      const measure = (tr) => {
        const head = !!tr.closest('thead'), sum = tr.classList.contains('whole'), PAD = sum ? 7 : 4;
        const cells = Array.from(tr.cells).map((td, i) => { const chip = td.querySelector('.bp'); return chip ? { chip } : { ls: lines(td, widths[i] - 8 - (i ? 0 : IN), head || sum || !!td.querySelector('.pf'), head ? 8.5 : sum ? 10.5 : 9, 7.8) }; });
        const inner = Math.max(...cells.map((c) => (c.chip ? (sum ? 21 : 15) : height(c.ls))));
        return { head, sum, PAD, cells, inner, h: inner + 2 * PAD };
      };
      const paint = (r) => {
        let x = M; const PAD = r.PAD;
        if (r.sum) { doc.setFillColor(...SOFT); doc.rect(M, y, CW, r.h, 'F'); }
        r.cells.forEach((c, i) => {
          if (c.chip) {
            const st = getComputedStyle(c.chip);
            const w = r.sum ? 66 : 48, h = r.sum ? 21 : 15, top = r.sum ? y + (r.h - h) / 2 : y + PAD - 1.5;
            doc.setFillColor(...rgb(st.backgroundColor)); doc.roundedRect(x, top, w, h, 3.5, 3.5, 'F');
            font(true, r.sum ? 13.5 : 9.5); doc.setTextColor(...rgb(st.color)); doc.text(c.chip.textContent, x + w / 2, top + (r.sum ? 15.3 : 10.8), { align: 'center' });
          } else put(c.ls, x + (i ? 0 : IN), y + PAD + (r.sum ? (r.inner - height(c.ls)) / 2 : 0));
          x += widths[i];
        });
        y += r.h;
        doc.setDrawColor(...(r.head || r.sum ? INK : LINE)); doc.setLineWidth(r.head || r.sum ? 1 : 0.6); doc.line(M, y, W - M, y);
      };
      const head = measure(rows[0]);
      paint(head);
      for (const tr of rows.slice(1)) {
        const r = measure(tr);
        if (y + r.h > BOTTOM) { doc.addPage(); y = M; paint(head); }
        paint(r);
      }
      y += 8;
    }
    const box = (svg) => svg.getAttribute('viewBox').split(' ').map(Number);
    const chartHeight = (svg) => { const b = box(svg); return (b[3] * CW) / b[2] + 6; };
    function chart(svg) {
      const k = CW / box(svg)[2], h = chartHeight(svg);
      room(h);
      const n = (e, a) => Number(e.getAttribute(a)) * k, X = (e, a) => M + n(e, a), Y = (e, a) => y + n(e, a);
      for (const e of svg.children) {
        if (e.getAttribute('visibility') === 'hidden') continue;
        if (e.tagName === 'line') {
          const goal = e.classList.contains('goal');
          doc.setDrawColor(...(goal ? INK : LINE)); doc.setLineWidth(goal ? 1.1 : 0.6); doc.setLineDashPattern(goal ? [4, 3] : [], 0);
          doc.line(X(e, 'x1'), Y(e, 'y1'), X(e, 'x2'), Y(e, 'y2')); doc.setLineDashPattern([], 0);
        } else if (e.tagName === 'rect') {
          const w = n(e, 'width'), hh = Math.max(n(e, 'height'), 1), r = Math.min(n(e, 'rx'), w / 2, hh / 2);
          doc.setFillColor(...rgb(getComputedStyle(e).fill)); doc.roundedRect(X(e, 'x'), Y(e, 'y'), w, hh, r, r, 'F');
        } else if (e.tagName === 'polyline') {
          const p = e.getAttribute('points').split(' ').map((q) => q.split(',').map((v) => Number(v) * k));
          doc.setDrawColor(...(e.classList.contains('ls') ? INK : DIM)); doc.setLineWidth(2 * k); doc.setLineJoin('round');
          for (let i = 1; i < p.length; i++) doc.line(M + p[i - 1][0], y + p[i - 1][1], M + p[i][0], y + p[i][1]);
        } else if (e.tagName === 'circle') {
          const ring = e.classList.contains('pr'), bp = e.classList.contains('bd');
          doc.setFillColor(...(ring ? [255, 255, 255] : bp ? rgb(getComputedStyle(e).fill) : DIM));
          doc.setDrawColor(...(ring ? INK : [255, 255, 255])); doc.setLineWidth((ring ? 3 : 2) * k);
          doc.circle(X(e, 'cx'), Y(e, 'cy'), n(e, 'r'), bp ? 'F' : 'FD');
        } else if (e.tagName === 'text') {
          const goal = e.classList.contains('goalt');
          font(goal, 9); doc.setTextColor(...(goal ? INK : DIM));
          doc.text(e.textContent, X(e, 'x'), Y(e, 'y'), { align: { end: 'right', middle: 'center' }[e.getAttribute('text-anchor')] || 'left' });
        }
      }
      y += h;
    }
    (function walk(el) {
      for (const c of el.children) {
        if (/^H[12]$/.test(c.tagName)) heading(c);
        else if (c.tagName === 'P') para(c);
        else if (c.tagName === 'TABLE') table(c);
        else if (c.tagName === 'svg') chart(c);
        else { if (/foot|gap/.test(c.className)) y += 6; walk(c); }
      }
    })(root);

    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) { doc.setPage(i); font(false, 8); doc.setTextColor(...DIM); doc.text(`${i} / ${total}`, W - M, H - 24, { align: 'right' }); }
    return doc.output('datauristring').split('base64,')[1];
  };
})();
