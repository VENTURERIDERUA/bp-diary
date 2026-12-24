/* Turns the finished report (#report) into an A4 PDF. Texts and colours come from the page, so the PDF always matches the report.
   Latin and Cyrillic text is real text in the embedded font. Lines with other scripts or emoji are drawn by the
   device's own fonts, which handle Arabic joining and Hindi ligatures, and are placed as sharp images. */
(function () {
  'use strict';
  const W = 595.28, H = 841.89, M = 40, CW = W - 2 * M, BOTTOM = H - 46, SCALE = 3.5;
  const INK = [23, 34, 42], DIM = [76, 90, 98], LINE = [207, 214, 218];
  const COLS = { 5: [0.24, 0.2, 0.17, 0.27, 0.12], 6: [0.14, 0.085, 0.12, 0.09, 0.245, 0.32] };
  const rgb = (css) => (css.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  const FAMILY = 'Golos,Roboto,"Noto Sans",sans-serif';

  window.reportPdf = function (root, title) {
    const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', compress: true });
    for (const k of ['reg', 'bold']) { doc.addFileToVFS(k + '.ttf', window.PDF_FONTS[k]); doc.addFont(k + '.ttf', 'Golos', k === 'reg' ? 'normal' : 'bold'); }
    doc.setProperties({ title });
    doc.setFont('Golos', 'normal');
    const rtl = root.dir === 'rtl', canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { alpha: false });
    let y = M;

    const known = new Map();
    const plain = (s) => Array.from(s).every((c) => {
      if (!known.has(c)) known.set(c, c.length === 1 && doc.getFont().metadata.characterToGlyph(c.charCodeAt(0)) > 0);
      return known.get(c);
    });
    const font = (bold, size) => { doc.setFont('Golos', bold ? 'bold' : 'normal'); doc.setFontSize(size); };
    const css = (l, k) => `${l.bold ? 600 : 400} ${l.size * k}px ${FAMILY}`;

    /* Line breaking for text that the device draws: at spaces, and between any two Chinese or Japanese characters. */
    function breakLines(s, w, style) {
      ctx.font = css(style, 4);
      const wide = (t) => ctx.measureText(t).width / 4 > w;
      const parts = s.match(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff](?:[\u3001\u3002\uff00-\uff0f\uff1a-\uff20\u300d\u300f\u201d\u30fc\u3063\u30c3]|[、。，：；？！）」])*|\s+|[^\s\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]+/g) || [];
      const out = [];
      let cur = '';
      for (let p of parts) {
        if (cur && wide((cur + p).trim())) { out.push(cur.trim()); cur = ''; }
        while (wide(p.trim())) { const a = Array.from(p); let n = a.length - 1; while (n > 1 && wide(a.slice(0, n).join(''))) n--; out.push(a.slice(0, n).join('')); p = a.slice(n).join(''); }
        cur += p;
      }
      if (cur.trim()) out.push(cur.trim());
      return out;
    }
    /* dir "auto" (the user's own words): the first letter decides */
    function wrap(text, w, bold, size, color, dir) {
      if (dir === 'auto') dir = /^[^A-Za-z\u00c0-\u058f\u0900-\uffef]*[\u0590-\u08ff]/.test(text) ? 'rtl' : 'ltr';
      const s = text.replace(/\s+/g, ' ').trim(), st = { bold, size, color, dir };
      if (!s) return [];
      font(bold, size);
      const vec = plain(s);
      return (vec ? doc.splitTextToSize(s, w) : breakLines(s, w, st)).map((t) => Object.assign({ t, vec }, st));
    }
    const lh = (l) => l.size * (l.vec ? 1.32 : 1.45);
    const height = (ls) => ls.reduce((a, l) => a + lh(l), 0);

    const images = new Map();
    function image(l) {
      const key = [l.t, l.bold, l.size, l.color, l.dir].join('|');
      if (images.has(key)) return images.get(key);
      ctx.font = css(l, SCALE);
      /* Embedding marks set the direction: old canvases have no "direction" property. */
      const t = (l.dir === 'rtl' ? '\u202b' : '\u202a') + l.t + '\u202c', w = Math.ceil(ctx.measureText(t).width) + 4, h = Math.ceil(l.size * SCALE * 1.5);
      canvas.width = w; canvas.height = h;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      ctx.font = css(l, SCALE); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = `rgb(${l.color.join(',')})`;
      ctx.fillText(t, 2, l.size * SCALE * 1.1);
      const im = { src: canvas.toDataURL('image/png'), w: w / SCALE, h: h / SCALE, id: 'i' + images.size };
      images.set(key, im);
      return im;
    }
    /* x is the distance from the edge where reading starts */
    function put(lines, x, top) {
      for (const l of lines) {
        if (l.vec) { font(l.bold, l.size); doc.setTextColor.apply(doc, l.color); doc.text(l.t, rtl ? W - x : x, top + l.size, { align: rtl ? 'right' : 'left' }); }
        else { const im = image(l); doc.addImage(im.src, 'PNG', rtl ? W - x - im.w : x, top, im.w, im.h, im.id, 'FAST'); }
        top += lh(l);
      }
      return top;
    }
    const page = () => { doc.addPage(); y = M; };
    const room = (h) => { if (y + h > BOTTOM && y > M) page(); };
    const own = (el) => Array.from(el.childNodes).filter((n) => n.nodeType === 3 || !n.matches('.l2,.note-line,.bp')).map((n) => n.textContent).join('');

    /* Main text, the second language smaller below it, then the note */
    function lines(el, w, bold, size, size2) {
      const out = wrap(own(el), w, bold, size, INK, root.dir), b = el.querySelector('.l2'), note = el.querySelector('.note-line');
      if (b) out.push.apply(out, wrap(b.textContent, w, false, size2, DIM, b.dir));
      if (note) out.push.apply(out, wrap(note.textContent, w, false, size, INK, 'auto'));
      return out;
    }
    const box = (svg) => svg.getAttribute('viewBox').split(' ').map(Number);
    const chartHeight = (svg) => { const b = box(svg); return (b[3] * CW) / b[2] + 6; };
    function heading(el) {
      const big = el.tagName === 'H1', ls = lines(el, CW, true, big ? 18 : 12, big ? 13 : 9.5), next = el.nextElementSibling, svg = next && next.querySelector('svg');
      if (!big) y += 12;
      room(height(ls) + (svg ? chartHeight(svg) : 80));
      y = put(ls, M, y) + 5;
    }
    function para(el) {
      const bold = !!el.querySelector('b'), small = !!el.closest('.foot'), second = el.className === 'l2';
      for (const l of wrap(el.textContent, CW, bold, small ? 8 : 9.5, second || small ? DIM : INK, el.dir || root.dir)) { room(lh(l)); y = put([l], M, y); }
      y += 3;
    }
    function table(el) {
      const rows = Array.from(el.rows), widths = COLS[rows[0].cells.length].map((k) => k * CW), PAD = 4;
      const measure = (tr) => {
        const head = !!tr.closest('thead');
        const cells = Array.from(tr.cells).map((td, i) => { const chip = td.querySelector('.bp'); return chip ? { chip } : { ls: lines(td, widths[i] - 8, head || !!td.querySelector('.pf'), head ? 8.5 : 9, 7.8) }; });
        return { head, cells, h: Math.max.apply(null, cells.map((c) => (c.chip ? 15 : height(c.ls)))) + 2 * PAD };
      };
      const paint = (r) => {
        let x = M;
        r.cells.forEach((c, i) => {
          if (c.chip) {
            const st = getComputedStyle(c.chip), left = rtl ? W - x - 48 : x;
            doc.setFillColor.apply(doc, rgb(st.backgroundColor)); doc.roundedRect(left, y + PAD - 1.5, 48, 15, 3.5, 3.5, 'F');
            font(true, 9.5); doc.setTextColor.apply(doc, rgb(st.color)); doc.text(c.chip.textContent, left + 24, y + PAD + 9.3, { align: 'center' });
          } else put(c.ls, x, y + PAD);
          x += widths[i];
        });
        y += r.h;
        doc.setDrawColor.apply(doc, r.head ? INK : LINE); doc.setLineWidth(r.head ? 1 : 0.6); doc.line(M, y, W - M, y);
      };
      const head = measure(rows[0]);
      paint(head);
      for (const tr of rows.slice(1)) {
        const r = measure(tr);
        if (y + r.h > BOTTOM) { page(); paint(head); }
        paint(r);
      }
      y += 8;
    }
    function chart(svg) {
      const k = CW / box(svg)[2], h = chartHeight(svg);
      room(h);
      const n = (e, a) => Number(e.getAttribute(a)) * k, X = (e, a) => M + n(e, a), Y = (e, a) => y + n(e, a);
      for (const e of Array.from(svg.children)) {
        if (e.getAttribute('visibility') === 'hidden') continue;
        if (e.tagName === 'line') {
          const goal = e.classList.contains('goal');
          doc.setDrawColor.apply(doc, goal ? INK : LINE); doc.setLineWidth(goal ? 1.1 : 0.6); doc.setLineDashPattern(goal ? [4, 3] : [], 0);
          doc.line(X(e, 'x1'), Y(e, 'y1'), X(e, 'x2'), Y(e, 'y2')); doc.setLineDashPattern([], 0);
        } else if (e.tagName === 'rect') {
          const w = n(e, 'width'), hh = Math.max(n(e, 'height'), 1), r = Math.min(n(e, 'rx'), w / 2, hh / 2);
          doc.setFillColor.apply(doc, rgb(getComputedStyle(e).fill)); doc.roundedRect(X(e, 'x'), Y(e, 'y'), w, hh, r, r, 'F');
        } else if (e.tagName === 'text') {
          const goal = e.classList.contains('goalt');
          font(goal, 9); doc.setTextColor.apply(doc, goal ? INK : DIM);
          doc.text(e.textContent, X(e, 'x'), Y(e, 'y'), { align: { end: 'right', middle: 'center' }[e.getAttribute('text-anchor')] || 'left' });
        }
      }
      y += h;
    }
    (function walk(el) {
      for (const c of Array.from(el.children)) {
        if (/^H[12]$/.test(c.tagName)) heading(c);
        else if (c.tagName === 'P') para(c);
        else if (c.tagName === 'TABLE') table(c);
        else if (c.tagName === 'svg') chart(c);
        else { if (/foot|gap/.test(c.className)) y += 6; walk(c); }
      }
    })(root);

    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) { doc.setPage(i); font(false, 8); doc.setTextColor.apply(doc, DIM); doc.text(`${i} / ${total}`, rtl ? M : W - M, H - 24, { align: rtl ? 'left' : 'right' }); }
    return doc.output('datauristring').split('base64,')[1];
  };
})();
