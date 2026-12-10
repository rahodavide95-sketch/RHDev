/* Crea buste paga di PROVA (dati inventati) in due impaginazioni diverse,
   per sviluppare e verificare la lettura dei PDF.
   Uso:  node buste-paga/test/make-fixtures.js
   Richiede Playwright (Chromium) per stampare l'HTML in PDF. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const OUT = path.join(__dirname, '..', 'esempi');
const r2 = n => Math.round(n * 100) / 100;
const it = (n, d = 2) => n == null || n === '' ? '' : Number(n).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d });
const MESI = ['', 'GENNAIO', 'FEBBRAIO', 'MARZO', 'APRILE', 'MAGGIO', 'GIUGNO', 'LUGLIO', 'AGOSTO', 'SETTEMBRE', 'OTTOBRE', 'NOVEMBRE', 'DICEMBRE'];

function irpef(annual) {
  const b = [[28000, .23], [50000, .33], [Infinity, .43]];
  let t = 0, prev = 0;
  for (const [lim, r] of b) { if (annual > prev) t += (Math.min(annual, lim) - prev) * r; prev = lim; }
  return t;
}
function detr(annual) {
  if (annual <= 15000) return 1955;
  if (annual <= 28000) return 1910 + 1190 * (28000 - annual) / 13000;
  if (annual <= 50000) return 1910 * (50000 - annual) / 22000;
  return 0;
}

/* ---------- Impaginazione A: griglie con etichette sopra i valori, codici voce ---------- */
function slipA(m) {
  const fixed = { base: 1850, cont: 530, edr: 10.33, scatti: m.scatti || 0, sm: 120 };
  const fixedTot = r2(fixed.base + fixed.cont + fixed.edr + fixed.sm);
  const voci = [];
  voci.push({ code: '000001', d: 'Retribuzione ordinaria', q: 26, u: 'GG', b: fixedTot / 26, c: fixedTot });
  if (m.scatti) voci.push({ code: '000005', d: 'Scatti di anzianità', q: 26, u: 'GG', b: m.scatti / 26, c: m.scatti });
  if (m.straord) voci.push({ code: '000210', d: 'Straordinario feriale 25%', q: m.straord, u: 'H', b: fixedTot / 173, c: r2(m.straord * fixedTot / 173 * 1.25) });
  if (m.ferieH) voci.push({ code: '000310', d: 'Ferie godute', q: m.ferieH, u: 'H' });
  voci.push({ code: '000610', d: 'Rimborso spese chilometriche', c: m.km });
  const impInps = r2(voci.filter(v => v.code !== '000610').reduce((s, v) => s + (v.c || 0), 0));
  const ivs = r2(impInps * m.ivs / 100);
  voci.push({ code: '009010', d: 'Contributo IVS', q: m.ivs, u: '%', b: impInps, t: ivs });
  const cometa = r2(fixedTot * 0.012);
  voci.push({ code: '009120', d: 'Contributo Cometa c/dipendente', q: 1.2, u: '%', b: fixedTot, t: cometa });
  voci.push({ code: '009500', d: 'Trattenuta sindacale', t: 18.5 });
  if (m.dupSind) voci.push({ code: '009500', d: 'Trattenuta sindacale', t: 18.5 });
  const impIrpef = r2(impInps - ivs - cometa);
  const lorda = r2(irpef(impIrpef * 12) / 12);
  const det = r2((detr(impIrpef * 12) + 1000) / 12);
  const netta = r2(lorda - det);
  voci.push({ code: '009800', d: 'Ritenute IRPEF', t: netta });
  voci.push({ code: '009850', d: 'Addizionale regionale 2025 rata ' + m.rata + '/11', t: 32.15 });
  voci.push({ code: '009860', d: 'Addizionale comunale saldo 2025 rata ' + m.rata + '/11', t: m.addCom });
  voci.push({ code: '009870', d: 'Addizionale comunale acconto 2026 rata ' + (m.rata - 2) + '/9', t: 9.8 });
  const comp = r2(voci.reduce((s, v) => s + (v.c || 0), 0));
  const trat = r2(voci.reduce((s, v) => s + (v.t || 0), 0));
  const base = r2(comp - trat - m.arrPrec);
  const netto = Math.ceil(base);
  const arrAtt = r2(netto - base);
  const retribTfr = r2(fixedTot + (m.scatti || 0));
  const quotaTfr = r2(retribTfr / 13.5);
  const fer = m.ferie, per = m.perm;
  const prog = m.prog;
  return { m, fixed, fixedTot: r2(fixedTot + (m.scatti || 0)), voci, impInps, ivs, impIrpef, lorda, det, netta, comp, trat, netto, arrAtt, retribTfr, quotaTfr, fer, per, prog };
}

