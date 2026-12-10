/* [RH] Payslip — controlli e confronto tra due buste paga.
   analyze(cur, prev): cur e prev sono buste paga lette da BPParse (prev può mancare).
   Ogni controllo dice cosa ha verificato e con quali numeri: niente giudizi senza i conti. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./voci.js') : root.BPVoci);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BPAnalyze = api;
})(typeof self !== 'undefined' ? self : this, function (BPVoci) {
  'use strict';

  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

  /* ---------------- formati ---------------- */
  function group(intStr) { return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function num(n, dec) {
    if (n == null || isNaN(n)) return '—';
    if (dec == null) dec = Math.abs(n % 1) > 1e-9 ? (Math.abs(n * 100 % 1) > 1e-6 ? Math.min(5, String(n).split('.')[1].length) : 2) : 0;
    const neg = n < 0;
    const p = Math.abs(n).toFixed(dec).split('.');
    return (neg ? '−' : '') + group(p[0]) + (p[1] ? ',' + p[1] : '');
  }
  function eur(n, sign) {
    if (n == null || isNaN(n)) return '—';
    const neg = n < -0.0049;
    const p = Math.abs(n).toFixed(2).split('.');
    return (neg ? '−' : sign && n > 0.0049 ? '+' : '') + group(p[0]) + ',' + p[1] + ' €';
  }
  const pct = (n, dec) => num(n, dec == null ? 2 : dec) + '%';
  // importo con i decimali che ha davvero (paghe orarie e giornaliere ne hanno fino a 5)
  function eurP(n) {
    if (n == null || isNaN(n)) return '—';
    let d = 2;
    while (d < 5 && Math.abs(n * Math.pow(10, d) - Math.round(n * Math.pow(10, d))) > 1e-6) d++;
    return num(n, d) + ' €';
  }
  function periodLabel(p, short) {
    if (!p) return 'periodo sconosciuto';
    const m = MESI[p.month - 1] || '?';
    const base = (short ? m.slice(0, 3) : m.charAt(0).toUpperCase() + m.slice(1)) + ' ' + p.year;
    return p.kind && p.kind !== 'ordinaria' ? base + ' · ' + (p.kind === 'tredicesima' ? 'tredicesima' : 'quattordicesima') : base;
  }
  const periodIndex = p => p ? p.year * 12 + (p.month - 1) : null;
  const near = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= (tol == null ? 0.011 : tol);
  const r2 = n => Math.round(n * 100) / 100;

  /* ---------------- IRPEF stimata ---------------- */
  function brackets(year) {
    if (year >= 2026) return [[28000, 23], [50000, 33], [Infinity, 43]];
    if (year >= 2024) return [[28000, 23], [50000, 35], [Infinity, 43]];
    return [[15000, 23], [28000, 25], [50000, 35], [Infinity, 43]];
  }
  function irpefYear(annual, year) {
    let t = 0, prev = 0;
    for (const [lim, r] of brackets(year)) { if (annual > prev) t += (Math.min(annual, lim) - prev) * r / 100; prev = lim; }
    return t;
  }

  /* ---------------- voci ---------------- */
  const eff = v => (v.comp || 0) - (v.trat || 0);
  const vkey = v => BPVoci.normDesc(v.desc).replace(/[0-9]+/g, ' ').replace(/[^A-Z ]+/g, ' ').replace(/\b(RATA|DI|DEL|DELLA|PER|E|A)\b/g, ' ').replace(/\s+/g, ' ').trim();

  function enrich(slip) {
    return (slip.voci || []).map((v, i) => Object.assign({}, v, { i, g: BPVoci.lookup(v.desc), key: vkey(v), eff: eff(v) })).filter(v => !v.off);
  }

  function matchVoci(cv, pv) {
    const used = new Set(), pair = new Map();
    const passes = [
      (a, b) => a.code && b.code && a.code === b.code && a.key === b.key,
      (a, b) => a.key && a.key === b.key,
      (a, b) => a.code && b.code && a.code === b.code,
    ];
    for (const ok of passes) {
      for (const a of cv) {
        if (pair.has(a.i)) continue;
        const b = pv.find(b => !used.has(b.i) && ok(a, b));
        if (b) { pair.set(a.i, b); used.add(b.i); }
      }
    }
    // stesso tipo di voce, se ce n'è una sola da entrambe le parti
    for (const a of cv) {
      if (pair.has(a.i) || !a.g) continue;
      const sameA = cv.filter(x => !pair.has(x.i) && x.g === a.g);
      const sameB = pv.filter(x => !used.has(x.i) && x.g === a.g);
      if (sameA.length === 1 && sameB.length === 1) { pair.set(a.i, sameB[0]); used.add(sameB[0].i); }
    }
    return { pair, used };
  }

  const MULTS = [1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5, 1.55, 1.6, 1.65, 1.7, 1.75, 1.8, 2, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.6, 2 / 3, 0.75, 0.8];
  function calcOf(v) {
    const amt = v.comp != null ? v.comp : v.trat;
    if (amt == null || v.qty == null || v.base == null || !amt) return null;
    const q = v.qty, b = v.base, tol = Math.max(0.02, Math.abs(amt) * 0.002);
    const u = v.unit === 'ore' ? ' ore' : v.unit === 'gg' ? ' gg' : '';
    if (v.unit === '%' || (q > 0 && q < 100 && near(q * b / 100, amt, tol))) {
      if (near(q * b / 100, amt, tol)) return { ok: true, text: pct(q) + ' di ' + eur(b) + ' = ' + eur(amt) };
    }
    if (near(b * q / 100, amt, tol) && b < 100 && v.unit !== 'ore' && v.unit !== 'gg') return { ok: true, text: pct(b) + ' di ' + eur(q) + ' = ' + eur(amt) };
    if (near(q * b, amt, tol)) return { ok: true, text: num(q) + u + ' × ' + eurP(b) + ' = ' + eur(amt) };
    for (const m of MULTS) {
      if (near(q * b * m, amt, tol)) {
        const how = m > 1 ? 'con la maggiorazione del ' + Math.round((m - 1) * 100) + '%' : 'al ' + Math.round(m * 100) + '%';
        return { ok: true, text: num(q) + u + ' × ' + eurP(b) + ' ' + how + ' = ' + eur(amt), mult: m };
      }
    }
    return { ok: false, text: num(q) + u + ' × ' + eurP(b) + ' fa ' + eur(q * b) + ', ma l\'importo è ' + eur(amt) };
  }

  /* ---------------- analisi ---------------- */
  function analyze(cur, prev) {
    const F = [];
    const add = (sev, area, title, text, ref) => F.push({ sev, area, title, text, ref: ref || null });
    const T = cur.totals || {}, PT = prev ? prev.totals || {} : {};
    const cv = enrich(cur), pv = prev ? enrich(prev) : [];
    const sumComp = r2(cv.reduce((s, v) => s + (v.comp || 0), 0));
    const sumTrat = r2(cv.reduce((s, v) => s + (v.trat || 0), 0));
    const prevLabel = prev ? periodLabel(prev.period).replace(/^./, c => c.toLowerCase()) : '';

    /* --- 1. lettura e totali --- */
    let verified = null;
    if (!cv.length) {
      add('err', 'lettura', 'Non ho trovato le voci', 'Nel PDF non ho riconosciuto la tabella con le voci (competenze e trattenute). Controlla il testo letto qui sotto: se la busta ha un\'impaginazione particolare, le voci si possono aggiungere a mano.');
    } else {
      const checks = [];
      if (T.competenze != null) checks.push(['competenze', sumComp, T.competenze]);
      if (T.trattenute != null) checks.push(['trattenute', sumTrat, T.trattenute]);
      let okAll = checks.length > 0;
      for (const [name, sum, tot] of checks) {
        if (!near(sum, tot, 0.02)) {
          okAll = false;
          add('err', 'totali', 'Le ' + name + ' non tornano', 'La somma delle ' + name + ' è ' + eur(sum) + ', ma il totale stampato è ' + eur(tot) + ' (differenza ' + eur(tot - sum, true) + '). Può essere una voce che non sono riuscito a leggere oppure un errore nella busta: controlla le voci qui sotto.', { pos: 'competenze' });
        }
      }
      if (T.netto != null) {
        const c = T.competenze != null ? T.competenze : sumComp, t = T.trattenute != null ? T.trattenute : sumTrat;
        const base = r2(c - t);
        const a = T.arrAtt || 0, p = T.arrPrec || 0;
        const combos = [[0, 0], [a, -p], [a, p], [-a, p], [-a, -p], [a, 0], [-a, 0], [0, -p], [0, p]];
        const hit = combos.find(([x, y]) => near(base + x + y, T.netto, 0.011));
        if (hit) {
          const parts = [eur(c) + ' − ' + eur(t)];
          if (hit[0]) parts.push((hit[0] > 0 ? '+ ' : '− ') + eur(Math.abs(hit[0])) + ' di arrotondamento');
          if (hit[1]) parts.push((hit[1] > 0 ? '+ ' : '− ') + eur(Math.abs(hit[1])) + ' di arrotondamento del mese prima');
          cur._nettoCalc = parts.join(' ') + ' = ' + eur(T.netto);
        } else {
          okAll = false;
          const diff = r2(T.netto - base);
          add('err', 'totali', 'Il netto non torna', 'Competenze meno trattenute fa ' + eur(base) + ((a || p) ? ' (anche contando gli arrotondamenti)' : '') + ', ma il netto stampato è ' + eur(T.netto) + ': ' + eur(Math.abs(diff)) + (diff < 0 ? ' in meno' : ' in più') + '. Va chiesto all\'ufficio paghe, a meno che non ci sia una voce che non ho letto.', { pos: 'netto' });
        }
      } else {
        okAll = false;
        add('warn', 'lettura', 'Netto non trovato', 'Non ho trovato il netto del mese sulla busta, quindi non posso verificare che i conti tornino.');
      }
      if (checks.length < 2) {
        okAll = false;
        add('warn', 'lettura', 'Totali non trovati', 'Non ho trovato ' + (checks.length ? 'uno dei totali' : 'i totali') + ' di competenze e trattenute: la lettura delle voci non può essere verificata del tutto.');
      }
      verified = okAll;
      if (okAll) add('ok', 'lettura', 'Lettura verificata', 'Le voci lette tornano esattamente con i totali stampati sulla busta: competenze ' + eur(sumComp) + ', trattenute ' + eur(sumTrat) + ', netto ' + eur(T.netto) + '.');
    }
    if (T.netto != null && T.netto <= 0) add('err', 'totali', 'Netto a zero o negativo', 'Il netto del mese è ' + eur(T.netto) + '. Succede solo in casi particolari (conguagli, recuperi, lunghe assenze): chiedi spiegazioni.', { pos: 'netto' });

    /* --- 2. calcolo delle singole voci --- */
    const calcs = new Map();
    for (const v of cv) {
      const c = calcOf(v);
      if (!c) continue;
      calcs.set(v.i, c);
      if (!c.ok) {
        const strict = v.g && (v.g.cat === 'inps' || v.g.cat === 'ret');
        add(strict ? 'warn' : 'info', 'voci', 'Calcolo da verificare: ' + v.desc, c.text + '. ' + (strict ? 'Per questa voce il calcolo dovrebbe essere esatto.' : 'Può dipendere da una maggiorazione o da un\'altra regola del contratto collettivo.'), { voce: v.i });
      }
    }

    /* --- 3. voci ripetute --- */
    const seen = new Map();
    for (const v of cv) {
      if (!v.eff) continue;
      const k = v.key + '|' + v.eff.toFixed(2) + '|' + (v.qty || '');
      if (seen.has(k) && !(v.g && /^(ass|var)$/.test(v.g.cat))) add('warn', 'voci', 'Voce ripetuta: ' + v.desc, 'La voce «' + v.desc + '» compare due volte con lo stesso importo (' + eur(Math.abs(v.eff)) + '). Se non c\'è un motivo (per esempio un arretrato), è un errore: ' + (v.eff < 0 ? 'ti viene trattenuta due volte.' : 'ti viene pagata due volte.'), { voce: v.i });
      seen.set(k, v);
    }

    /* --- 4. contributi INPS --- */
    const inpsV = cv.filter(v => v.g && v.g.id === 'inps' && v.trat);
    const contrib = inpsV.length ? r2(inpsV.reduce((s, v) => s + v.trat, 0)) : T.contribInps;
    const imp = T.impInps != null ? T.impInps : (inpsV[0] && inpsV[0].base);
    let rate = null;
    if (contrib && imp) {
      rate = contrib / imp * 100;
      const stated = inpsV.length === 1 ? (inpsV[0].rate != null ? inpsV[0].rate : (/(\d+[,.]\d+)\s*%/.exec(inpsV[0].desc) || [])[1]) : null;
      const st = stated != null ? Number(String(stated).replace(',', '.')) : null;
      if (st && Math.abs(st - rate) > 0.02) add('warn', 'contributi', 'Contributi INPS: percentuale diversa', 'Sulla busta c\'è scritto ' + pct(st) + ', ma ' + eur(contrib) + ' su un imponibile di ' + eur(imp) + ' è il ' + pct(rate) + '.', { voce: inpsV[0].i });
      if (rate < 5.5 || rate > 10.7) add('warn', 'contributi', 'Contributi INPS insoliti', 'I contributi sono il ' + pct(rate) + ' dell\'imponibile previdenziale (' + eur(contrib) + ' su ' + eur(imp) + '). Di solito sono il 9,19% (9,49% nelle aziende con più di 15 dipendenti, 5,84% per gli apprendisti), più l\'1% oltre la prima fascia pensionabile.', inpsV[0] ? { voce: inpsV[0].i } : null);
      else add('ok', 'contributi', 'Contributi INPS: ' + pct(rate), eur(contrib) + ' su un imponibile previdenziale di ' + eur(imp) + ': la percentuale è tra quelle normali per un dipendente.', inpsV[0] ? { voce: inpsV[0].i } : null);
    }
    let prevRate = null;
    if (prev) {
      const pi = pv.filter(v => v.g && v.g.id === 'inps' && v.trat);
      const pc = pi.length ? pi.reduce((s, v) => s + v.trat, 0) : PT.contribInps;
      const pim = PT.impInps != null ? PT.impInps : (pi[0] && pi[0].base);
      if (pc && pim) prevRate = pc / pim * 100;
      if (rate != null && prevRate != null && Math.abs(rate - prevRate) >= 0.02) {
        add('warn', 'contributi', 'È cambiata la percentuale dei contributi INPS', 'A ' + prevLabel + ' era il ' + pct(prevRate) + ', ora è il ' + pct(rate) + '. Succede se l\'azienda ha superato i 15 dipendenti (+0,30% per la cassa integrazione straordinaria), se è finito l\'apprendistato o se hai superato la prima fascia pensionabile (+1%). Se nessuno di questi motivi vale per te, chiedi all\'ufficio paghe.', inpsV[0] ? { voce: inpsV[0].i } : null);
      }
    }

    /* --- 5. IRPEF --- */
    const kind = cur.period && cur.period.kind || 'ordinaria';
    if (T.impIrpef != null && T.irpefLorda != null && kind === 'ordinaria' && cur.period) {
      const est = irpefYear(T.impIrpef * 12, cur.period.year) / 12;
      const b = brackets(cur.period.year).map(x => x[1] + '%').join(', ');
      if (near(est, T.irpefLorda, Math.max(2, est * 0.015))) add('ok', 'fisco', 'IRPEF lorda coerente', 'Sull\'imponibile fiscale di ' + eur(T.impIrpef) + ' con gli scaglioni del ' + cur.period.year + ' (' + b + ') l\'IRPEF lorda del mese è circa ' + eur(est) + ': sulla busta c\'è ' + eur(T.irpefLorda) + '.', { pos: 'irpefLorda' });
      else add('info', 'fisco', 'IRPEF lorda da capire', 'Con un calcolo semplice (imponibile del mese × 12, scaglioni del ' + cur.period.year + ', diviso 12) verrebbe circa ' + eur(est) + ', sulla busta c\'è ' + eur(T.irpefLorda) + '. La differenza può dipendere da arretrati, premi, conguagli o da un calcolo fatto sui progressivi dell\'anno: non è per forza un errore.', { pos: 'irpefLorda' });
    }
    if (T.irpefLorda != null && T.detrazioni != null && T.irpefNetta != null) {
      const n = Math.max(0, T.irpefLorda - T.detrazioni);
      if (!near(n, T.irpefNetta, 0.02)) add('info', 'fisco', 'IRPEF netta da capire', 'IRPEF lorda ' + eur(T.irpefLorda) + ' meno detrazioni ' + eur(T.detrazioni) + ' fa ' + eur(n) + ', sulla busta l\'IRPEF netta è ' + eur(T.irpefNetta) + '. Può esserci un\'altra detrazione o un credito (per esempio il cuneo fiscale) calcolato a parte.', { pos: 'irpefNetta' });
    }

    /* --- 6. confronto con il mese prima --- */
    const rows = [];
    let pairInfo = null;
    if (prev) {
      const e1 = cur.employee || {}, e0 = prev.employee || {};
      if ((e1.cf && e0.cf && e1.cf !== e0.cf) || (!e1.cf && e1.name && e0.name && BPVoci.normDesc(e1.name) !== BPVoci.normDesc(e0.name))) {
        add('err', 'dati', 'Sono due persone diverse', 'Stai confrontando la busta di ' + (e1.name || e1.cf) + ' con quella di ' + (e0.name || e0.cf) + ': il confronto non ha senso. Scegli un\'altra busta da confrontare.');
      }
      const gap = periodIndex(cur.period) - periodIndex(prev.period);
      if (cur.period && prev.period && gap !== 1 && !(gap === 0 && kind !== (prev.period.kind || 'ordinaria'))) {
        add('info', 'dati', 'Confronto con ' + prevLabel, gap > 1 ? 'Non è il mese subito prima: tra le due buste ci sono ' + (gap - 1) + (gap === 2 ? ' mese' : ' mesi') + '.' : 'La busta di confronto è successiva a questa.');
      }
      // dati del contratto
      const changes = [];
      const lab = { livello: 'Livello', qualifica: 'Qualifica', ccnl: 'Contratto collettivo', partTime: 'Part-time', matricola: 'Matricola' };
      for (const k in lab) {
        const a = e0[k], b = e1[k];
        if (a != null && b != null && BPVoci.normDesc(a) !== BPVoci.normDesc(b)) changes.push(lab[k] + ': ' + (k === 'partTime' ? pct(a, 0) : a) + ' → ' + (k === 'partTime' ? pct(b, 0) : b));
      }
      if (prev.company && cur.company && BPVoci.normDesc(prev.company) !== BPVoci.normDesc(cur.company)) changes.push('Azienda: ' + prev.company + ' → ' + cur.company);
      if (changes.length) add('info', 'dati', 'Sono cambiati i dati del contratto', changes.join('; ') + '. Se cambiano il livello o l\'orario, cambia anche la retribuzione.');
      // IBAN
      if (cur.iban && prev.iban && cur.iban !== prev.iban) add('warn', 'dati', 'È cambiato l\'IBAN dello stipendio', 'A ' + prevLabel + ' lo stipendio andava su ' + maskIban(prev.iban) + ', ora su ' + maskIban(cur.iban) + '. Se non l\'hai chiesto tu, avvisa subito l\'ufficio paghe: il cambio di IBAN con una falsa richiesta è una truffa frequente.', { pos: 'iban' });

      // elementi fissi
      const FX = { base: 'Paga base', cont: 'Contingenza', edr: 'EDR', scatti: 'Scatti di anzianità', sm: 'Superminimo', terzo: 'Terzo elemento', fixedTot: 'Totale retribuzione' };
      const fx = [];
      let down = false;
      const f1 = cur.fixed || {}, f0 = prev.fixed || {};
      for (const k in FX) if (f1[k] != null && f0[k] != null && !near(f1[k], f0[k])) { fx.push(FX[k] + ': ' + eur(f0[k]) + ' → ' + eur(f1[k]) + ' (' + eur(f1[k] - f0[k], true) + ')'); if (f1[k] < f0[k]) down = true; }

      const { pair, used } = matchVoci(cv, pv);
      for (const v of cv) {
        const p = pair.get(v.i) || null;
        const d = p ? r2(v.eff - p.eff) : v.eff;
        let status = !p ? 'new' : (Math.abs(d) >= 0.01 || (v.qty != null && p.qty != null && !near(v.qty, p.qty)) || (v.base != null && p.base != null && !near(v.base, p.base, 0.0001))) ? 'changed' : 'same';
        if (p && !v.eff && !p.eff && v.qty == null && p.qty == null) status = 'same';
        rows.push({ v, p, g: v.g, delta: p ? d : v.eff, status, calc: calcs.get(v.i) || null });
      }
      for (const p of pv) if (!used.has(p.i)) rows.push({ v: null, p, g: p.g, delta: -p.eff, status: 'gone', calc: null });

      // voci fisse cambiate senza griglia degli elementi fissi
      for (const r of rows) {
        if (r.status !== 'changed' || !r.g || !r.g.fixed || !r.v || !r.p) continue;
        if (Object.keys(f1).length && Object.keys(f0).length) continue;
        if (r.v.qty != null && r.p.qty != null && !near(r.v.qty, r.p.qty)) continue; // pagato a ore o giorni: cambia con le presenze
        fx.push(r.v.desc + ': ' + eur(r.p.eff) + ' → ' + eur(r.v.eff) + ' (' + eur(r.delta, true) + ')');
        if (r.delta < 0) down = true;
      }
      if (fx.length) add(down ? 'warn' : 'info', 'voci', down ? 'È diminuita la retribuzione fissa' : 'È cambiata la retribuzione fissa', fx.join('; ') + '. ' + (down ? 'La parte fissa non dovrebbe scendere: succede solo con un passaggio a part-time, un cambio di livello o un superminimo assorbito da un aumento del contratto. Altrimenti chiedi spiegazioni.' : 'Di solito è un aumento del contratto collettivo, uno scatto di anzianità o un passaggio di livello: controlla che corrisponda.'));

      // voci nuove e sparite
      const nv = rows.filter(r => r.status === 'new' && (r.v.eff || r.v.qty != null));
      if (nv.length) add('info', 'voci', nv.length === 1 ? 'Una voce nuova' : nv.length + ' voci nuove', nv.map(r => r.v.desc + (r.v.eff ? ' (' + eur(r.v.eff, true) + ')' : '')).join('; ') + '. Le trovi spiegate nell\'elenco delle voci.', nv.length === 1 ? { voce: nv[0].v.i } : null);
      const gone = rows.filter(r => r.status === 'gone' && (r.p.eff || r.p.qty != null));
      if (gone.length) {
        const notes = [];
        let sev = 'info';
        for (const r of gone) {
          const id = r.g && r.g.id;
          let n = r.p.desc + (r.p.eff ? ' (' + eur(r.p.eff, true) + ' a ' + prevLabel + ')' : '');
          if ((id === 'add-reg' || id === 'add-com') && cur.period && (cur.period.month === 12 || /11\/11|9\/9/.test(r.p.desc))) n += ': normale, le rate sono finite';
          else if (id === 'inps' || id === 'retr' || id === 'irpef') { n += ': di solito c\'è ogni mese'; sev = 'warn'; }
          else if (id === 'sindacato') n += ': hai revocato la delega?';
          else if (id === 'prestito' || id === 'pignoramento') n += ': è finito?';
          else if (id === 'integrativo' || id === 'cuneo') n += ': dipende dal reddito previsto per l\'anno';
          notes.push(n);
        }
        add(sev, 'voci', gone.length === 1 ? 'Una voce non c\'è più' : gone.length + ' voci non ci sono più', notes.join('; ') + '.');
      }
      // rate che dovrebbero restare uguali
      for (const r of rows) {
        if (r.status !== 'changed' || !r.g || !r.p || !r.v) continue;
        const id = r.g.id;
        const same = cur.period && prev.period && cur.period.year === prev.period.year;
        if ((id === 'add-reg' || id === 'add-com') && same) add('warn', 'fisco', 'Rata cambiata: ' + r.v.desc, 'A ' + prevLabel + ' era ' + eur(Math.abs(r.p.eff)) + ', ora ' + eur(Math.abs(r.v.eff)) + '. Le rate delle addizionali di solito sono uguali tutti i mesi: chiedi il motivo (per esempio un ricalcolo dopo il 730).', { voce: r.v.i });
        if (id === 'prestito' || id === 'pignoramento') add('warn', 'voci', 'Rata cambiata: ' + r.v.desc, 'A ' + prevLabel + ' era ' + eur(Math.abs(r.p.eff)) + ', ora ' + eur(Math.abs(r.v.eff)) + '. La rata di solito è fissa fino alla fine.', { voce: r.v.i });
        if (id === 'sindacato' || id === 'fondo-pens' || id === 'fondo-san') add('info', 'voci', 'Importo cambiato: ' + r.v.desc, 'A ' + prevLabel + ' era ' + eur(Math.abs(r.p.eff)) + ', ora ' + eur(Math.abs(r.v.eff)) + (id === 'fondo-pens' ? '. Di solito è una percentuale dello stipendio: cambia se cambia lo stipendio o la percentuale scelta.' : '.'), { voce: r.v.i });
      }

      // arrotondamento
      if (PT.arrAtt != null && T.arrPrec != null) {
        if (near(Math.abs(PT.arrAtt), Math.abs(T.arrPrec), 0.011)) add('ok', 'totali', 'Arrotondamento ripreso giusto', 'L\'arrotondamento di ' + prevLabel + ' (' + eur(PT.arrAtt) + ') è stato ripreso questo mese.', { pos: 'arrPrec' });
        else add('warn', 'totali', 'Arrotondamento del mese prima diverso', 'A ' + prevLabel + ' l\'arrotondamento era ' + eur(PT.arrAtt) + ', ma questo mese viene ripreso ' + eur(T.arrPrec) + '. Sono pochi centesimi, ma i due numeri dovrebbero essere uguali.', { pos: 'arrPrec' });
      } else {
        const pa = pv.find(v => v.g && v.g.id === 'arr'), ca = cv.find(v => v.g && v.g.id === 'arr-prec');
        if (pa && ca && !near(Math.abs(pa.eff), Math.abs(ca.eff), 0.011)) add('warn', 'totali', 'Arrotondamento del mese prima diverso', 'A ' + prevLabel + ' l\'arrotondamento era ' + eur(pa.eff) + ', questo mese viene ripreso ' + eur(ca.eff) + '.', { voce: ca.i });
      }

      // progressivi dell'anno
      const sameYear = cur.period && prev.period && cur.period.year === prev.period.year;
      if (sameYear && cur.prog && prev.prog) {
        const P = [['impIrpef', 'Imponibile IRPEF', T.impIrpef], ['impInps', 'Imponibile INPS', T.impInps], ['irpefPagata', 'IRPEF pagata', T.irpefNetta]];
        const okP = [], badP = [];
        for (const [k, name, m] of P) {
          const a = prev.prog[k], b = cur.prog[k];
          if (a == null || b == null || m == null) continue;
          if (near(a + m, b, 1)) okP.push(name);
          else badP.push(name + ': ' + eur(a) + ' + ' + eur(m) + ' del mese = ' + eur(a + m) + ', sulla busta ' + eur(b));
        }
        if (badP.length) add('warn', 'fisco', 'Progressivi dell\'anno da controllare', badP.join('; ') + '. I progressivi sono i totali dall\'inizio dell\'anno: ogni mese dovrebbero crescere esattamente di quanto c\'è nel mese (salvo conguagli).', { pos: 'prog.' + (badP[0].startsWith('Imponibile IRPEF') ? 'impIrpef' : 'impInps') });
        else if (okP.length) add('ok', 'fisco', 'Progressivi dell\'anno corretti', okP.join(', ') + ': il totale dall\'inizio dell\'anno è quello di ' + prevLabel + ' più quello di questo mese.');
      }

      // TFR accantonato
      const t1 = cur.tfr || {}, t0 = prev.tfr || {};
      if (t1.tfrFondo != null && t0.tfrFondo != null && t1.tfrQuota != null && sameYear) {
        const exp = t0.tfrFondo + t1.tfrQuota;
        if (!near(exp, t1.tfrFondo, Math.max(1, t1.tfrQuota * 0.08))) add('info', 'tfr', 'Fondo TFR da capire', 'A ' + prevLabel + ' il fondo TFR era ' + eur(t0.tfrFondo) + ', con la quota del mese (' + eur(t1.tfrQuota) + ') dovrebbe essere circa ' + eur(exp) + ', sulla busta c\'è ' + eur(t1.tfrFondo) + '. Può dipendere da un anticipo, dalla rivalutazione o dal TFR versato a un fondo.', { pos: 'tfrFondo' });
      }
      pairInfo = { pair };
    } else {
      for (const v of cv) rows.push({ v, p: null, g: v.g, delta: null, status: 'single', calc: calcs.get(v.i) || null });
    }

    /* --- 7. TFR del mese --- */
    const tf = cur.tfr || {};
    if (tf.tfrRetrib != null && tf.tfrQuota != null) {
      const q = tf.tfrRetrib / 13.5;
      if (near(q, tf.tfrQuota, Math.max(0.05, q * 0.004)) || near(q - tf.tfrRetrib * 0.005, tf.tfrQuota, Math.max(0.05, q * 0.004))) add('ok', 'tfr', 'Quota TFR corretta', eur(tf.tfrRetrib) + ' ÷ 13,5 = ' + eur(q) + ' di TFR maturato nel mese.', { pos: 'tfrQuota' });
      else add('info', 'tfr', 'Quota TFR da capire', 'La retribuzione utile ' + eur(tf.tfrRetrib) + ' diviso 13,5 fa ' + eur(q) + ', sulla busta la quota è ' + eur(tf.tfrQuota) + '. Alcuni contratti escludono o aggiungono voci al calcolo.', { pos: 'tfrQuota' });
    }

    /* --- 8. ferie e permessi --- */
    const counters = [];
    const CN = { ferie: 'Ferie', rol: 'Permessi (ROL / PAR)', exfest: 'Ex festività', bancaore: 'Banca ore' };
    for (const k in (cur.counters || {})) {
      const c = cur.counters[k], p = prev && prev.counters ? prev.counters[k] : null;
      const item = { k, name: CN[k] || k, unit: c.unit || (p && p.unit) || null, cur: c, prev: p, notes: [] };
      const u = item.unit === 'gg' ? ' giorni' : item.unit === 'ore' ? ' ore' : '';
      if (c.prev != null && c.mat != null && c.god != null && c.res != null) {
        const exp = c.prev + c.mat - c.god;
        if (!near(exp, c.res, 0.011)) {
          item.bad = true;
          add('warn', 'ferie', item.name + ': il saldo non torna', num(c.prev) + ' (anno prima) + ' + num(c.mat) + ' (maturate) − ' + num(c.god) + ' (godute) = ' + num(r2(exp)) + u + ', ma il saldo stampato è ' + num(c.res) + u + ' (differenza ' + num(r2(c.res - exp)) + u + ').', { counter: k });
        } else item.notes.push(num(c.prev) + ' + ' + num(c.mat) + ' − ' + num(c.god) + ' = ' + num(c.res) + u);
      }
      if (c.res != null && c.res < 0) item.notes.push('Saldo negativo: hai usato più di quanto maturato finora (a inizio anno può essere normale se l\'azienda lo permette).');
      if (p && cur.period && prev.period) {
        const sameYear = cur.period.year === prev.period.year;
        const ytd = sameYear && near(c.prev, p.prev) && c.mat != null && p.mat != null && c.mat >= p.mat - 0.001 && c.god >= p.god - 0.001;
        const monthly = near(c.prev, p.res);
        const newYear = !sameYear && cur.period.year === prev.period.year + 1 && near(c.prev, p.res);
        if (ytd) {
          item.mode = 'anno';
          item.monthMat = r2(c.mat - p.mat); item.monthGod = r2(c.god - p.god);
          item.notes.push('Nel mese: maturato ' + num(item.monthMat) + u + ', goduto ' + num(item.monthGod) + u + '.');
        } else if (monthly || newYear) {
          item.mode = 'mese';
        } else if (c.prev != null && (p.res != null || p.prev != null)) {
          add('warn', 'ferie', item.name + ': non segue il mese prima', 'A ' + prevLabel + ' il saldo era ' + num(p.res) + u + (p.prev != null ? ' (residuo anno prima ' + num(p.prev) + ')' : '') + '; questo mese il residuo di partenza è ' + num(c.prev) + u + '. I due numeri dovrebbero collegarsi: chiedi il motivo.', { counter: k });
        }
        if (c.res != null && p.res != null) item.delta = r2(c.res - p.res);
      }
      counters.push(item);
    }
    // ore di ferie nella voce e nel contatore
    const ferieV = cv.find(v => v.g && v.g.id === 'ferie' && v.qty != null);
    const fc = counters.find(c => c.k === 'ferie');
    if (ferieV && fc && fc.monthGod != null && (fc.unit === null || fc.unit === ferieV.unit)) {
      if (!near(ferieV.qty, fc.monthGod, 0.011)) add('info', 'ferie', 'Ferie: voce e contatore diversi', 'Nella voce «' + ferieV.desc + '» ci sono ' + num(ferieV.qty) + ', ma il contatore delle ferie godute è salito di ' + num(fc.monthGod) + '.', { voce: ferieV.i });
    }

    /* --- 9. tredicesima a dicembre --- */
    if (cur.period && cur.period.month === 12 && kind === 'ordinaria' && !cv.some(v => v.g && v.g.id === 'tredicesima')) {
      add('info', 'voci', 'Tredicesima non presente', 'Di solito la tredicesima si paga a dicembre: in questa busta non c\'è. Può essere in un cedolino separato (cercalo) o pagata in un altro mese, se il contratto lo prevede.');
    }

    /* --- netto: perché è cambiato --- */
    let netDelta = null, parts = [];
    if (prev) {
      const n1 = T.netto != null ? T.netto : r2(sumComp - sumTrat);
      const n0 = PT.netto != null ? PT.netto : r2(pv.reduce((s, v) => s + v.eff, 0));
      netDelta = r2(n1 - n0);
      parts = rows.filter(r => Math.abs(r.delta || 0) >= 0.01 && r.status !== 'same').map(r => ({ label: (r.v || r.p).desc, delta: r2(r.delta), status: r.status, g: r.g, i: r.v ? r.v.i : null }));
      parts.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
      const rest = r2(netDelta - parts.reduce((s, x) => s + x.delta, 0));
      if (Math.abs(rest) >= 0.01) parts.push({ label: Math.abs(rest) < 1 ? 'Arrotondamenti' : 'Differenza non spiegata dalle voci', delta: rest, status: 'rest' });
    }

    const order = { err: 0, warn: 1, info: 2, ok: 3 };
    F.sort((a, b) => order[a.sev] - order[b.sev]);
    const count = { err: 0, warn: 0, info: 0, ok: 0 };
    F.forEach(f => count[f.sev]++);

    return {
      findings: F, count, verified, rows, counters, netDelta, parts, sumComp, sumTrat,
      prevRate: prevRate, rate,
      summary: summary(cur, prev, netDelta, parts, count),
    };
  }

  function maskIban(s) { return s ? s.slice(0, 4) + ' … ' + s.slice(-4) : '—'; }

  function summary(cur, prev, netDelta, parts, count) {
    const T = cur.totals || {};
    const out = [];
    if (T.netto != null) out.push('Netto del mese: ' + eur(T.netto) + '.');
    if (prev && netDelta != null) {
      if (Math.abs(netDelta) < 0.01) out.push('Uguale a ' + periodLabel(prev.period).replace(/^./, c => c.toLowerCase()) + '.');
      else {
        out.push((netDelta > 0 ? 'È salito di ' : 'È sceso di ') + eur(Math.abs(netDelta)) + ' rispetto a ' + periodLabel(prev.period).replace(/^./, c => c.toLowerCase()) + '.');
        const top = parts.filter(p => p.status !== 'rest').slice(0, 3);
        if (top.length) out.push('Soprattutto per: ' + top.map(p => p.label + ' ' + eur(p.delta, true)).join(', ') + '.');
      }
    }
    if (count.err) out.push(count.err === 1 ? 'C\'è un errore da chiarire.' : 'Ci sono ' + count.err + ' errori da chiarire.');
    else if (count.warn) out.push(count.warn === 1 ? 'C\'è una cosa da controllare.' : 'Ci sono ' + count.warn + ' cose da controllare.');
    else out.push('Non ho trovato errori.');
    return out.join(' ');
  }

  return { analyze, eur, num, pct, periodLabel, periodIndex, MESI, irpefYear, maskIban };
});
