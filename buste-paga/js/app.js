/* [RH] Payslip — interfaccia.
   Le buste paga restano nel browser: dati letti e PDF in IndexedDB (rh-payslip), il tema in localStorage. */
(function () {
  'use strict';
  const A = window.BPAnalyze, P = window.BPParse, X = window.BPExtract, G = window.BPVoci;
  const { eur, num, pct, periodLabel, periodIndex } = A;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const r2 = n => Math.round(n * 100) / 100;
  const desktop = () => matchMedia('(min-width:1100px)').matches;
  const plc = p => periodLabel(p).replace(/^./, c => c.toLowerCase()); // mese a metà frase: minuscolo

  const ICON = {
    err: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 7v6M12 17h.01"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 7v6M12 17h.01"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 11v6M12 7h.01"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    go: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M6 10l6-6 6 6M4 20h16"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
    off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M6 18L18 6"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    compare: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v18M16 3v18M3 8h5M16 16h5"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  };

  /* ---------------- archivio nel browser (IndexedDB) ---------------- */
  let dbp = null, memOnly = false;
  const mem = { slips: new Map(), pdfs: new Map() };
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('IndexedDB assente'));
      const r = indexedDB.open('rh-payslip', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('slips')) d.createObjectStore('slips', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('pdfs')) d.createObjectStore('pdfs');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    if (memOnly) return fn(null);
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      let out;
      const q = fn(t.objectStore(store));
      if (q) q.onsuccess = () => { out = q.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  const store = {
    all: () => memOnly ? Promise.resolve([...mem.slips.values()]) : tx('slips', 'readonly', s => s.getAll()),
    put: v => memOnly ? (mem.slips.set(v.id, v), Promise.resolve()) : tx('slips', 'readwrite', s => s.put(v)),
    del: id => memOnly ? (mem.slips.delete(id), mem.pdfs.delete(id), Promise.resolve()) : Promise.all([tx('slips', 'readwrite', s => s.delete(id)), tx('pdfs', 'readwrite', s => s.delete(id))]),
    putPdf: (id, buf) => memOnly ? (mem.pdfs.set(id, buf), Promise.resolve()) : tx('pdfs', 'readwrite', s => s.put(buf, id)),
    getPdf: id => memOnly ? Promise.resolve(mem.pdfs.get(id)) : tx('pdfs', 'readonly', s => s.get(id)),
    clear: () => memOnly ? (mem.slips.clear(), mem.pdfs.clear(), Promise.resolve()) : Promise.all([tx('slips', 'readwrite', s => s.clear()), tx('pdfs', 'readwrite', s => s.clear())]),
  };
  // la busta salvata non porta con sé i campi di lavoro (cache) che iniziano con _
  const saveSlip = s => store.put(Object.fromEntries(Object.entries(s).filter(([k]) => k[0] !== '_')));

  /* ---------------- stato ---------------- */
  const S = { slips: [], sel: null, view: 'analisi', filter: 'all', open: new Set(), allOk: false, busy: false };

  /* ---------------- pdf.js ---------------- */
  let libP = null;
  function lib() {
    if (!libP) libP = import(new URL('vendor/pdfjs/pdf.min.js', document.baseURI).href).then(m => {
      m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.js', document.baseURI).href;
      return m;
    });
    return libP;
  }
  async function openPdf(bytes, name, known) {
    const L = await lib();
    const task = L.getDocument({ data: bytes, isEvalSupported: false, verbosity: 0, password: known && known.pw || undefined });
    task.onPassword = (update, reason) => {
      askPassword(name, reason === 2).then(pw => {
        if (pw == null) { task.destroy(); return; }
        if (known) known.pw = pw;
        update(pw);
      });
    };
    return task.promise;
  }

  /* ---------------- dati derivati ---------------- */
  function eff(slip) {
    const key = JSON.stringify(slip.edits || {});
    if (slip._eff && slip._effKey === key) return slip._eff;
    const p = JSON.parse(JSON.stringify(slip.parsed));
    const e = slip.edits || {};
    if (e.period) p.period = Object.assign({ kind: 'ordinaria' }, e.period);
    if (e.name) p.employee = Object.assign({}, p.employee, { name: e.name });
    const ev = e.voci || {};
    for (const i in ev) {
      const v = p.voci[i];
      if (!v) continue;
      if (ev[i].off) v.off = true;
      if (ev[i].swap) { const c = v.comp; v.comp = v.trat; v.trat = c; }
    }
    slip._eff = p; slip._effKey = key;
    return p;
  }
  const personKey = p => (p.employee && p.employee.cf) || (p.employee && p.employee.name ? 'N:' + G.normDesc(p.employee.name) : 'Z:' + G.normDesc(p.company || 'senza nome'));
  const personName = p => (p.employee && p.employee.name) || (p.employee && p.employee.cf) || 'Dipendente senza nome';
  const kindOf = p => (p.period && p.period.kind) || 'ordinaria';
  const sortKey = s => { const p = eff(s); return (periodIndex(p.period) || 0) * 3 + ({ ordinaria: 0, quattordicesima: 1, tredicesima: 2 })[kindOf(p)]; };
  function samePerson(slip) {
    const k = personKey(eff(slip));
    return S.slips.filter(s => personKey(eff(s)) === k).sort((a, b) => sortKey(a) - sortKey(b));
  }
  function prevOf(slip) {
    if (slip.cmp === 'none') return null;
    if (slip.cmp) { const c = S.slips.find(s => s.id === slip.cmp); if (c) return c; }
    const cur = eff(slip), pi = periodIndex(cur.period), kind = kindOf(cur);
    let best = null, bi = -Infinity;
    for (const s of samePerson(slip)) {
      if (s === slip) continue;
      const f = eff(s), i = periodIndex(f.period);
      if (kindOf(f) !== kind || i == null || pi == null || i >= pi) continue;
      if (i > bi) { bi = i; best = s; }
    }
    return best;
  }
  function analysisOf(slip) {
    const prev = prevOf(slip);
    const key = JSON.stringify(slip.edits || {}) + '|' + (prev ? prev.id + JSON.stringify(prev.edits || {}) : '');
    if (slip._an && slip._anKey === key) return slip._an;
    slip._an = { R: A.analyze(eff(slip), prev ? eff(prev) : null), prev };
    slip._anKey = key;
    return slip._an;
  }
  const current = () => S.slips.find(s => s.id === S.sel) || latest();
  const latest = () => S.slips.slice().sort((a, b) => sortKey(b) - sortKey(a) || b.added - a.added)[0] || null;

  /* ---------------- caricamento ---------------- */
  async function sha(buf) {
    try {
      const h = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      let h = 2166136261; const u = new Uint8Array(buf);
      for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 16777619); }
      return 'f' + (h >>> 0).toString(16) + '-' + u.length;
    }
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  async function importFiles(list) {
    const files = Array.from(list || []).filter(f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
    if (!files.length) { toast('Scegli uno o più file PDF.', 'err'); return; }
    setBusy(true);
    const added = [];
    for (const f of files) {
      try {
        const buf = await f.arrayBuffer();
        const hash = await sha(buf);
        const dup = S.slips.find(s => s.hash === hash);
        if (dup) { added.push(dup); toast(f.name + ' era già nell\'archivio.'); continue; }
        const known = { pw: null };
        const pdf = await openPdf(new Uint8Array(buf.slice(0)), f.name, known);
        const pages = await X.extractPages(pdf);
        pdf.destroy();
        const parsed = P.parsePayslip(pages, { fileName: f.name });
        if (parsed.scanned) {
          toast(f.name + ': è una scansione (un\'immagine), non contiene testo da leggere. Chiedi all\'ufficio paghe il PDF originale scaricato dal programma paghe.', 'err', 9000);
          continue;
        }
        const text = parsed.text; delete parsed.text;
        const slip = { id: uid(), hash, fileName: f.name, added: Date.now(), pages: pages.length, parsed, text, edits: {}, pw: known.pw || null };
        await saveSlip(slip);
        await store.putPdf(slip.id, buf);
        S.slips.push(slip);
        added.push(slip);
      } catch (e) {
        if (e && e.name === 'PasswordException') toast(f.name + ': senza la password non si può aprire.', 'err');
        else toast(f.name + ': non riesco a leggerlo' + (e && e.message ? ' (' + e.message + ')' : '') + '.', 'err', 8000);
        console.error(e);
      }
    }
    setBusy(false);
    if (!added.length) { render(); return; }
    const top = added.slice().sort((a, b) => sortKey(b) - sortKey(a))[0];
    select(top.id);
    const n = added.length;
    const R = analysisOf(top).R;
    toast(n === 1 ? 'Busta di ' + periodLabel(eff(top).period) + ' letta' + (R.verified ? ': i conti tornano con i totali stampati.' : '.') : n + ' buste lette. Ti mostro la più recente.');
  }

  async function loadDemo() {
    closeMenu();
    const names = ['A-2026-09.pdf', 'A-2026-10.pdf', 'A-2026-11.pdf', 'B-2026-10.pdf', 'B-2026-11.pdf'];
    setBusy(true);
    try {
      const files = await Promise.all(names.map(async n => {
        const r = await fetch(new URL('esempi/' + n, document.baseURI).href);
        if (!r.ok) throw new Error('esempio non trovato');
        return new File([await r.blob()], 'Esempio ' + n, { type: 'application/pdf' });
      }));
      setBusy(false);
      await importFiles(files);
    } catch (e) {
      setBusy(false);
      toast('Non riesco a scaricare gli esempi: serve la connessione.', 'err');
    }
  }

  /* ---------------- navigazione ---------------- */
  function select(id) {
    if (S.sel !== id) { S.open.clear(); S.filter = 'all'; S.allOk = false; }
    S.sel = id; S.view = 'analisi';
    render();
    window.scrollTo({ top: 0 });
  }
  function setView(v) { S.view = v; render(); window.scrollTo({ top: 0 }); }

  function render() {
    document.body.classList.toggle('v-analisi', S.view === 'analisi');
    document.body.classList.toggle('v-archivio', S.view === 'archivio');
    $('#tabA').setAttribute('aria-pressed', S.view === 'analisi');
    $('#tabB').setAttribute('aria-pressed', S.view === 'archivio');
    $('#archCount').textContent = S.slips.length ? S.slips.length : '';
    if (S.view === 'analisi') renderAnalisi(); else renderArchivio();
  }

  /* ---------------- vuoto ---------------- */
  function heroHtml() {
    return `<div class="hero">
      <div class="drop" id="drop" role="button" tabindex="0" aria-label="Carica una busta paga in PDF">
        <div class="big">${ICON.up}</div>
        <h2>Carica la busta paga in PDF</h2>
        <p>Leggo ogni voce, ti spiego cosa significa, controllo che i conti tornino e ti dico cosa è cambiato rispetto al mese prima. Puoi caricare più mesi insieme.</p>
        <div class="row"><button class="btn" type="button" id="heroUp">${ICON.up}Scegli i PDF</button><button class="btn ghost" type="button" id="heroDemo">Prova con buste d'esempio</button></div>
        <p class="small faint">Oppure trascina qui i file. I PDF protetti da password si aprono chiedendo la password.</p>
      </div>
      <div class="feats">
        <div class="feat"><span class="ic">${ICON.search}</span><b>Ogni voce spiegata</b><span>Cos'è, come si calcola e cosa controllare: retribuzione, straordinari, malattia, contributi, IRPEF, addizionali, TFR.</span></div>
        <div class="feat"><span class="ic">${ICON.compare}</span><b>Confronto con il mese prima</b><span>Voci nuove, sparite o cambiate, e perché il netto è salito o sceso, voce per voce.</span></div>
        <div class="feat"><span class="ic">${ICON.lock}</span><b>Solo sul tuo dispositivo</b><span>Il PDF viene letto nel browser e salvato qui: non viene mandato su nessun server.</span></div>
      </div>
    </div>`;
  }

  /* ---------------- analisi ---------------- */
  function renderAnalisi() {
    const hero = $('#hero'), work = $('#work');
    if (!S.slips.length) {
      work.hidden = true; hero.hidden = false;
      hero.innerHTML = heroHtml();
      $('#drop').addEventListener('click', e => { if (!e.target.closest('button')) pickFiles(); });
      $('#drop').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickFiles(); } });
      $('#heroUp').addEventListener('click', pickFiles);
      $('#heroDemo').addEventListener('click', loadDemo);
      return;
    }
    hero.hidden = true; work.hidden = false;
    const slip = current();
    S.sel = slip.id;
    const cur = eff(slip);
    const { R, prev: prevSlip } = analysisOf(slip);
    const prev = prevSlip ? eff(prevSlip) : null;
    const col = $('#acol');
    col.innerHTML = headHtml(slip, cur, prevSlip, prev, R) + kpiHtml(cur, prev, R) + findsHtml(R) + netHtml(cur, prev, R) + flowHtml(cur, R) + vociHtml(cur, prev, R) + ctrHtml(cur, prev, R) + fiscoHtml(cur, prev) + datiHtml(slip, cur) +
      '<p class="disclaimer">Strumento di controllo: legge il PDF e rifà i conti, ma non sostituisce l\'ufficio paghe o un consulente del lavoro. Regole fiscali del 2026. Se qualcosa non torna, chiedi spiegazioni portando i numeri che vedi qui.</p>';
    bindAnalisi(slip, cur, prev, R);
    showPdf(slip);
  }

  function headHtml(slip, cur, prevSlip, prev, R) {
    const e = cur.employee || {};
    const name = personName(cur);
    const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
    const meta = [cur.company, e.ccnl, e.livello ? 'livello ' + e.livello : null, e.partTime ? 'part-time ' + pct(e.partTime, 0) : null].filter(Boolean).map(esc).join(' · ');
    const list = samePerson(slip);
    const idx = list.indexOf(slip);
    const others = list.filter(s => s !== slip).reverse();
    const opts = ['<option value="none"' + (!prevSlip ? ' selected' : '') + '>Nessuna</option>'].concat(others.map(s => '<option value="' + s.id + '"' + (prevSlip === s ? ' selected' : '') + '>' + esc(periodLabel(eff(s).period)) + '</option>'));
    const ver = R.verified ? '<span class="chip ok">' + ICON.ok + 'Lettura verificata</span>' : R.verified === false ? '<span class="chip warn">Lettura da controllare</span>' : '';
    return `<div class="card head">
      <div class="who"><div class="avatar">${esc(ini)}</div><div style="min-width:0;flex:1"><h1>${esc(name)}</h1><div class="meta">${meta || '&nbsp;'}</div></div></div>
      <div class="chips">
        <button class="iconbtn" type="button" id="pPrev" aria-label="Busta precedente" ${idx > 0 ? '' : 'disabled style="opacity:.35"'}>${ICON.back}</button>
        <span class="chip period">${esc(periodLabel(cur.period))}</span>
        <button class="iconbtn" type="button" id="pNext" aria-label="Busta successiva" ${idx < list.length - 1 ? '' : 'disabled style="opacity:.35"'}>${ICON.go}</button>
        ${ver}
      </div>
      ${!cur.period ? '<p class="note">Non ho trovato il mese di questa busta: indicalo in fondo, in «Dati della busta», così posso confrontarla con le altre.</p>' : ''}
      <div class="cmp">
        <label class="muted small" for="cmpSel">Confronta con</label>
        <select id="cmpSel">${opts.join('')}</select>
        <span class="spacer"></span>
        <button class="btn ghost small" type="button" id="openPdf">${ICON.doc}Originale</button>
      </div>
    </div>`;
  }

  function kpiHtml(cur, prev, R) {
    const T = cur.totals || {}, PT = prev ? prev.totals || {} : {};
    const v = (t, k, sum) => t[k] != null ? t[k] : sum;
    const netto = v(T, 'netto', r2(R.sumComp - R.sumTrat)), comp = v(T, 'competenze', R.sumComp), trat = v(T, 'trattenute', R.sumTrat);
    const pl = prev ? periodLabel(prev.period, true) : '';
    const delta = (a, b, upGood) => {
      if (!prev || a == null || b == null) return '<span>' + (prev ? '' : 'nessun mese da confrontare') + '</span>';
      const d = r2(a - b);
      if (Math.abs(d) < 0.005) return '<span>uguale a ' + esc(pl) + '</span>';
      const good = upGood ? d > 0 : d < 0;
      return '<b class="' + (good ? 'up' : 'down') + '">' + (d > 0 ? '▲ ' : '▼ ') + eur(d, true) + '</b><span>rispetto a ' + esc(pl) + '</span>';
    };
    const pc = prev ? (PT.competenze != null ? PT.competenze : null) : null;
    const pt = prev ? (PT.trattenute != null ? PT.trattenute : null) : null;
    const c = R.count;
    const outcome = c.err ? c.err + '<small>' + (c.err === 1 ? 'errore' : 'errori') + (c.warn ? ' · ' + c.warn + ' da controllare' : '') + '</small>' : c.warn ? c.warn + '<small>da controllare</small>' : 'Tutto regolare';
    return `<div class="kpis">
      <div class="kpi main"><span class="label">Netto del mese</span><span class="v">${eur(netto)}</span><span class="d">${delta(netto, prev ? PT.netto : null, true)}</span></div>
      <div class="kpi"><span class="label">Competenze (lordo)</span><span class="v">${eur(comp)}</span><span class="d">${delta(comp, pc, true)}</span></div>
      <div class="kpi"><span class="label">Trattenute</span><span class="v">${eur(trat)}</span><span class="d">${delta(trat, pt, false)}</span></div>
      <div class="kpi"><span class="label">Controlli</span><span class="v" style="color:var(${c.err ? '--err' : c.warn ? '--warn' : '--ok'})">${outcome}</span><span class="d"><span>${R.verified ? 'voci e totali coincidono' : 'vedi i controlli qui sotto'}</span></span></div>
    </div>
    <div class="card"><p class="summary">${esc(R.summary)}</p></div>`;
  }

  function findsHtml(R) {
    const F = R.findings;
    const shown = F.filter(f => f.sev !== 'ok' || S.allOk);
    const okN = F.filter(f => f.sev === 'ok').length;
    const tag = { err: 'Errore', warn: 'Da controllare', info: 'Novità', ok: 'Regolare' };
    const c = R.count;
    const counts = [c.err ? '<span class="chip err">' + c.err + ' ' + (c.err === 1 ? 'errore' : 'errori') + '</span>' : '', c.warn ? '<span class="chip warn">' + c.warn + ' da controllare</span>' : '', c.info ? '<span class="chip">' + c.info + ' ' + (c.info === 1 ? 'novità' : 'novità') + '</span>' : '', okN ? '<span class="chip ok">' + okN + ' regolari</span>' : ''].join('');
    const items = shown.map((f, i) => {
      const ref = f.ref ? ' data-ref="' + esc(JSON.stringify(f.ref)) + '"' : '';
      return `<${f.ref ? 'button type="button"' : 'div'} class="find ${f.sev}"${ref}><span class="si">${ICON[f.sev]}</span><span style="min-width:0"><b><span class="sevtag">${tag[f.sev]}</span>${esc(f.title)}</b><span>${esc(f.text)}</span></span>${f.ref ? '<span class="go">' + ICON.go + '</span>' : ''}</${f.ref ? 'button' : 'div'}>`;
    }).join('');
    return `<div class="card" id="cFinds"><h2>Controlli<span class="right counts">${counts}</span></h2>
      <div class="finds">${items || '<p class="muted">Nessun controllo da segnalare.</p>'}</div>
      ${okN ? '<button class="more" type="button" id="toggleOk">' + (S.allOk ? 'Nascondi i controlli superati' : 'Mostra anche i controlli superati (' + okN + ')') + '</button>' : ''}
    </div>`;
  }

  function netHtml(cur, prev, R) {
    if (!prev || R.netDelta == null) return '';
    const T = cur.totals || {}, PT = prev.totals || {};
    let parts = R.parts.slice();
    if (!parts.length) return `<div class="card"><h2>Perché il netto è cambiato<span class="sub">rispetto a ${esc(plc(prev.period))}</span></h2><p class="muted">Il netto è uguale e nessuna voce è cambiata.</p></div>`;
    const MAX = 8;
    if (parts.length > MAX) {
      const rest = parts.slice(MAX - 1);
      parts = parts.slice(0, MAX - 1).concat([{ label: 'Altre ' + rest.length + ' voci', delta: r2(rest.reduce((s, p) => s + p.delta, 0)), status: 'rest' }]);
    }
    const m = Math.max.apply(null, parts.map(p => Math.abs(p.delta))) || 1;
    const rows = parts.map(p => {
      const w = Math.max(1.5, Math.abs(p.delta) / m * 48);
      const st = p.status === 'new' ? 'voce nuova' : p.status === 'gone' ? 'voce sparita' : p.status === 'rest' ? '' : 'importo cambiato';
      const tip = '<b>' + esc(p.label) + '</b><br>' + (p.delta > 0 ? 'Ha aumentato' : 'Ha ridotto') + ' il netto di ' + eur(Math.abs(p.delta)) + (st ? '<br>' + st : '');
      return `<div class="bar" role="listitem" data-tip="${esc(tip)}"${p.i != null ? ' data-voce="' + p.i + '"' : ''}>
        <span class="bl">${esc(p.label)}</span>
        <span style="display:grid;grid-template-columns:minmax(0,1fr) 84px;gap:10px;align-items:center"><span class="bt"><span class="bf ${p.delta > 0 ? 'p' : 'n'}" style="width:${w.toFixed(2)}%"></span></span><span class="num" style="text-align:right;font-weight:600;font-size:13px">${eur(p.delta, true)}</span></span>
      </div>`;
    }).join('');
    const n1 = T.netto, n0 = PT.netto;
    return `<div class="card" id="cNet"><h2>Perché il netto è cambiato<span class="sub">effetto di ogni voce, rispetto a ${esc(plc(prev.period))}</span></h2>
      <div class="legend"><span><i style="background:var(--pos)"></i>Ha aumentato il netto</span><span><i style="background:var(--neg)"></i>Ha ridotto il netto</span></div>
      <div class="bars" role="list">${rows}
        <div class="tot"><span>Netto ${n0 != null && n1 != null ? '<span class="muted num" style="font-weight:500">' + eur(n0) + ' → ' + eur(n1) + '</span>' : ''}</span><span class="num" style="text-align:right">${eur(R.netDelta, true)}</span></div>
      </div></div>`;
  }

  function flowHtml(cur, R) {
    const rows = R.rows.filter(r => r.v);
    if (!rows.length) return '';
    const T = cur.totals || {};
    const comp = T.competenze != null ? T.competenze : R.sumComp;
    const grp = { inps: 0, fis: 0, ass: 0, alt: 0 };
    let compNeg = 0;
    for (const r of rows) {
      const v = r.v;
      if (v.comp && v.comp < 0) compNeg += v.comp;
      if (!v.trat) continue;
      const g = r.g;
      const k = !g ? 'alt' : (g.cat === 'inps' || g.id === 'fondo-pens') ? 'inps' : g.cat === 'fis' ? 'fis' : g.cat === 'ass' ? 'ass' : 'alt';
      grp[k] += v.trat;
    }
    const lines = [['Competenze (lordo)', comp, '']];
    if (grp.inps) lines.push(['Contributi (INPS e fondi)', -grp.inps, 'Servono per la pensione e per i fondi del contratto']);
    if (grp.fis) lines.push(['Imposte (IRPEF e addizionali)', -grp.fis, 'Versate allo Stato, alla regione e al comune']);
    if (grp.ass) lines.push(['Assenze tolte', -grp.ass, 'Giorni non pagati o pagati da altri (INPS)']);
    if (grp.alt) lines.push(['Altre trattenute', -grp.alt, 'Sindacato, prestiti, anticipi, mensa…']);
    const tot = lines.reduce((s, l) => s + l[1], 0);
    if (T.netto != null && Math.abs(T.netto - tot) >= 0.01) lines.push([Math.abs(T.netto - tot) < 1 ? 'Arrotondamenti' : 'Differenza non spiegata', T.netto - tot, '']);
    return `<div class="card"><h2>Dal lordo al netto<span class="sub">come si arriva alla cifra che ricevi</span></h2>
      <dl class="kv">${lines.map(l => `<dt>${esc(l[0])}${l[2] ? '<br><span class="small faint">' + esc(l[2]) + '</span>' : ''}</dt><dd>${l === lines[0] ? eur(l[1]) : eur(l[1], true)}</dd>`).join('')}
      <dt><b style="color:var(--fg)">Netto</b></dt><dd style="font-size:16px">${eur(T.netto != null ? T.netto : tot)}</dd></dl>
    </div>`;
  }

  function vociHtml(cur, prev, R) {
    const has = !!prev;
    const cnt = { all: R.rows.length, changed: 0, new: 0, gone: 0 };
    R.rows.forEach(r => { if (r.status === 'changed' || r.status === 'new' || r.status === 'gone') cnt.changed++; if (r.status === 'new') cnt.new++; if (r.status === 'gone') cnt.gone++; });
    if (!has) S.filter = 'all';
    const f = S.filter;
    const rows = R.rows.filter(r => f === 'all' || (f === 'changed' && r.status !== 'same') || r.status === f);
    const pl = prev ? periodLabel(prev.period, true) : '';
    const cl = periodLabel(cur.period, true);
    const filt = has ? `<div class="filters" role="group" aria-label="Filtra le voci">
      <button type="button" data-f="all" aria-pressed="${f === 'all'}">Tutte ${cnt.all}</button>
      <button type="button" data-f="changed" aria-pressed="${f === 'changed'}">Cambiate ${cnt.changed}</button>
      ${cnt.new ? `<button type="button" data-f="new" aria-pressed="${f === 'new'}">Nuove ${cnt.new}</button>` : ''}
      ${cnt.gone ? `<button type="button" data-f="gone" aria-pressed="${f === 'gone'}">Sparite ${cnt.gone}</button>` : ''}
    </div>` : '';
    const head = has
      ? `<div class="vh"><span>Voce</span><span>Quantità</span><span>${esc(cl)}</span><span>${esc(pl)}</span><span>Differenza</span></div>`
      : `<div class="vh"><span>Voce</span><span>Quantità</span><span>Base</span><span>Importo</span><span></span></div>`;
    const body = rows.map(r => voceRow(r, has, prev)).join('');
    return `<div class="card" id="cVoci"><h2>Voce per voce<span class="sub">tocca una voce per la spiegazione</span></h2>${filt}
      <div class="vt">${head}${body || '<p class="muted" style="padding:10px">Nessuna voce in questo filtro.</p>'}</div>
      <p class="small faint">Importi in euro. Le trattenute hanno il segno meno; la differenza è l'effetto sul netto.${has ? ' Pallino blu: voce nuova; ambra: cambiata; grigio: sparita.' : ''}</p></div>`;
  }

  const amtOf = v => v ? (v.comp ? v.comp - (v.trat || 0) : v.trat ? -v.trat : null) : null;
  const qtyOf = v => v && v.qty != null ? num(v.qty) + (v.unit === 'ore' ? ' ore' : v.unit === 'gg' ? ' gg' : v.unit === '%' ? '%' : '') : '';
  const money = n => n == null ? '' : num(n, 2);

  function voceRow(r, has, prev) {
    const v = r.v || r.p;
    const key = (r.v ? 'c' : 'p') + v.i;
    const open = S.open.has(key);
    const g = r.g;
    const sub = (v.code ? '<span class="code">' + esc(v.code) + '</span> · ' : '') + (g ? esc(G.CATS[g.cat]) + (G.normDesc(g.name) !== G.normDesc(v.desc) ? ' · ' + esc(g.name) : '') : 'Voce specifica');
    const a = amtOf(r.v), pa = amtOf(r.p);
    let cols;
    if (has) {
      const d = r.status === 'same' ? null : r2((a || 0) - (pa || 0));
      const dl = d == null || Math.abs(d) < 0.005 ? (r.status === 'changed' ? 'quantità' : '') : eur(d, true).replace(' €', '');
      cols = `<span class="c q">${esc(qtyOf(r.v || r.p))}</span><span class="c amt">${r.v ? money(a) || (r.v.qty != null ? '—' : '0,00') : '—'}</span><span class="c prev">${r.p ? money(pa) || (r.p.qty != null ? '—' : '0,00') : '—'}</span><span class="c dl ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${esc(dl)}</span>`;
    } else {
      cols = `<span class="c q">${esc(qtyOf(v))}</span><span class="c prev">${v.base != null ? esc(num(v.base)) : ''}</span><span class="c amt">${money(a) || '—'}</span><span></span>`;
    }
    const cls = ['vr', open ? 'open' : '', r.status === 'gone' ? 'gone' : '', v.off ? 'off' : ''].join(' ');
    let html = `<button type="button" class="${cls}" data-row="${key}" aria-expanded="${open}" id="row-${key}"><span class="d"><span class="dot ${has ? r.status : 'same'}"></span><span class="t"><b>${esc(v.desc)}</b><small>${sub}</small></span></span>${cols}</button>`;
    if (open) html += voceDetail(r, has, prev, key);
    return html;
  }

  function voceDetail(r, has, prev, key) {
    const v = r.v || r.p, g = r.g;
    const out = [];
    out.push('<div><h4>Cos\'è</h4><p>' + (g ? esc(g.text) : 'Non riconosco questa voce: probabilmente è specifica della tua azienda o del tuo contratto. ' + (v.comp ? 'È una competenza (soldi in più).' : v.trat ? 'È una trattenuta (soldi in meno).' : '')) + '</p></div>');
    if (r.calc) out.push('<div class="calc ' + (r.calc.ok ? 'ok' : 'bad') + '">' + (r.calc.ok ? ICON.ok : ICON.warn) + '<span>' + esc(r.calc.text) + (r.calc.ok ? '' : ' — da verificare') + '</span></div>');
    if (has && prev) {
      const pl = plc(prev.period);
      let t = '';
      if (r.status === 'new') t = 'Non c\'era a ' + pl + ': è nuova questo mese' + (r.v.comp || r.v.trat ? ' (' + eur(amtOf(r.v), true) + ' sul netto).' : '.');
      else if (r.status === 'gone') t = 'C\'era a ' + pl + (amtOf(r.p) != null ? ' (' + eur(amtOf(r.p)) + ')' : '') + ', questo mese non c\'è.';
      else if (r.status === 'same') t = 'Uguale a ' + pl + '.';
      else {
        const parts = [];
        const a = amtOf(r.v), pa = amtOf(r.p);
        if (a != null || pa != null) parts.push('era ' + eur(pa || 0) + ', ora ' + eur(a || 0) + ' (' + eur(r2((a || 0) - (pa || 0)), true) + ' sul netto)');
        if (r.v.qty != null && r.p.qty != null && Math.abs(r.v.qty - r.p.qty) > 0.001) parts.push('quantità da ' + qtyOf(r.p) + ' a ' + qtyOf(r.v));
        if (r.v.base != null && r.p.base != null && Math.abs(r.v.base - r.p.base) > 0.00001) parts.push('base da ' + num(r.p.base) + ' a ' + num(r.v.base));
        t = 'Rispetto a ' + pl + ': ' + parts.join('; ') + '.';
      }
      out.push('<div><h4>Rispetto al mese di confronto</h4><p>' + esc(t) + '</p></div>');
    }
    if (g && g.tip) out.push('<div><h4>Da controllare</h4><p>' + esc(g.tip) + '</p></div>');
    if (r.v) {
      const ed = (current().edits.voci || {})[r.v.i] || {};
      out.push(`<div class="acts">
        <button class="btn ghost small" type="button" data-act="pdf" data-i="${r.v.i}">${ICON.eye}Mostra nel PDF</button>
        <button class="btn ghost small" type="button" data-act="swap" data-i="${r.v.i}" title="Se l'ho letta nella colonna sbagliata">${ICON.swap}${ed.swap ? 'Rimetti come letta' : (r.v.comp ? 'È una trattenuta' : 'È una competenza')}</button>
        <button class="btn ghost small" type="button" data-act="off" data-i="${r.v.i}" title="Se non è una voce della busta">${ICON.off}${ed.off ? 'Rimetti la voce' : 'Non è una voce'}</button>
      </div>`);
    }
    return '<div class="vx" id="vx-' + key + '">' + out.join('') + '</div>';
  }

  function ctrHtml(cur, prev, R) {
    if (!R.counters.length) return '';
    const pl = prev ? periodLabel(prev.period, true) : '';
    const tiles = R.counters.map(c => {
      const u = c.unit === 'gg' ? 'giorni' : c.unit === 'ore' ? 'ore' : '';
      const x = c.cur;
      const d = c.delta != null && Math.abs(c.delta) > 0.001 ? (c.delta > 0 ? '+' : '') + num(c.delta) + ' rispetto a ' + pl : c.delta != null ? 'uguale a ' + pl : '';
      return `<button type="button" class="ctr${c.bad ? ' bad' : ''}" data-ctr="${esc(c.k)}">
        <span class="top2"><b>${esc(c.name)}</b><span class="small muted">${esc(u)}</span></span>
        <span><span class="big">${x.res != null ? num(x.res) : '—'}</span> <span class="small muted">saldo</span></span>
        <span class="grid small"><span><span class="faint">Anno prima</span><b>${x.prev != null ? num(x.prev) : '—'}</b></span><span><span class="faint">Maturato</span><b>${x.mat != null ? num(x.mat) : '—'}</b></span><span><span class="faint">Goduto</span><b>${x.god != null ? num(x.god) : '—'}</b></span></span>
        ${d ? '<span class="small muted">' + esc(d) + '</span>' : ''}
        ${c.notes.length ? '<span class="small muted">' + esc(c.notes.join(' ')) + '</span>' : ''}
      </button>`;
    }).join('');
    return `<div class="card" id="cCtr"><h2>Ferie e permessi<span class="sub">i contatori stampati sulla busta</span></h2><div class="ctrs">${tiles}</div></div>`;
  }

  function fiscoHtml(cur, prev) {
    const T = cur.totals || {}, PT = prev ? prev.totals || {} : {}, tf = cur.tfr || {}, pr = cur.prog || {};
    const L = [];
    const row = (label, k, val, pval, note) => { if (val == null) return; L.push({ label, k, val, pval, note }); };
    row('Imponibile previdenziale (INPS)', 'impInps', T.impInps, PT.impInps, 'La parte dello stipendio su cui si calcolano i contributi');
    row('Contributi INPS', 'contribInps', T.contribInps, PT.contribInps);
    row('Imponibile fiscale (IRPEF)', 'impIrpef', T.impIrpef, PT.impIrpef, 'Stipendio meno contributi e fondi: qui si applica l\'IRPEF');
    row('IRPEF lorda', 'irpefLorda', T.irpefLorda, PT.irpefLorda);
    row('Detrazioni', 'detrazioni', T.detrazioni, PT.detrazioni, 'Riducono l\'IRPEF');
    row('IRPEF netta', 'irpefNetta', T.irpefNetta, PT.irpefNetta);
    row('Quota TFR del mese', 'tfrQuota', tf.tfrQuota, prev && prev.tfr ? prev.tfr.tfrQuota : null, 'Non è nel netto: si accumula');
    row('Fondo TFR accumulato', 'tfrFondo', tf.tfrFondo, prev && prev.tfr ? prev.tfr.tfrFondo : null);
    row('Imponibile IRPEF dall\'inizio dell\'anno', 'prog.impIrpef', pr.impIrpef, prev && prev.prog ? prev.prog.impIrpef : null);
    row('IRPEF pagata dall\'inizio dell\'anno', 'prog.irpefPagata', pr.irpefPagata, prev && prev.prog ? prev.prog.irpefPagata : null);
    if (!L.length) return '';
    return `<div class="card" id="cFisco"><h2>Fisco, contributi e TFR<span class="sub">i riquadri in fondo alla busta</span></h2>
      <dl class="kv">${L.map(l => `<dt><button type="button" data-pos="${esc(l.k)}">${esc(l.label)}</button>${l.note ? '<br><span class="small faint">' + esc(l.note) + '</span>' : ''}</dt><dd>${eur(l.val)}${l.pval != null && Math.abs(l.val - l.pval) >= 0.01 ? '<br><span class="small muted" style="font-weight:500">' + eur(r2(l.val - l.pval), true) + '</span>' : ''}</dd>`).join('')}</dl></div>`;
  }

  function datiHtml(slip, cur) {
    const e = cur.employee || {};
    const D = [
      ['Dipendente', e.name], ['Codice fiscale', e.cf], ['Matricola', e.matricola], ['Azienda', cur.company], ['Contratto (CCNL)', e.ccnl],
      ['Livello', e.livello], ['Qualifica', e.qualifica], ['Data di assunzione', e.assunzione], ['Part-time', e.partTime != null ? pct(e.partTime, 0) : null],
      ['IBAN', cur.iban ? A.maskIban(cur.iban) + (cur.ibanValid === false ? ' · non valido' : ' · valido') : null],
      ['File', slip.fileName + ' · ' + slip.pages + (slip.pages === 1 ? ' pagina' : ' pagine')],
    ].filter(x => x[1] != null && x[1] !== '');
    const p = cur.period || {};
    const months = A.MESI.map((m, i) => '<option value="' + (i + 1) + '"' + (p.month === i + 1 ? ' selected' : '') + '>' + m.charAt(0).toUpperCase() + m.slice(1) + '</option>').join('');
    const kinds = [['ordinaria', 'Mensile'], ['tredicesima', 'Tredicesima'], ['quattordicesima', 'Quattordicesima']].map(k => '<option value="' + k[0] + '"' + (kindOf(cur) === k[0] ? ' selected' : '') + '>' + k[1] + '</option>').join('');
    const edited = slip.edits && (slip.edits.period || slip.edits.name || Object.keys(slip.edits.voci || {}).length);
    return `<div class="card" id="cDati"><h2>Dati della busta<span class="right"><button class="btn ghost small danger" type="button" id="delSlip">${ICON.trash}Elimina</button></span></h2>
      <dl class="kv">${D.map(d => '<dt>' + esc(d[0]) + '</dt><dd style="font-weight:500">' + esc(d[1]) + '</dd>').join('')}</dl>
      <div class="note">Se ho letto male il mese o il nome, correggili qui: le correzioni restano salvate.</div>
      <div class="edit">
        <label>Mese<select id="eMonth"><option value="">—</option>${months}</select></label>
        <label>Anno<input type="number" id="eYear" inputmode="numeric" min="2000" max="2100" value="${p.year || ''}"></label>
        <label>Tipo<select id="eKind">${kinds}</select></label>
        <label style="grid-column:1/-1">Nome del dipendente<input type="text" id="eName" value="${esc(e.name || '')}" autocomplete="off"></label>
      </div>
      <div class="acts" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn small" type="button" id="eSave">Salva correzioni</button>${edited ? '<button class="btn ghost small" type="button" id="eReset">Torna alla lettura originale</button>' : ''}</div>
      <details class="raw"><summary>Testo letto dal PDF</summary><pre>${esc((slip.text || []).join('\n\n— pagina successiva —\n\n'))}</pre></details>
    </div>`;
  }

  function bindAnalisi(slip, cur, prev, R) {
    const list = samePerson(slip), idx = list.indexOf(slip);
    $('#pPrev').addEventListener('click', () => idx > 0 && select(list[idx - 1].id));
    $('#pNext').addEventListener('click', () => idx < list.length - 1 && select(list[idx + 1].id));
    $('#cmpSel').addEventListener('change', e => {
      const v = e.target.value;
      const auto = (() => { const c = slip.cmp; slip.cmp = null; const p = prevOf(slip); slip.cmp = c; return p; })();
      slip.cmp = v === 'none' ? 'none' : (auto && auto.id === v ? null : v);
      saveSlip(slip); render();
    });
    $('#openPdf').addEventListener('click', () => { openPdfPane(); });
    const tg = $('#toggleOk'); if (tg) tg.addEventListener('click', () => { S.allOk = !S.allOk; render(); });
    $('#eSave').addEventListener('click', () => {
      const m = +$('#eMonth').value, y = +$('#eYear').value, k = $('#eKind').value, n = $('#eName').value.trim();
      const ed = slip.edits = slip.edits || {};
      const orig = slip.parsed;
      if (m && y >= 2000 && y <= 2100) {
        const op = orig.period || {};
        if (op.month === m && op.year === y && (op.kind || 'ordinaria') === k) delete ed.period; else ed.period = { month: m, year: y, kind: k };
      } else if (m || y) { toast('Indica mese e anno (es. 2026).', 'err'); return; }
      if (n && n !== ((orig.employee || {}).name || '')) ed.name = n; else delete ed.name;
      saveSlip(slip); toast('Correzioni salvate.'); render();
    });
    const rs = $('#eReset'); if (rs) rs.addEventListener('click', () => { slip.edits = {}; saveSlip(slip); toast('Rimessa la lettura originale.'); render(); });
    armTwice($('#delSlip'), 'Tocca di nuovo per eliminare', async () => {
      await store.del(slip.id);
      S.slips = S.slips.filter(s => s !== slip);
      S.slips.forEach(s => { if (s.cmp === slip.id) s.cmp = null; });
      S.sel = null; pdfView.id = null;
      toast('Busta eliminata.'); render();
    });
  }

  function onColClick(e) {
    const slip = current(); if (!slip) return;
    const f = e.target.closest('.find[data-ref]');
    if (f) { goRef(JSON.parse(f.dataset.ref)); return; }
    const fb = e.target.closest('.filters button');
    if (fb) { S.filter = fb.dataset.f; render(); return; }
    const act = e.target.closest('[data-act]');
    if (act) { voceAction(slip, act.dataset.act, +act.dataset.i); return; }
    const row = e.target.closest('.vr');
    if (row) {
      const k = row.dataset.row;
      if (S.open.has(k)) S.open.delete(k); else S.open.add(k);
      render();
      const r = $('#row-' + k);
      if (S.open.has(k) && k[0] === 'c' && desktop()) highlight({ voce: +k.slice(1) }, false);
      if (r) r.scrollIntoView({ block: 'nearest' });
      return;
    }
    const bar = e.target.closest('.bar[data-voce]');
    if (bar) { goRef({ voce: +bar.dataset.voce }); return; }
    const ctr = e.target.closest('[data-ctr]');
    if (ctr) { highlight({ counter: ctr.dataset.ctr }, true); return; }
    const pos = e.target.closest('[data-pos]');
    if (pos) { highlight({ pos: pos.dataset.pos }, true); return; }
  }

  function voceAction(slip, act, i) {
    if (act === 'pdf') { openPdfPane(); highlight({ voce: i }, true); return; }
    const ed = slip.edits = slip.edits || {};
    const ev = ed.voci = ed.voci || {};
    const cur = ev[i] = ev[i] || {};
    if (act === 'swap') cur.swap = !cur.swap;
    if (act === 'off') cur.off = !cur.off;
    if (!cur.swap) delete cur.swap;
    if (!cur.off) delete cur.off;
    if (!Object.keys(cur).length) delete ev[i];
    saveSlip(slip);
    toast(act === 'off' ? (ev[i] && ev[i].off ? 'Voce esclusa: i controlli sono stati rifatti.' : 'Voce rimessa.') : 'Voce spostata: i controlli sono stati rifatti.');
    render();
  }

  function goRef(ref) {
    if (ref.voce != null) {
      S.filter = 'all';
      S.open.add('c' + ref.voce);
      render();
      const r = $('#row-c' + ref.voce);
      if (r) { r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('flash'); }
      if (desktop()) highlight(ref, true);
      return;
    }
    if (ref.counter) { const c = $('#cCtr'); if (c) c.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    highlight(ref, true);
  }

  /* ---------------- originale (PDF) con evidenziazione ---------------- */
  const pdfView = { id: null, pdf: null, pages: [], loading: null, width: 0, pending: null };
  function openPdfPane() {
    if (desktop()) { $('#pdfcol').scrollIntoView({ block: 'nearest' }); return; }
    document.body.classList.add('pdf-open');
    const s = current(); if (s) showPdf(s, true);
  }
  function closePdfPane() { document.body.classList.remove('pdf-open'); }
  function paneVisible() { return desktop() || document.body.classList.contains('pdf-open'); }

  async function showPdf(slip, force) {
    const box = $('#pdfscroll');
    $('#pdfTitle').textContent = 'Originale · ' + periodLabel(eff(slip).period);
    if (!paneVisible()) return;
    const w = Math.round(box.clientWidth - 4);
    if (pdfView.id === slip.id && !force && Math.abs(pdfView.width - w) < 8 && pdfView.pages.length) return;
    if (pdfView.id === slip.id && pdfView.loading) return pdfView.loading;
    pdfView.id = slip.id; pdfView.width = w;
    box.innerHTML = '<div class="pdfwait"><span class="busy"></span></div>';
    pdfView.loading = (async () => {
      try {
        const buf = await store.getPdf(slip.id);
        if (!buf) { box.innerHTML = '<div class="pdfwait">Il PDF originale non è più in questo browser.</div>'; return; }
        const known = { pw: slip.pw };
        const pdf = await openPdf(new Uint8Array(buf.slice(0)), slip.fileName, known);
        if (known.pw && known.pw !== slip.pw) { slip.pw = known.pw; saveSlip(slip); }
        if (pdfView.id !== slip.id) { pdf.destroy(); return; }
        box.innerHTML = '';
        pdfView.pages = [];
        const dpr = Math.min(2.5, window.devicePixelRatio || 1);
        for (let n = 1; n <= pdf.numPages; n++) {
          const page = await pdf.getPage(n);
          const vp1 = page.getViewport({ scale: 1 });
          const css = Math.max(260, Math.min(w, 900)) / vp1.width;
          const vp = page.getViewport({ scale: css * dpr });
          const div = document.createElement('div');
          div.className = 'pg';
          div.style.width = Math.round(vp1.width * css) + 'px';
          div.style.height = Math.round(vp1.height * css) + 'px';
          const cv = document.createElement('canvas');
          cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
          div.appendChild(cv); box.appendChild(div);
          pdfView.pages.push({ el: div, scale: css });
          await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        }
        pdf.destroy();
        if (pdfView.pending) { const p = pdfView.pending; pdfView.pending = null; highlight(p.ref, p.scroll); }
      } catch (e) {
        console.error(e);
        box.innerHTML = '<div class="pdfwait">Non riesco a mostrare il PDF.</div>';
      } finally { pdfView.loading = null; }
    })();
    return pdfView.loading;
  }

  function rectFor(ref) {
    const slip = current(); if (!slip) return null;
    const cur = eff(slip);
    if (ref.voce != null) {
      const v = cur.voci[ref.voce]; if (!v) return null;
      return { page: v.page, x0: v.x0 - 4, x1: v.x1 + 4, y0: v.y - v.h * 1.05 - 2, y1: v.yb + v.h * 0.35 + 2 };
    }
    if (ref.pos) { const p = cur.pos && cur.pos[ref.pos]; return p ? { page: p.page, x0: p.x0 - 4, x1: p.x1 + 4, y0: p.y0 - 2, y1: p.y1 + 2 } : null; }
    if (ref.counter) { const c = cur.counters && cur.counters[ref.counter]; return c ? { page: c.page, x0: c.x0 - 60, x1: c.x1 + 6, y0: c.y0 - 3, y1: c.y1 + 3 } : null; }
    return null;
  }
  function highlight(ref, scroll) {
    const rc = rectFor(ref);
    if (!rc) { if (scroll && !desktop()) toast('Non so dove si trova nel PDF.'); return; }
    if (!desktop() && scroll && !document.body.classList.contains('pdf-open')) openPdfPane();
    if (!pdfView.pages.length || pdfView.loading || pdfView.id !== current().id) { pdfView.pending = { ref, scroll }; return; }
    $$('.hl').forEach(h => h.remove());
    const pg = pdfView.pages[rc.page]; if (!pg) return;
    const s = pg.scale;
    const hl = document.createElement('div');
    hl.className = 'hl';
    hl.style.left = Math.max(0, rc.x0 * s) + 'px';
    hl.style.top = Math.max(0, rc.y0 * s) + 'px';
    hl.style.width = Math.max(12, (rc.x1 - rc.x0) * s) + 'px';
    hl.style.height = Math.max(8, (rc.y1 - rc.y0) * s) + 'px';
    pg.el.appendChild(hl);
    if (scroll || desktop()) {
      const box = $('#pdfscroll');
      const top = pg.el.offsetTop + rc.y0 * s - box.clientHeight / 2 + 20;
      box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      const left = rc.x0 * s - 20;
      if (pg.el.offsetWidth > box.clientWidth) box.scrollLeft = left;
    }
  }

  /* ---------------- archivio ---------------- */
  function renderArchivio() {
    const root = $('#vArchivio');
    if (!S.slips.length) {
      root.innerHTML = `<div class="arch"><div class="card empty-arch"><p>L'archivio è vuoto.</p><div style="display:flex;gap:10px;justify-content:center;margin-top:14px;flex-wrap:wrap"><button class="btn" type="button" id="aUp">${ICON.up}Carica PDF</button><button class="btn ghost" type="button" id="aDemo">Prova con buste d'esempio</button></div></div></div>`;
      $('#aUp').addEventListener('click', pickFiles); $('#aDemo').addEventListener('click', loadDemo);
      return;
    }
    const groups = new Map();
    for (const s of S.slips) {
      const k = personKey(eff(s));
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    }
    const people = [...groups.values()].map(list => list.sort((a, b) => sortKey(b) - sortKey(a)));
    people.sort((a, b) => personName(eff(a[0])).localeCompare(personName(eff(b[0])), 'it'));
    const html = people.map(list => {
      const p = eff(list[0]);
      const name = personName(p);
      const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
      const items = list.map(s => {
        const e = eff(s), { R, prev } = analysisOf(s);
        const T = e.totals || {};
        const n = T.netto != null ? T.netto : r2(R.sumComp - R.sumTrat);
        const pn = prev ? (eff(prev).totals || {}).netto : null;
        const d = pn != null ? r2(n - pn) : null;
        const c = R.count;
        const bd = [c.err ? '<span class="chip err">' + c.err + ' ' + (c.err === 1 ? 'errore' : 'errori') + '</span>' : '', c.warn ? '<span class="chip warn">' + c.warn + ' da controllare</span>' : '', !c.err && !c.warn ? '<span class="chip ok">' + ICON.ok + 'Regolare</span>' : ''].join('');
        return `<div class="slip${s.id === S.sel ? ' sel' : ''}" role="button" tabindex="0" data-open="${s.id}">
          <span class="p"><b>${esc(periodLabel(e.period))}</b><small>${esc(s.fileName)}</small></span>
          <span class="n">${eur(n)}${d != null ? '<small class="' + (d > 0.004 ? 'up' : d < -0.004 ? 'down' : '') + '">' + (Math.abs(d) < 0.005 ? 'uguale' : eur(d, true)) + '</small>' : '<small>netto</small>'}</span>
          <span class="bd">${bd}</span>
          <button class="iconbtn del" type="button" data-del="${s.id}" aria-label="Elimina ${esc(periodLabel(e.period))}" style="background:transparent">${ICON.trash}</button>
        </div>`;
      }).join('');
      return `<div class="card person"><div class="who"><div class="avatar">${esc(ini)}</div><div style="min-width:0"><h1 style="font-size:19px">${esc(name)}</h1><div class="meta">${esc([p.employee && p.employee.cf, p.company].filter(Boolean).join(' · '))} · ${list.length} ${list.length === 1 ? 'busta' : 'buste'}</div></div></div><div class="slips">${items}</div></div>`;
    }).join('');
    root.innerHTML = `<div class="arch"><div class="arch-top"><h1>Archivio</h1><button class="btn ghost small" type="button" id="aCsv">Riepilogo per Excel</button><button class="btn small" type="button" id="aUp">${ICON.up}Carica PDF</button></div>${html}
      <p class="disclaimer">Le buste paga sono salvate solo in questo browser${memOnly ? ' (questa volta no: il browser non lo permette, quindi spariranno chiudendo la pagina)' : ''}. Su un altro dispositivo vanno caricate di nuovo.</p></div>`;
    $('#aUp').addEventListener('click', pickFiles);
    $('#aCsv').addEventListener('click', exportCsv);
    root.querySelectorAll('[data-open]').forEach(el => {
      el.addEventListener('click', e => { if (!e.target.closest('[data-del]')) select(el.dataset.open); });
      el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); select(el.dataset.open); } });
    });
    root.querySelectorAll('[data-del]').forEach(b => armTwice(b, null, async () => {
      const id = b.dataset.del;
      await store.del(id);
      S.slips = S.slips.filter(s => s.id !== id);
      S.slips.forEach(s => { if (s.cmp === id) s.cmp = null; });
      if (S.sel === id) { S.sel = null; pdfView.id = null; }
      toast('Busta eliminata.'); render();
    }));
  }

  /* ---------------- riepilogo per Excel ---------------- */
  function exportCsv() {
    closeMenu();
    if (!S.slips.length) { toast('Non ci sono buste da esportare.'); return; }
    const cols = ['Dipendente', 'Codice fiscale', 'Azienda', 'Anno', 'Mese', 'Tipo', 'Competenze', 'Trattenute', 'Netto', 'Imponibile INPS', 'Contributi INPS', 'Imponibile IRPEF', 'IRPEF lorda', 'Detrazioni', 'IRPEF netta', 'Quota TFR', 'Saldo ferie', 'Saldo permessi', 'Errori', 'Da controllare', 'Lettura verificata', 'File'];
    const n = v => v == null || v === '' ? '' : String(r2(v)).replace('.', ',');
    const q = v => { const s = String(v == null ? '' : v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const rows = S.slips.slice().sort((a, b) => personName(eff(a)).localeCompare(personName(eff(b)), 'it') || sortKey(a) - sortKey(b)).map(s => {
      const e = eff(s), T = e.totals || {}, { R } = analysisOf(s), c = e.counters || {};
      return [personName(e), e.employee && e.employee.cf, e.company, e.period && e.period.year, e.period && e.period.month, kindOf(e),
        n(T.competenze != null ? T.competenze : R.sumComp), n(T.trattenute != null ? T.trattenute : R.sumTrat), n(T.netto), n(T.impInps), n(T.contribInps), n(T.impIrpef), n(T.irpefLorda), n(T.detrazioni), n(T.irpefNetta),
        n(e.tfr && e.tfr.tfrQuota), n(c.ferie && c.ferie.res), n(c.rol && c.rol.res), R.count.err, R.count.warn, R.verified ? 'sì' : 'no', s.fileName].map(q).join(';');
    });
    const csv = '﻿' + cols.join(';') + '\n' + rows.join('\n') + '\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Buste paga - riepilogo.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  /* ---------------- piccoli pezzi ---------------- */
  function toast(msg, kind, ms) {
    const t = document.createElement('div');
    t.className = 'toast' + (kind === 'err' ? ' err' : '');
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), ms || (kind === 'err' ? 6500 : 3800));
  }
  function setBusy(on) {
    S.busy = on;
    const b = $('#uploadBtn');
    b.disabled = on;
    b.innerHTML = on ? '<span class="busy"></span><span class="xl">Lettura…</span><span class="sr">Lettura</span>' : ICON.up + '<span class="xl">Carica busta paga</span><span class="sr">Carica</span>';
  }
  function pickFiles() { closeMenu(); $('#file').click(); }
  function armTwice(btn, label, fn) {
    if (!btn) return;
    let t = null; const orig = btn.innerHTML;
    btn.addEventListener('click', e => {
      e.stopPropagation();
      if (btn.classList.contains('armed')) { clearTimeout(t); btn.classList.remove('armed'); fn(); return; }
      btn.classList.add('armed');
      if (label) btn.textContent = label;
      t = setTimeout(() => { btn.classList.remove('armed'); btn.innerHTML = orig; }, 4000);
    });
  }
  function askPassword(name, wrong) {
    return new Promise(res => {
      const d = $('#pwd'), inp = $('#pwdIn');
      $('#pwdMsg').textContent = wrong ? 'Password sbagliata, riprova.' : name + ' è protetto. Alcuni portali usano il codice fiscale come password. Serve solo per aprirlo qui.';
      inp.value = '';
      d.classList.add('on'); $('#scrim').classList.add('on');
      setTimeout(() => inp.focus(), 30);
      const done = v => { d.classList.remove('on'); if (!$('#menu').classList.contains('on')) $('#scrim').classList.remove('on'); ok.removeEventListener('click', onOk); no.removeEventListener('click', onNo); inp.removeEventListener('keydown', onKey); res(v); };
      const ok = $('#pwdOk'), no = $('#pwdNo');
      const onOk = () => done(inp.value);
      const onNo = () => done(null);
      const onKey = e => { if (e.key === 'Enter') onOk(); if (e.key === 'Escape') onNo(); };
      ok.addEventListener('click', onOk); no.addEventListener('click', onNo); inp.addEventListener('keydown', onKey);
    });
  }

  /* menu */
  function openMenu() { $('#menu').classList.add('on'); $('#scrim').classList.add('on'); $('#menuBtn').setAttribute('aria-expanded', 'true'); syncThemes(); $('#menu').focus(); }
  function closeMenu() { $('#menu').classList.remove('on'); if (!$('#pwd').classList.contains('on')) $('#scrim').classList.remove('on'); $('#menuBtn').setAttribute('aria-expanded', 'false'); }
  function syncThemes() { const t = document.documentElement.getAttribute('data-theme'); $$('.themes button').forEach(b => b.setAttribute('aria-checked', b.dataset.theme === t)); }
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('rh-payslip-theme', t); } catch (e) {}
    const m = $('meta[name="theme-color"]'); if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    syncThemes();
  }

  /* misura della barra in alto */
  function barSize() {
    const b = $('#top').getBoundingClientRect();
    document.documentElement.style.setProperty('--barB', Math.round(b.bottom) + 'px');
  }

  /* suggerimenti al passaggio del mouse */
  function tips() {
    const tip = $('#tip');
    document.addEventListener('pointerover', e => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest('[data-tip]');
      if (!el) { tip.classList.remove('on'); return; }
      tip.innerHTML = el.dataset.tip;
      tip.classList.add('on');
    });
    document.addEventListener('pointermove', e => {
      if (!tip.classList.contains('on')) return;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let x = e.clientX + 14, y = e.clientY + 16;
      if (x + w > innerWidth - 8) x = e.clientX - w - 14;
      if (y + h > innerHeight - 8) y = e.clientY - h - 14;
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    });
    document.addEventListener('pointerout', e => { if (e.target.closest && e.target.closest('[data-tip]') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('[data-tip]'))) tip.classList.remove('on'); });
  }

  /* ---------------- avvio ---------------- */
  async function init() {
    $('#vAnalisi').innerHTML = `<div id="hero"></div><div class="work" id="work" hidden><div class="col" id="acol"></div>
      <aside class="pdfcol" id="pdfcol" aria-label="PDF originale"><div class="pdfhead"><b id="pdfTitle">Originale</b><span class="spacer"></span><span class="small faint">tocca una voce per trovarla qui</span><button class="iconbtn x" type="button" id="pdfClose" aria-label="Chiudi">${ICON.close}</button></div><div class="pdfscroll" id="pdfscroll"></div></aside></div>`;
    $('#acol').addEventListener('click', onColClick);
    $('#tabA').addEventListener('click', () => setView('analisi'));
    $('#tabB').addEventListener('click', () => setView('archivio'));
    $('#uploadBtn').addEventListener('click', pickFiles);
    $('#file').addEventListener('change', e => { const f = e.target.files; if (f && f.length) importFiles(f); e.target.value = ''; });
    $('#menuBtn').addEventListener('click', () => $('#menu').classList.contains('on') ? closeMenu() : openMenu());
    $('#scrim').addEventListener('click', () => { if (!$('#pwd').classList.contains('on')) closeMenu(); });
    $$('.themes button').forEach(b => b.addEventListener('click', () => setTheme(b.dataset.theme)));
    $('#mUpload').addEventListener('click', pickFiles);
    $('#mDemo').addEventListener('click', loadDemo);
    $('#mCsv').addEventListener('click', exportCsv);
    armTwice($('#mClear'), null, async () => {
      await store.clear();
      S.slips = []; S.sel = null; pdfView.id = null;
      closeMenu(); toast('Tutte le buste sono state cancellate da questo browser.'); render();
    });
    $('#pdfClose').addEventListener('click', closePdfPane);
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if ($('#pwd').classList.contains('on')) return;
      if ($('#menu').classList.contains('on')) closeMenu();
      else if (document.body.classList.contains('pdf-open')) closePdfPane();
    });
    // trascina e rilascia
    let depth = 0;
    window.addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { depth++; document.body.classList.add('dragging'); e.preventDefault(); } });
    window.addEventListener('dragover', e => { if (document.body.classList.contains('dragging')) e.preventDefault(); });
    window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) document.body.classList.remove('dragging'); });
    window.addEventListener('drop', e => { e.preventDefault(); depth = 0; document.body.classList.remove('dragging'); if (e.dataTransfer && e.dataTransfer.files.length) importFiles(e.dataTransfer.files); });
    tips();
    barSize();
    window.addEventListener('resize', () => {
      barSize();
      clearTimeout(init.rt);
      init.rt = setTimeout(() => { const s = current(); if (s && S.view === 'analisi' && S.slips.length) showPdf(s); }, 250);
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(barSize);
    syncThemes();

    try { S.slips = await store.all(); }
    catch (e) { memOnly = true; S.slips = []; toast('Questo browser non permette di salvare le buste: restano finché la pagina è aperta.', 'err', 8000); }
    const l = latest(); S.sel = l ? l.id : null;
    render();
    // il PDF.js si prepara in anticipo, così il primo caricamento è più veloce
    setTimeout(() => lib().catch(() => {}), 600);
  }
  init();
})();