function htmlA(s) {
  const m = s.m;
  const cell = (l, v, w) => `<td style="width:${w || 'auto'}"><div class="l">${l}</div><div class="v">${v}</div></td>`;
  const rows = s.voci.map(v => `<tr><td class="c">${v.code}</td><td>${v.d}</td><td class="n">${v.q != null ? it(v.q) + ' ' + (v.u || '') : ''}</td><td class="n">${v.b != null ? it(v.b, v.u === '%' ? 2 : 5) : ''}</td><td class="n">${v.c != null ? it(v.c) : ''}</td><td class="n">${v.t != null ? it(v.t) : ''}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page{size:A4;margin:12mm}
  body{font:8.5pt Arial,Helvetica,sans-serif;color:#000;margin:0}
  table{border-collapse:collapse;width:100%;margin-bottom:6px}
  td,th{border:0.6pt solid #444;padding:2px 4px;vertical-align:top}
  .l{font-size:6.5pt;color:#333;text-transform:uppercase}
  .v{font-size:9pt;min-height:11pt}
  th{font-size:7pt;background:#e8e8e8;text-transform:uppercase;font-weight:bold}
  .n{text-align:right;white-space:nowrap}
  .c{width:44px}
  .body td{border-top:0;border-bottom:0;height:13pt}
  .grid td{text-align:center}
  h1{font-size:11pt;margin:0 0 4px}
  </style></head><body>
  <table><tr><td style="width:60%"><div class="l">Azienda</div><div class="v"><b>OFFICINE ESEMPIO S.R.L.</b></div><div class="v">Via delle Prove 10 - 20100 Milano (MI)</div><div class="v">C.F./P.IVA 01234567890 &nbsp; Pos. INPS 4900000000</div></td>
  <td><div class="l">Periodo di retribuzione</div><div class="v"><b>${MESI[m.month]} ${m.year}</b></div><div class="l">CCNL</div><div class="v">Metalmeccanico Industria</div></td></tr></table>
  <table class="grid"><tr>${cell('Matricola', '000123')}${cell('Cognome e nome', 'DEMO ALEX')}${cell('Codice fiscale', 'DMEXLA90A01H501X')}${cell('Livello', m.livello || '4')}${cell('Qualifica', 'Impiegato')}${cell('Data assunzione', '01/03/2019')}</tr></table>
  <table class="grid"><tr>${cell('Paga base', it(s.fixed.base))}${cell('Contingenza', it(s.fixed.cont))}${cell('E.D.R.', it(s.fixed.edr))}${cell('Scatti anz.', it(s.fixed.scatti))}${cell('Superminimo', it(s.fixed.sm))}${cell('Totale retribuzione', it(s.fixedTot))}</tr></table>
  <table class="body"><tr><th>Cod.</th><th>Descrizione voce</th><th>Ore/GG</th><th>Importo unitario</th><th>Competenze</th><th>Trattenute</th></tr>
  ${rows}
  <tr><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  <tr style="border-top:0.6pt solid #444"><td colspan="4" style="border-top:0.6pt solid #444"><b>TOTALE COMPETENZE / TOTALE TRATTENUTE</b></td><td class="n" style="border-top:0.6pt solid #444"><b>${it(s.comp)}</b></td><td class="n" style="border-top:0.6pt solid #444"><b>${it(s.trat)}</b></td></tr></table>
  <table class="grid"><tr>${cell('Imponibile INPS', it(s.impInps))}${cell('Tot. contributi', it(s.ivs))}${cell('Imponibile IRPEF', it(s.impIrpef))}${cell('IRPEF lorda', it(s.lorda))}${cell('Tot. detrazioni', it(s.det))}${cell('IRPEF netta', it(s.netta))}</tr></table>
  <table class="grid" style="width:60%;float:left;margin-right:2%"><tr><th></th><th>Res. A.P.</th><th>Maturato</th><th>Goduto</th><th>Saldo</th></tr>
  <tr><td style="text-align:left">FERIE</td><td>${it(s.fer[0])}</td><td>${it(s.fer[1])}</td><td>${it(s.fer[2])}</td><td>${it(s.fer[3])}</td></tr>
  <tr><td style="text-align:left">PERMESSI</td><td>${it(s.per[0])}</td><td>${it(s.per[1])}</td><td>${it(s.per[2])}</td><td>${it(s.per[3])}</td></tr></table>
  <table class="grid" style="width:38%"><tr>${cell('Retrib. utile TFR', it(s.retribTfr))}${cell('Quota TFR', it(s.quotaTfr))}</tr><tr>${cell('Fondo TFR', it(m.fondoTfr))}<td></td></tr></table>
  <div style="clear:both"></div>
  <table class="grid"><tr><td style="text-align:left;width:14%"><b>PROGRESSIVI</b></td>${cell('Imponibile INPS', it(s.prog[0]))}${cell('Imponibile IRPEF', it(s.prog[1]))}${cell('IRPEF pagata', it(s.prog[2]))}</tr></table>
  <table class="grid"><tr>${cell('Arrotondamento prec.', it(m.arrPrec))}${cell('Arrotondamento attuale', it(s.arrAtt))}${cell('IBAN', m.iban)}<td style="width:28%"><div class="l">Netto del mese</div><div class="v" style="font-size:12pt"><b>${it(s.netto)} €</b></div></td></tr></table>
  </body></html>`;
}

/* ---------- Impaginazione B: etichette in linea, senza codici, contatori in colonna ---------- */
function slipB(m) {
  const voci = [];
  voci.push({ d: 'Retribuzione ordinaria', q: 26, b: 62.5, c: 1625 });
  if (m.festivo) voci.push({ d: 'Maggiorazione lavoro festivo 20%', q: m.festivo, b: 9.62, c: r2(m.festivo * 9.62 * 0.2) });
  if (m.malattia) {
    voci.push({ d: 'Indennità malattia INPS', q: m.malattia, b: 31.25, c: r2(m.malattia * 31.25) });
    voci.push({ d: 'Integrazione malattia c/azienda', q: m.malattia, b: 31.25, c: r2(m.malattia * 31.25) });
    voci.push({ d: 'Assenza per malattia', q: m.malattia, b: 62.5, t: r2(m.malattia * 62.5) });
  }
  const lordo = r2(voci.reduce((s, v) => s + (v.c || 0) - (v.t || 0), 0));
  const ivs = r2(lordo * 0.0919);
  voci.push({ d: 'Contributi IVS 9,19%', b: lordo, t: ivs });
  voci.push({ d: 'Contributo Fondo Est', t: 2 });
  const imp = r2(lordo - ivs - 2);
  const lorda = r2(irpef(imp * 12) / 12), det = r2(detr(imp * 12) / 12);
  const netta = Math.max(0, r2(lorda - det));
  voci.push({ d: 'Ritenuta IRPEF', t: netta });
  if (m.integrativo) voci.push({ d: 'Trattamento integrativo L. 21/2020', c: 100 });
  if (m.cuneo) voci.push({ d: 'Somma esente cuneo fiscale L. 207/2024', c: m.cuneo });
  const comp = r2(voci.reduce((s, v) => s + (v.c || 0), 0));
  const trat = r2(voci.reduce((s, v) => s + (v.t || 0), 0));
  const netto = r2(comp - trat + (m.nettoErr || 0));
  return { m, voci, lordo, ivs, imp, lorda, det, netta, comp, trat, netto };
}

function htmlB(s) {
  const m = s.m;
  const rows = s.voci.map(v => `<tr><td>${v.d}</td><td class="n">${v.q != null ? it(v.q) : ''}</td><td class="n">${v.b != null ? it(v.b) : ''}</td><td class="n">${v.c != null ? it(v.c) : ''}</td><td class="n">${v.t != null ? it(v.t) : ''}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page{size:A4;margin:14mm}
  body{font:9pt Helvetica,Arial,sans-serif;color:#111;margin:0}
  .hd{display:flex;justify-content:space-between;margin-bottom:10px}
  p{margin:2px 0}
  table{border-collapse:collapse;width:100%;margin:8px 0}
  th{text-align:left;border-bottom:1pt solid #000;font-size:8pt;padding:3px}
  td{padding:3px;border-bottom:0.4pt solid #ccc}
  .n{text-align:right}
  th.n{text-align:right}
  .tot p{display:inline-block;margin-right:28px}
  </style></head><body>
  <div class="hd"><div><p><b>CAFFÈ CAMPIONE S.N.C.</b></p><p>Piazza Esempio 3, 40100 Bologna (BO)</p><p>P.IVA 09876543210</p></div>
  <div><p>Cedolino paga</p><p>Mese di retribuzione: ${String(m.month).padStart(2, '0')}/${m.year}</p><p>CCNL: Turismo - Pubblici esercizi</p></div></div>
  <p>Dipendente: PROVA GIULIA</p><p>Codice fiscale: PRVGLI92M41A944K</p><p>Livello: 5 &nbsp;&nbsp; Part-time: 75%</p><p>Data assunzione: 15/06/2021</p>
  <table><tr><th>Descrizione</th><th class="n">Quantità</th><th class="n">Base</th><th class="n">Competenze</th><th class="n">Ritenute</th></tr>${rows}</table>
  <div class="tot"><p>Totale competenze &nbsp; ${it(s.comp)}</p><p>Totale ritenute &nbsp; ${it(s.trat)}</p><p><b>Netto a pagare &nbsp; € ${it(s.netto)}</b></p></div>
  <p>Imponibile previdenziale: ${it(s.lordo)} &nbsp;&nbsp; Imponibile fiscale: ${it(s.imp)} &nbsp;&nbsp; IRPEF lorda: ${it(s.lorda)} &nbsp;&nbsp; Detrazioni: ${it(s.det)}</p>
  <table style="width:70%"><tr><th></th><th class="n">Ferie (gg)</th><th class="n">Permessi ROL (ore)</th></tr>
  <tr><td>Residuo anno prec.</td><td class="n">${it(m.ferie[0])}</td><td class="n">${it(m.rol[0])}</td></tr>
  <tr><td>Maturato</td><td class="n">${it(m.ferie[1])}</td><td class="n">${it(m.rol[1])}</td></tr>
  <tr><td>Goduto</td><td class="n">${it(m.ferie[2])}</td><td class="n">${it(m.rol[2])}</td></tr>
  <tr><td>Residuo</td><td class="n">${it(m.ferie[3])}</td><td class="n">${it(m.rol[3])}</td></tr></table>
  <p>Accredito su IBAN IT60X0542811101000000123456</p>
  </body></html>`;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const iban = bban => { // calcola le cifre di controllo, così l'IBAN di prova è valido
    const r = bban + 'IT00';
    let mod = 0;
    for (const ch of r) for (const d of (/[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch)) mod = (mod * 10 + +d) % 97;
    return 'IT' + String(98 - mod).padStart(2, '0') + bban;
  };
  const IBAN1 = 'IT60X0542811101000000123456', IBAN2 = iban('L0306909606100000012345');
  const A = [
    { month: 9, year: 2026, ivs: 9.19, km: 42, rata: 9, addCom: 14.22, arrPrec: 0.55, ferie: [40, 131.04, 96, 75.04], perm: [12, 81, 20, 73], fondoTfr: 14210.55, iban: IBAN1, ferieH: 0 },
    { month: 10, year: 2026, ivs: 9.19, km: 0, rata: 10, addCom: 14.22, straord: 6, ferieH: 16, ferie: [40, 145.6, 112, 73.6], perm: [12, 90, 20, 82], fondoTfr: 14396.50, iban: IBAN1 },
    { month: 11, year: 2026, ivs: 9.49, km: 38.4, rata: 11, addCom: 21.4, scatti: 25.82, dupSind: true, ferie: [40, 160.16, 112, 96.16], perm: [12, 99, 28, 83], fondoTfr: 14584.30, iban: IBAN2 },
  ];
  // progressivi: i primi 8 mesi uguali a settembre, poi si sommano
  let prog = null, prevArr = null;
  for (const m of A) {
    if (prevArr != null) m.arrPrec = prevArr;
    if (m.month === 11) m.arrPrec = 0.12; // errore voluto: non è l'arrotondamento di ottobre
    const s0 = slipA({ ...m, prog: [0, 0, 0] });
    if (!prog) prog = [r2(s0.impInps * 9), r2(s0.impIrpef * 9), r2(s0.netta * 9)];
    else prog = [r2(prog[0] + s0.impInps), r2(prog[1] + s0.impIrpef), r2(prog[2] + s0.netta)];
    const s = slipA({ ...m, prog });
    prevArr = s.arrAtt;
    await page.setContent(htmlA(s));
    const f = path.join(OUT, `A-2026-${String(m.month).padStart(2, '0')}.pdf`);
    await page.pdf({ path: f, format: 'A4', printBackground: true });
    console.log(f, 'comp', s.comp, 'trat', s.trat, 'netto', s.netto, 'arr', m.arrPrec, s.arrAtt);
  }
  const B = [
    { month: 10, year: 2026, festivo: 8, ferie: [6, 18.33, 9, 15.33], rol: [10, 50, 8, 52], integrativo: true },
    { month: 11, year: 2026, malattia: 3, ferie: [6, 20.16, 9, 17.16], rol: [10, 55, 12, 53], nettoErr: -10, integrativo: false },
  ];
  for (const m of B) {
    const s = slipB(m);
    await page.setContent(htmlB(s));
    const f = path.join(OUT, `B-2026-${String(m.month).padStart(2, '0')}.pdf`);
    await page.pdf({ path: f, format: 'A4', printBackground: true });
    console.log(f, 'comp', s.comp, 'trat', s.trat, 'netto', s.netto);
  }
  // una "scansione": solo immagine, senza testo
  await page.setContent(htmlB(slipB(B[0])));
  const png = await page.screenshot({ fullPage: true });
  await page.setContent(`<img src="data:image/png;base64,${png.toString('base64')}" style="width:100%">`);
  await page.pdf({ path: path.join(OUT, 'scansione.pdf'), format: 'A4' });
  await browser.close();
})();
