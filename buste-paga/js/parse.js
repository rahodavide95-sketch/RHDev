/* [RH] Payslip — lettura di una busta paga.
   Entra il testo del PDF con le posizioni (estratto da pdf.js, vedi extractPages in app.js),
   esce la busta paga in dati: periodo, dipendente, voci, totali, ferie e permessi.
   Nessuna dipendenza: gira nel browser e in Node (test). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BPParse = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MONTHS = ['GENNAIO', 'FEBBRAIO', 'MARZO', 'APRILE', 'MAGGIO', 'GIUGNO', 'LUGLIO', 'AGOSTO', 'SETTEMBRE', 'OTTOBRE', 'NOVEMBRE', 'DICEMBRE'];
  const MONTH_SHORT = ['GEN', 'FEB', 'MAR', 'APR', 'MAG', 'GIU', 'LUG', 'AGO', 'SET', 'OTT', 'NOV', 'DIC'];

  /* ---------------- testo ---------------- */
  function norm(s) {
    return String(s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[’‘`´]/g, "'").replace(/ /g, ' ')
      .toUpperCase().replace(/\s+/g, ' ').trim();
  }
  const clean = s => norm(s).replace(/\s*[:€]+\s*$/, '').trim();

  /* ---------------- numeri ---------------- */
  const UNITS = { GG: 'gg', 'GG.': 'gg', G: 'gg', GIORNI: 'gg', H: 'ore', 'H.': 'ore', HH: 'ore', ORE: 'ore', '%': '%', KM: 'km', NR: 'n', 'N.': 'n', N: 'n' };
  const RE_IT = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/;
  const RE_EN = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/;

  function parseNum(raw, fmt) {
    let s = String(raw).trim().replace(/\s/g, '');
    if (!s) return null;
    let unit = null, neg = false;
    s = s.replace(/^(€|EUR)/i, '').replace(/(€|EUR)$/i, '');
    if (/%$/.test(s)) { unit = '%'; s = s.slice(0, -1); }
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/^[-−–]/.test(s)) { neg = true; s = s.slice(1); }
    else if (/^\+/.test(s)) s = s.slice(1);
    if (/[-−–]$/.test(s)) { neg = true; s = s.slice(0, -1); }
    else if (/\+$/.test(s)) s = s.slice(0, -1);
    if (!s) return null;
    const re = fmt === 'en' ? RE_EN : RE_IT;
    const m = re.exec(s);
    if (!m) return null;
    const intPart = m[1].replace(fmt === 'en' ? /,/g : /\./g, '');
    const v = Number(intPart + (m[2] ? '.' + m[2] : ''));
    if (!isFinite(v)) return null;
    return { v: neg ? -v : v, unit, dec: m[2] ? m[2].length : 0 };
  }

  function detectFormat(pages) {
    let itN = 0, enN = 0;
    for (const p of pages) for (const it of p.items) {
      const s = it.s;
      itN += (s.match(/\d,\d{2}(?!\d)/g) || []).length;
      enN += (s.match(/\d\.\d{2}(?!\d)/g) || []).length;
    }
    return enN > itN * 2 && enN > 3 ? 'en' : 'it';
  }

  /* ---------------- righe e celle ---------------- */
  // Ogni elemento di testo viene diviso in parole con una posizione stimata,
  // le parole si raggruppano in righe (stessa altezza) e poi in celle.
  function tokenize(items) {
    const toks = [];
    for (const it of items) {
      const s = it.s.replace(/ /g, ' ');
      if (!s.trim()) continue;
      const len = s.length || 1;
      const cw = (it.w || len * it.h * 0.5) / len;
      const re = /\S+/g;
      let m;
      while ((m = re.exec(s))) {
        toks.push({ s: m[0], x0: it.x + m.index * cw, x1: it.x + (m.index + m[0].length) * cw, y: it.y, h: it.h || 8 });
      }
    }
    return toks;
  }

  function groupRows(toks) {
    const sorted = toks.slice().sort((a, b) => a.y - b.y || a.x0 - b.x0);
    const rows = [];
    for (const t of sorted) {
      const tol = Math.max(1.6, t.h * 0.35);
      let row = null;
      for (let i = rows.length - 1; i >= 0 && i >= rows.length - 3; i--) {
        if (Math.abs(rows[i].y - t.y) <= tol) { row = rows[i]; break; }
      }
      if (!row) { row = { y: t.y, h: t.h, toks: [] }; rows.push(row); }
      row.toks.push(t);
      row.h = Math.max(row.h, t.h);
    }
    rows.sort((a, b) => a.y - b.y);
    return rows;
  }

  function buildCells(row, fmt) {
    const toks = row.toks.slice().sort((a, b) => a.x0 - b.x0);
    const cells = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      const up = norm(t.s);
      if (up === '€' || up === 'EUR') continue;
      const num = parseNum(t.s, fmt);
      const last = cells[cells.length - 1];
      if (num) {
        cells.push({ text: t.s, x0: t.x0, x1: t.x1, y: row.y, h: t.h, num });
        continue;
      }
      // unità dopo un numero (26,00 GG / 9,19 %)
      if (last && last.num && !last.num.unit && UNITS[up] && t.x0 - last.x1 < t.h * 1.2) {
        last.num.unit = UNITS[up]; last.text += ' ' + t.s; last.x1 = t.x1;
        continue;
      }
      const gap = last ? t.x0 - last.x1 : Infinity;
      if (last && !last.num && gap < Math.max(2.5, t.h * 0.75)) {
        last.text += (gap > t.h * 0.12 ? ' ' : '') + t.s; last.x1 = t.x1;
      } else {
        cells.push({ text: t.s, x0: t.x0, x1: t.x1, y: row.y, h: t.h, num: null });
      }
    }
    for (const c of cells) { c.n = norm(c.text); c.k = clean(c.text); }
    return cells;
  }

  function layout(pages) {
    const fmt = detectFormat(pages);
    const out = pages.map((p, pi) => {
      const rows = groupRows(tokenize(p.items)).map(r => ({ y: r.y, h: r.h, page: pi, cells: buildCells(r, fmt) }));
      rows.forEach((r, i) => { r.i = i; r.text = r.cells.map(c => c.text).join(' '); r.n = norm(r.text); });
      return { w: p.w, h: p.h, rows };
    });
    return { fmt, pages: out };
  }

  /* ---------------- etichette ---------------- */
  // tipo: n = numero, t = testo. g: gruppo dove finisce il valore.
  const LABELS = [
    // dipendente e azienda
    { k: 'name', g: 'emp', t: 't', re: /^(COGNOME E NOME|COGNOME NOME|NOME E COGNOME|NOMINATIVO|DIPENDENTE|LAVORATORE|COGNOME\/NOME)$/ },
    { k: 'matricola', g: 'emp', t: 't', re: /^(MATRICOLA|MATR\.?|N\.? MATRICOLA|COD\.? DIPENDENTE|CODICE DIPENDENTE)$/ },
    { k: 'cf', g: 'emp', t: 't', re: /^(CODICE FISCALE|COD\.? FISCALE|C\.? ?F\.?)$/ },
    { k: 'livello', g: 'emp', t: 't', re: /^(LIVELLO|LIV\.?|CATEGORIA|LIVELLO INQUADRAMENTO|INQUADRAMENTO)$/ },
    { k: 'qualifica', g: 'emp', t: 't', re: /^(QUALIFICA|MANSIONE|QUAL\.?)$/ },
    { k: 'assunzione', g: 'emp', t: 't', re: /^(DATA ASSUNZIONE|DATA DI ASSUNZIONE|ASSUNZIONE|DATA ASS\.?|ASSUNTO IL|DT\.? ASSUNZIONE)$/ },
    { k: 'partTime', g: 'emp', t: 'n', re: /^(PART[- ]?TIME( %)?|% PART[- ]?TIME|P\.? ?T\.? ?%|PERC\.? PART[- ]?TIME)$/ },
    { k: 'ccnl', g: 'emp', t: 't', re: /^(CCNL|C\.C\.N\.L\.?|CONTRATTO|CONTRATTO APPLICATO)$/ },
    { k: 'company', g: 'co', t: 't', re: /^(AZIENDA|DITTA|RAGIONE SOCIALE|DATORE DI LAVORO|SOCIETA)$/ },
    // elementi fissi della retribuzione
    { k: 'base', g: 'fix', t: 'n', re: /^(PAGA BASE|MINIMO TABELLARE|MINIMO CONTRATTUALE|RETRIBUZIONE BASE|MINIMO)$/ },
    { k: 'cont', g: 'fix', t: 'n', re: /^(CONTINGENZA|IND\.? CONTINGENZA|INDENNITA DI CONTINGENZA)$/ },
    { k: 'edr', g: 'fix', t: 'n', re: /^(E\.? ?D\.? ?R\.?|ELEMENTO DISTINTO( DELLA RETRIBUZIONE)?)$/ },
    { k: 'scatti', g: 'fix', t: 'n', re: /^(SCATTI|SCATTI ANZ\.?|SCATTI ANZIANITA|SCATTI DI ANZIANITA|N\.? SCATTI)$/ },
    { k: 'sm', g: 'fix', t: 'n', re: /^(SUPERMINIMO|SUPERMIN\.?|SUPER MINIMO|AD PERSONAM|ASSEGNO AD PERSONAM|SUPERMINIMO INDIVIDUALE)$/ },
    { k: 'terzo', g: 'fix', t: 'n', re: /^(TERZO ELEMENTO|3\.? ?ELEMENTO|ELEMENTO PEREQUATIVO)$/ },
    { k: 'fixedTot', g: 'fix', t: 'n', re: /^(TOTALE RETRIBUZIONE|TOT\.? RETRIBUZIONE|TOT\.? RETRIB\.?|RETRIBUZIONE MENSILE|RETRIBUZIONE CONTRATTUALE|TOTALE ELEMENTI( FISSI)?)$/ },
    // totali e fisco
    { k: 'competenze', g: 'tot', t: 'n', re: /^(TOTALE COMPETENZE|TOT\.? COMPETENZE|TOTALE ASSEGNI|TOTALE LORDO)$/ },
    { k: 'trattenute', g: 'tot', t: 'n', re: /^(TOTALE TRATTENUTE|TOT\.? TRATTENUTE|TOTALE RITENUTE|TOT\.? RITENUTE)$/ },
    { k: 'netto', g: 'tot', t: 'n', re: /^(NETTO( DEL MESE| IN BUSTA| A PAGARE| DA PAGARE| BUSTA| MESE| PAGATO| RETRIBUZIONE| A CREDITO)?|TOTALE NETTO|NETTO DA CORRISPONDERE)$/ },
    { k: 'arrPrec', g: 'tot', t: 'n', re: /^(ARR(OTONDAMENTO|\.)? ?(PREC(\.|EDENTE)?|MESE PREC(\.|EDENTE)?|M\.? ?P\.?))$/ },
    { k: 'arrAtt', g: 'tot', t: 'n', re: /^(ARR(OTONDAMENTO|\.)? ?(ATTUALE|MESE|CORRENTE|ATT\.?|M\.? ?C\.?)?)$/ },
    { k: 'impInps', g: 'tot', t: 'n', re: /^(IMPONIBILE (INPS|PREVIDENZIALE|CONTRIBUTIVO|CONTRIBUTI)|IMP\.? ?(INPS|PREV\.?|PREVIDENZIALE)|RETRIBUZIONE IMPONIBILE)$/ },
    { k: 'contribInps', g: 'tot', t: 'n', re: /^(TOT\.? CONTRIBUTI|TOTALE CONTRIBUTI|CONTRIBUTI (INPS|PREVIDENZIALI)|RITENUTE PREVIDENZIALI|CONTRIBUTI A CARICO DIPENDENTE)$/ },
    { k: 'impIrpef', g: 'tot', t: 'n', re: /^(IMPONIBILE (IRPEF|FISCALE)|IMP\.? ?(IRPEF|FISC\.?|FISCALE))$/ },
    { k: 'irpefLorda', g: 'tot', t: 'n', re: /^(IRPEF LORDA|IMPOSTA LORDA|RITENUTA LORDA)$/ },
    { k: 'detrazioni', g: 'tot', t: 'n', re: /^(TOT\.? DETRAZIONI|TOTALE DETRAZIONI|DETRAZIONI( TOTALI| D'IMPOSTA| SPETTANTI)?)$/ },
    { k: 'irpefNetta', g: 'tot', t: 'n', re: /^(IRPEF NETTA|IMPOSTA NETTA|RITENUTA NETTA|IRPEF TRATTENUTA)$/ },
    { k: 'irpefPagata', g: 'prog', t: 'n', re: /^(IRPEF PAGATA|IRPEF VERSATA|IRPEF TRATTENUTA ANNO)$/ },
    { k: 'tfrRetrib', g: 'tfr', t: 'n', re: /^(RETRIB(\.|UZIONE)? UTILE( TFR| T\.F\.R\.)?|IMPONIBILE TFR|RETRIB\.? UTILE T\.?F\.?R\.?)$/ },
    { k: 'tfrQuota', g: 'tfr', t: 'n', re: /^(QUOTA (TFR|T\.F\.R\.)( MESE| DEL MESE)?|TFR (DEL )?MESE|ACCANTONAMENTO TFR|QUOTA T\.?F\.?R\.? MESE)$/ },
    { k: 'tfrFondo', g: 'tfr', t: 'n', re: /^(FONDO (TFR|T\.F\.R\.)( AL .*)?|TFR ACCANTONATO|T\.?F\.?R\.? AL .*|F\.DO TFR)$/ },
    { k: 'giorni', g: 'tot', t: 'n', re: /^(GG\.? (LAVORATI|RETRIBUITI|INPS)|GIORNI (LAVORATI|RETRIBUITI|INPS)|GIORNI)$/ },
    { k: 'ore', g: 'tot', t: 'n', re: /^(ORE (LAVORATE|ORDINARIE|RETRIBUITE)|ORE)$/ },
  ];

  function findLabel(cell) {
    if (!cell || cell.num) return null;
    const t = cell.k;
    for (const d of LABELS) {
      if (d.re.test(t)) return { d, inline: null };
    }
    const ci = cell.n.indexOf(':');
    if (ci > 0) {
      const head = cell.n.slice(0, ci).trim(), rest = cell.text.slice(cell.text.indexOf(':') + 1).trim();
      for (const d of LABELS) if (d.re.test(head)) return { d, inline: rest || null };
    }
    return null;
  }

  const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

  function valueFor(pg, row, ci, def, inline, fmt) {
    if (inline) {
      if (def.t === 'n') { const n = parseNum(inline.replace(/\s/g, ''), fmt); if (n) return { v: n.v, unit: n.unit }; }
      else return { v: inline };
    }
    const cell = row.cells[ci];
    const next = row.cells[ci + 1];
    if (next && !findLabel(next) && next.x0 - cell.x1 < 260) {
      if (def.t === 'n' && next.num) return { v: next.num.v, unit: next.num.unit, cell: next };
      if (def.t === 't') return { v: next.text, cell: next };
    }
    // sotto, nella stessa colonna
    const rows = pg.rows;
    for (let r = row.i + 1; r < rows.length && r <= row.i + 2; r++) {
      const rr = rows[r];
      if (rr.y - row.y > Math.max(row.h, 6) * 3.2 + 4) break;
      let best = null, bestO = 0;
      for (const c of rr.cells) {
        const o = overlap(c.x0, c.x1, cell.x0 - 8, cell.x1 + 8);
        if (o > bestO) { best = c; bestO = o; }
      }
      if (best) {
        if (findLabel(best)) break;
        if (def.t === 'n' && best.num) return { v: best.num.v, unit: best.num.unit, cell: best };
        if (def.t === 't') return { v: best.text, cell: best };
        break;
      }
    }
    return null;
  }

  /* ---------------- corpo con le voci ---------------- */
  const COLS = [
    ['code', /^(COD\.?|CODICE|COD\.? ?VOCE|VOCE|CD\.?)$/],
    ['desc', /DESCRIZ|^DESCR\.?$/],
    ['qty', /^(ORE|GG|GIORNI|ORE\/GG|GG\/ORE|ORE ?\/ ?GG|QUANTITA'?|Q\.? ?TA'?|QTA|RIFERIMENTO|RIF\.?|UNITA'?|N\.?|NUMERO|DATO|DATI|ORE GG|ORE O GIORNI|GG\/H|H\/GG)$/],
    ['base', /BASE|UNITARI|TARIFFA|PARAMETRO|^VALORE|PAGA ORARIA|ALIQUOTA|^IMPORTO$|PERCENTUALE|^%$/],
    ['comp', /COMPETENZ|^ASSEGNI|A CREDITO|SPETTANZE/],
    ['trat', /TRATTENUT|RITENUT|A DEBITO/],
  ];

  function headerCols(row) {
    const cols = {};
    for (const c of row.cells) {
      if (c.num) continue;
      for (const [k, re] of COLS) {
        if (!cols[k] && re.test(c.k)) { cols[k] = { x0: c.x0, x1: c.x1, xc: (c.x0 + c.x1) / 2 }; break; }
      }
    }
    return cols;
  }

  const CODE_RE = /^([A-Z]{0,3}\d{1,7}[A-Z]{0,2}|[A-Z]\d{2,6}|\d{1,4}[A-Z]{1,3}\d{0,4})$/;

  function assignCols(nums, cols) {
    // assegnazione in ordine (da sinistra a destra) che minimizza la distanza dalle intestazioni
    const keys = ['qty', 'base', 'comp', 'trat'].filter(k => cols[k]).sort((a, b) => cols[a].xc - cols[b].xc);
    const dist = (n, k) => {
      const c = cols[k];
      const nc = (n.x0 + n.x1) / 2;
      return Math.min(Math.abs(nc - c.xc), Math.abs(n.x1 - c.x1), Math.abs(n.x0 - c.x0));
    };
    const memo = new Map();
    function best(i, j) {
      if (i === nums.length) return { cost: 0, map: [] };
      if (j === keys.length) return { cost: Infinity, map: [] };
      const key = i + ',' + j;
      if (memo.has(key)) return memo.get(key);
      const take = best(i + 1, j + 1);
      const a = { cost: take.cost + dist(nums[i], keys[j]), map: [keys[j]].concat(take.map) };
      const skip = best(i, j + 1);
      const r = a.cost <= skip.cost ? a : skip;
      memo.set(key, r);
      return r;
    }
    const res = best(0, 0);
    if (!isFinite(res.cost)) {
      // più numeri che colonne: si tengono i più vicini
      return nums.map(n => keys.reduce((b, k) => dist(n, k) < dist(n, b) ? k : b, keys[0]));
    }
    return res.map;
  }

  function isTotalRow(row) { return row.cells.some(c => !c.num && /^(TOTAL[EI]|TOT\.)( |$)/.test(c.k)); }
  // fine del corpo: una riga di etichette del piede (due o più), o il netto / gli imponibili da soli
  function stopRow(row, cols) {
    const labels = row.cells.filter(c => {
      const l = findLabel(c);
      return l && l.d.g !== 'emp' && !/^(GIORNI|ORE|MINIMO)$/.test(c.k);
    });
    if (labels.length >= 2) return true;
    if (!labels.length) return false;
    const first = row.cells[0];
    if (cols.code && first && CODE_RE.test(first.k) && first.x1 < (cols.desc ? cols.desc.x0 + 4 : cols.code.x1 + 10)) return false;
    return /^(NETTO|IMP|TOT|ARR)/.test(labels[0].k);
  }

  function parseBody(L) {
    const voci = [], bodyRows = new Set(), totals = {};
    let header = null;
    L.pages.forEach((pg, pi) => {
      let cols = null, hdrRow = null;
      for (const row of pg.rows) {
        if (!cols) {
          const hc = headerCols(row);
          if (hc.comp && hc.trat) { cols = hc; hdrRow = row; header = header || { page: pi, y: row.y }; bodyRows.add(pi + ':' + row.i); }
          continue;
        }
        if (stopRow(row, cols)) break;
        const labelPairs = row.cells.filter(c => findLabel(c)).length;
        if (isTotalRow(row)) {
          if (labelPairs >= 2) break;
          const nums = row.cells.filter(c => c.num);
          const map = assignCols(nums, cols);
          nums.forEach((n, i) => {
            if (map[i] === 'comp') totals.competenze = n.num.v;
            if (map[i] === 'trat') totals.trattenute = n.num.v;
          });
          bodyRows.add(pi + ':' + row.i);
          break;
        }
        bodyRows.add(pi + ':' + row.i);
        const numXs = ['qty', 'base', 'comp', 'trat'].filter(k => cols[k]).map(k => cols[k]);
        const boundary = Math.min.apply(null, numXs.map(c => c.x0)) - 10;
        let code = null;
        const descParts = [], nums = [];
        row.cells.forEach((c, i) => {
          const inCodeCol = cols.code && overlap(c.x0, c.x1, cols.code.x0 - 6, cols.code.x1 + 10) > 0 && (!cols.desc || c.x1 < cols.desc.x0 + 4);
          if (i === 0 && !code && CODE_RE.test(c.k) && !/^\d{1,2}$/.test(c.k) && (inCodeCol || (!cols.code && row.cells.length > 1 && !(c.num && c.num.dec)))) {
            code = c.text.trim(); return;
          }
          if (c.num && c.x1 >= boundary) nums.push(c);
          else descParts.push(c);
        });
        const desc = descParts.map(c => c.text).join(' ').replace(/\s+/g, ' ').trim();
        if (!desc && !code) continue;
        if (!nums.length && !code) {
          const prev = voci[voci.length - 1];
          if (prev && row.y - prev.y < row.h * 2.2 && prev.page === pi) { prev.desc += ' ' + desc; prev.yb = row.y; }
          continue;
        }
        const v = { code, desc, qty: null, unit: null, base: null, comp: null, trat: null, page: pi, y: row.y, yb: row.y, h: row.h,
          x0: Math.min.apply(null, row.cells.map(c => c.x0)), x1: Math.max.apply(null, row.cells.map(c => c.x1)) };
        const map = assignCols(nums, cols);
        nums.forEach((n, i) => {
          const k = map[i];
          if (k === 'qty') { v.qty = n.num.v; v.unit = n.num.unit; }
          else if (k === 'base') { v.base = n.num.v; if (n.num.unit === '%') v.baseUnit = '%'; }
          else if (k === 'comp') v.comp = n.num.v;
          else if (k === 'trat') v.trat = n.num.v;
        });
        // percentuale scritta nella colonna quantità: è un'aliquota
        if (v.qty != null && v.unit === '%') v.rate = v.qty;
        voci.push(v);
      }
    });
    return { voci, bodyRows, totals, header };
  }

  /* ---------------- ferie e permessi ---------------- */
  const COUNTERS = [
    ['ferie', /^FERIE( \((GG|GIORNI|ORE|H)\)| (GG|GIORNI|ORE|H)\.?)?$/],
    ['rol', /^(PERMESSI|PERMESSI R\.?O\.?L\.?|R\.?O\.?L\.?|P\.?A\.?R\.?|PERMESSI RETRIBUITI|RIDUZIONE ORARIO( DI LAVORO)?|PERMESSI ANNUI RETRIBUITI|PERMESSI CCNL)( \((GG|GIORNI|ORE|H)\)| (GG|GIORNI|ORE|H)\.?)?$/],
    ['exfest', /^(EX[- ]?FEST(\.|IVITA'?)?( SOPPRESSE)?|FESTIVITA'? SOPPRESSE|FEST\.? SOPPR\.?|EX F\.?)( \((GG|GIORNI|ORE|H)\)| (GG|GIORNI|ORE|H)\.?)?$/],
    ['bancaore', /^(BANCA ORE|BANCA DELLE ORE)( \((GG|GIORNI|ORE|H)\))?$/],
  ];
  const MEASURES = [
    ['prev', /^(RES(\.|IDUO|IDUI)? ?(A\.? ?P\.?|ANNO PREC(\.|EDENTE)?|ANNI PREC(\.|EDENTI)?|PREC(\.|EDENTE|EDENTI)?|INIZIALE)|SALDO (A\.? ?P\.?|PREC(\.|EDENTE)?|INIZIALE)|RIPORTO|RESIDUO AL 31\/12.*)$/],
    ['mat', /^(MATURAT[OEI]|MATUR\.?|MAT\.|SPETTANT[EI]|SPETTANZA)( (NEL |DEL |NELL')?(MESE|ANNO))?$/],
    ['god', /^(GODUT[OEI]|GOD\.|FRUIT[OEI]|USUFRUIT[OEI]|UTILIZZAT[OEI])( (NEL |DEL |NELL')?(MESE|ANNO))?$/],
    ['res', /^(SALDO( ATTUALE| FINALE| A FINE MESE)?|RESIDU[OI]( ATTUALE| FINALE| A FINE MESE| DA GODERE)?|DA GODERE|RES\.|DISPONIBIL[EI])$/],
  ];
  const kindOf = (list, cell) => { if (!cell || cell.num) return null; for (const [k, re] of list) if (re.test(cell.k)) return k; return null; };
  const unitOf = cell => /\((ORE|H)\)| (ORE|H)\.?$/.test(cell.k) ? 'ore' : /\((GG|GIORNI)\)| (GG|GIORNI)\.?$/.test(cell.k) ? 'gg' : null;

  function alignedNum(row, ref) {
    let best = null, bestD = Infinity;
    for (const c of row.cells) {
      if (!c.num) continue;
      if (overlap(c.x0, c.x1, ref.x0 - 10, ref.x1 + 10) <= 0) continue;
      const d = Math.abs((c.x0 + c.x1) / 2 - (ref.x0 + ref.x1) / 2);
      if (d < bestD) { best = c; bestD = d; }
    }
    return best;
  }

  function parseCounters(L, bodyRows) {
    const out = {};
    L.pages.forEach((pg, pi) => {
      const cs = [], ms = [];
      pg.rows.forEach(row => {
        if (bodyRows.has(pi + ':' + row.i)) return;
        row.cells.forEach(c => {
          const ck = kindOf(COUNTERS, c); if (ck) cs.push({ k: ck, c, row });
          const mk = kindOf(MEASURES, c); if (mk) ms.push({ k: mk, c, row });
        });
      });
      if (!cs.length || !ms.length) return;
      // A: contatori in colonna a sinistra, misure in una riga di intestazione sopra
      const tryA = {}, tryB = {};
      let nA = 0, nB = 0;
      for (const cc of cs) {
        const hdr = ms.filter(m => m.row.y < cc.row.y && cc.row.y - m.row.y < 160);
        if (!hdr.length) continue;
        const hy = Math.max.apply(null, hdr.map(m => m.row.y));
        for (const m of hdr.filter(m => m.row.y === hy)) {
          const n = alignedNum(cc.row, m.c);
          if (n) { (tryA[cc.k] = tryA[cc.k] || { unit: unitOf(cc.c) })[m.k] = n.num.v; (tryA[cc.k].cells = tryA[cc.k].cells || []).push(n); nA++; }
        }
      }
      // B: contatori in una riga di intestazione, misure in colonna a sinistra
      for (const m of ms) {
        const hdr = cs.filter(cc => cc.row.y < m.row.y && m.row.y - cc.row.y < 160);
        if (!hdr.length) continue;
        const hy = Math.max.apply(null, hdr.map(cc => cc.row.y));
        for (const cc of hdr.filter(cc => cc.row.y === hy)) {
          const n = alignedNum(m.row, cc.c);
          if (n) { (tryB[cc.k] = tryB[cc.k] || { unit: unitOf(cc.c) })[m.k] = n.num.v; (tryB[cc.k].cells = tryB[cc.k].cells || []).push(n); nB++; }
        }
      }
      const pick = nA >= nB ? tryA : tryB;
      for (const k in pick) {
        if (out[k]) continue;
        const v = pick[k];
        const cells = v.cells; delete v.cells;
        v.page = pi;
        v.y0 = Math.min.apply(null, cells.map(c => c.y - c.h));
        v.y1 = Math.max.apply(null, cells.map(c => c.y));
        v.x0 = Math.min.apply(null, cells.map(c => c.x0));
        v.x1 = Math.max.apply(null, cells.map(c => c.x1));
        out[k] = v;
      }
    });
    return out;
  }

  /* ---------------- periodo ---------------- */
  function findPeriod(L, bodyRows, fileName) {
    const cand = [];
    const near = /PERIODO|MESE|RETRIBUZIONE|COMPETENZA|CEDOLINO|BUSTA/;
    L.pages.forEach((pg, pi) => pg.rows.forEach(row => {
      if (bodyRows.has(pi + ':' + row.i)) return;
      const t = row.n;
      let m;
      const reName = new RegExp('\\b(' + MONTHS.join('|') + ')\\s*[-/\\s]?\\s*(20\\d{2})\\b', 'g');
      while ((m = reName.exec(t))) cand.push({ month: MONTHS.indexOf(m[1]) + 1, year: +m[2], score: 3 + (near.test(t) ? 2 : 0) - pi * 2 - row.y / 2000, row, pi });
      const reNum = /(^|[^\d/.])(0?[1-9]|1[0-2])\s*[/.-]\s*(20\d{2})(?![\d/])/g;
      while ((m = reNum.exec(t))) cand.push({ month: +m[2], year: +m[3], score: 1 + (near.test(t) ? 3 : 0) - pi * 2 - row.y / 2000, row, pi });
      const reShort = new RegExp('\\b(' + MONTH_SHORT.join('|') + ')[A-Z]*\\.?\\s*[-/]?\\s*(20\\d{2})\\b', 'g');
      while ((m = reShort.exec(t))) cand.push({ month: MONTH_SHORT.indexOf(m[1]) + 1, year: +m[2], score: 0.5 + (near.test(t) ? 2 : 0) - pi * 2 - row.y / 2000, row, pi });
    }));
    cand.sort((a, b) => b.score - a.score);
    let best = cand[0] || null;
    if (!best && fileName) {
      const f = norm(fileName);
      let m = new RegExp('(' + MONTHS.join('|') + ')[^0-9]*(20\\d{2})').exec(f);
      if (m) best = { month: MONTHS.indexOf(m[1]) + 1, year: +m[2] };
      else if ((m = /(20\d{2})[-_. ]?(0[1-9]|1[0-2])(?!\d)/.exec(f))) best = { month: +m[2], year: +m[1] };
      else if ((m = /(?:^|\D)(0[1-9]|1[0-2])[-_. ](20\d{2})/.exec(f))) best = { month: +m[1], year: +m[2] };
    }
    if (!best) return null;
    // tredicesima / quattordicesima: solo vicino al periodo (in alto), non dalle voci
    let kind = 'ordinaria';
    if (best.row) {
      const pg = L.pages[best.pi];
      const around = pg.rows.filter(r => !bodyRows.has(best.pi + ':' + r.i) && Math.abs(r.y - best.row.y) < 40).map(r => r.n).join(' ');
      if (/\b13\s*[A°ªE^]?\s*MENSILITA|TREDICESIMA/.test(around)) kind = 'tredicesima';
      else if (/\b14\s*[A°ªE^]?\s*MENSILITA|QUATTORDICESIMA/.test(around)) kind = 'quattordicesima';
    }
    return { month: best.month, year: best.year, kind };
  }

  /* ---------------- lettura completa ---------------- */
  const CF_RE = /\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]\b/;
  function ibanOk(s) {
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
    if (/^IT/.test(s) && s.length !== 27) return false;
    const r = s.slice(4) + s.slice(0, 4);
    let mod = 0;
    for (const ch of r) {
      const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
      for (const d of v) mod = (mod * 10 + +d) % 97;
    }
    return mod === 1;
  }
  const CO_RE = /\b(S\.?\s?R\.?\s?L\.?S?|S\.?\s?P\.?\s?A\.?|S\.?\s?N\.?\s?C\.?|S\.?\s?A\.?\s?S\.?|SOC\.? COOP|COOPERATIVA|S\.?\s?S\.?|ONLUS|SOCIETA)\b/;

  function parsePayslip(pages, opts) {
    opts = opts || {};
    const L = layout(pages);
    const totalText = L.pages.reduce((n, p) => n + p.rows.reduce((m, r) => m + r.text.length, 0), 0);
    const res = {
      fmt: L.fmt, scanned: totalText < 40,
      period: null, employee: {}, company: null, fixed: {}, totals: {}, tfr: {}, prog: {},
      voci: [], counters: {}, iban: null, pos: {},
      info: { header: false, pages: pages.length },
      text: L.pages.map(p => p.rows.map(r => r.text).join('\n')),
    };
    if (res.scanned) return res;

    const body = parseBody(L);
    res.voci = body.voci;
    res.info.header = !!body.header;
    Object.assign(res.totals, body.totals);

    // etichette fuori dal corpo
    L.pages.forEach((pg, pi) => {
      pg.rows.forEach((row, ri) => {
        if (body.bodyRows.has(pi + ':' + row.i)) return;
        const progRow = /PROGRESSIV/.test(row.n) || (ri > 0 && /PROGRESSIV/.test(pg.rows[ri - 1].n) && pg.rows[ri - 1].y > row.y - 40);
        row.cells.forEach((c, ci) => {
          const l = findLabel(c);
          if (!l) return;
          const d = l.d;
          const val = valueFor(pg, row, ci, d, l.inline, L.fmt);
          if (!val || val.v === '' || val.v == null) return;
          let grp = d.g === 'emp' ? res.employee : d.g === 'fix' ? res.fixed : d.g === 'tfr' ? res.tfr : d.g === 'prog' ? res.prog : d.g === 'co' ? null : res.totals;
          if (d.g === 'co') { if (!res.company) res.company = String(val.v).trim(); return; }
          if (progRow && (d.g === 'tot' || d.g === 'prog')) grp = res.prog;
          if (grp[d.k] != null) return;
          grp[d.k] = d.t === 'n' ? val.v : String(val.v).trim();
          const vc = val.cell || c;
          res.pos[(grp === res.prog ? 'prog.' : '') + d.k] = { page: pi, x0: Math.min(c.x0, vc.x0), x1: Math.max(c.x1, vc.x1), y0: Math.min(c.y, vc.y) - Math.max(c.h, vc.h), y1: Math.max(c.y, vc.y) + 2 };
        });
      });
    });

    // codice fiscale, IBAN, azienda di riserva
    for (const pg of L.pages) for (const row of pg.rows) {
      if (!res.employee.cfFound) {
        const m = CF_RE.exec(row.n.replace(/\s/g, ' '));
        if (m) res.employee.cfFound = m[0];
      }
      if (!res.iban) {
        const it = /(^|[^A-Z0-9])(IT\s?\d{2}\s?[A-Z](?:\s?\d){10}(?:\s?[0-9A-Z]){12})(?![0-9A-Z])/.exec(row.n);
        if (it) { res.iban = it[2].replace(/\s/g, ''); res.ibanValid = ibanOk(res.iban); }
        else if (/IBAN/.test(row.n)) {
          const m = /(^|[^A-Z0-9])([A-Z]{2}\d{2}[A-Z0-9]{11,30})(?![A-Z0-9])/.exec(row.n);
          if (m && ibanOk(m[2])) { res.iban = m[2]; res.ibanValid = true; }
        }
      }
    }
    if (res.employee.cfFound) {
      res.employee.cf = res.employee.cfFound;
    } else if (res.employee.cf) {
      const m = CF_RE.exec(norm(res.employee.cf)); res.employee.cf = m ? m[0] : null;
    }
    delete res.employee.cfFound;
    if (!res.company) {
      outer: for (const pg of L.pages.slice(0, 1)) for (const row of pg.rows.slice(0, 25)) for (const c of row.cells) {
        if (!c.num && CO_RE.test(c.n) && c.n.length < 70 && !/P\.? ?IVA|C\.F\./.test(c.n)) { res.company = c.text.trim(); break outer; }
      }
    }
    if (!res.employee.name && res.employee.cf) {
      // il nome è spesso accanto o sopra il codice fiscale
      for (const pg of L.pages) for (const row of pg.rows) {
        const idx = row.cells.findIndex(c => c.n.includes(res.employee.cf));
        if (idx > 0 && !row.cells[idx - 1].num && !findLabel(row.cells[idx - 1])) { res.employee.name = row.cells[idx - 1].text.trim(); break; }
      }
    }
    if (res.employee.name) res.employee.name = res.employee.name.replace(/\s+/g, ' ').trim();

    res.period = findPeriod(L, body.bodyRows, opts.fileName);
    res.counters = parseCounters(L, body.bodyRows);
    return res;
  }

  return { parsePayslip, parseNum, norm, layout, MONTHS };
});
