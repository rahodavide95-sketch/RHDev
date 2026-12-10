/* [RH] Payslip — testo del PDF con le posizioni, pagina per pagina (da pdf.js).
   Coordinate in punti, origine in alto a sinistra; y = linea di base del testo. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BPExtract = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function mul(m, n) {
    return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  }
  async function extractPages(pdf) {
    const pages = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const t = mul(vp.transform, it.transform);
        const fh = Math.hypot(t[2], t[3]) || Math.abs(it.height) || 8;
        const horizontal = Math.abs(t[1]) < 0.01 * Math.abs(t[0] || 1);
        if (!horizontal) continue; // testo ruotato (timbri, scritte di lato): non serve
        items.push({ s: it.str, x: t[4], y: t[5], w: Math.abs(it.width * (vp.scale || 1)), h: fh });
      }
      pages.push({ w: vp.width, h: vp.height, items });
    }
    return pages;
  }
  return { extractPages };
});
