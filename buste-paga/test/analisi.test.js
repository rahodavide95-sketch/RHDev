/*
 * Test automatici: leggono le buste d'esempio in esempi/ e controllano
 * che lettura e controlli diano i risultati attesi.
 * Avvio:  node --test buste-paga/test/*.test.js
 * Le buste d'esempio sono inventate (nomi, codici e IBAN finti).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { readPdf } = require('./pdf-node.js');
const { parsePayslip, parseNum } = require('../js/parse.js');
const { analyze, irpefYear, maskIban, periodLabel } = require('../js/analyze.js');
const { lookup } = require('../js/voci.js');

const EX = path.join(__dirname, '..', 'esempi');
const cache = {};
async function slip(name) {
  if (!cache[name]) cache[name] = parsePayslip(await readPdf(path.join(EX, name + '.pdf')), { fileName: name + '.pdf' });
  return cache[name];
}
const titles = r => r.findings.map(f => f.sev + ': ' + f.title);
const has = (r, sev, re) => r.findings.some(f => f.sev === sev && re.test(f.title));

/* ---------- funzioni di base ---------- */

test('numeri in formato italiano e inglese', () => {
  assert.equal(parseNum('1.234,56').v, 1234.56);
  assert.equal(parseNum('96,55115').v, 96.55115);
  assert.equal(parseNum('-3,20').v, -3.2);
  assert.equal(parseNum('3,20-').v, -3.2);
  assert.equal(parseNum('9,19%').unit, '%');
  assert.equal(parseNum('1,234.56', 'en').v, 1234.56);
  assert.equal(parseNum('abc'), null);
});

test('glossario: le voci comuni vengono riconosciute', () => {
  const cases = {
    'Contributo IVS': 'inps',
    'Ritenute IRPEF': 'irpef',
    'Addizionale regionale 2025 rata 11/11': 'add-reg',
    'Addizionale comunale acconto 2026 rata 9/9': 'add-com',
    'Trattamento integrativo L. 21/2020': 'integrativo',
    'Retribuzione ordinaria': 'retr',
  };
  for (const [desc, id] of Object.entries(cases)) assert.equal(lookup(desc) && lookup(desc).id, id, desc);
});

test('IRPEF 2026: scaglioni 23% / 33% / 43%', () => {
  assert.equal(Math.round(irpefYear(28000, 2026)), 6440);
  assert.equal(Math.round(irpefYear(50000, 2026)), 6440 + 7260);
  assert.equal(Math.round(irpefYear(60000, 2026)), 6440 + 7260 + 4300);
  // fino al 2025 lo scaglione di mezzo era al 35%
  assert.equal(Math.round(irpefYear(50000, 2025)), 6440 + 7700);
});

test('IBAN mascherato e nome del mese', () => {
  assert.equal(maskIban('IT60X0542811101000000123456'), 'IT60 … 3456');
  assert.equal(periodLabel({ month: 11, year: 2026 }), 'Novembre 2026');
});

/* ---------- lettura dei PDF ---------- */

test('impaginazione A (codici voce, griglie): lettura completa', async () => {
  const s = await slip('A-2026-11');
  assert.deepEqual([s.period.month, s.period.year], [11, 2026]);
  assert.equal(s.employee.name, 'DEMO ALEX');
  assert.equal(s.employee.cf, 'DMEXLA90A01H501X');
  assert.match(s.company, /OFFICINE ESEMPIO/);
  assert.equal(s.totals.competenze, 2574.55);
  assert.equal(s.totals.trattenute, 643.46);
  assert.equal(s.totals.netto, 1931);
  assert.equal(s.totals.impInps, 2536.15);
  assert.equal(s.totals.irpefLorda, 521.03);
  assert.equal(s.tfr.tfrQuota, 187.86);
  assert.equal(s.voci.length, 11);
  const ivs = s.voci.find(v => /IVS/.test(v.desc));
  assert.deepEqual([ivs.rate ?? ivs.qty, ivs.base, ivs.trat], [9.49, 2536.15, 240.68]);
  assert.equal(s.counters.ferie.res, 96.16);
  assert.equal(s.iban, 'IT13L0306909606100000012345');
  assert.equal(s.ibanValid, true);
});

test('impaginazione B (etichette in linea, tabella ferie girata)', async () => {
  const s = await slip('B-2026-10');
  assert.deepEqual([s.period.month, s.period.year], [10, 2026]);
  assert.equal(s.employee.name, 'PROVA GIULIA');
  assert.ok(s.voci.length >= 6, 'voci lette: ' + s.voci.length);
  assert.ok(s.totals.netto > 0);
  assert.ok(s.counters.ferie, 'contatore ferie');
  assert.ok(s.counters.rol || s.counters.exfest || s.counters.permessi, 'contatore permessi');
});

test('PDF scansionato: riconosciuto come immagine', async () => {
  const s = parsePayslip(await readPdf(path.join(EX, 'scansione.pdf')), { fileName: 'scansione.pdf' });
  assert.equal(s.scanned, true);
});

/* ---------- controlli e confronto ---------- */

test('A ottobre vs settembre: nessun errore, conti verificati', async () => {
  const r = analyze(await slip('A-2026-10'), await slip('A-2026-09'));
  assert.equal(r.verified, true);
  assert.equal(r.findings.filter(f => f.sev === 'err' || f.sev === 'warn').length, 0, titles(r).join('\n'));
  assert.ok(has(r, 'ok', /Arrotondamento ripreso giusto/));
  assert.ok(has(r, 'ok', /Quota TFR corretta/));
  assert.equal(r.netDelta, 23);
});

test('A novembre vs ottobre: trova tutti gli errori messi apposta', async () => {
  const r = analyze(await slip('A-2026-11'), await slip('A-2026-10'));
  assert.equal(r.verified, true);
  const expect = [
    /Voce ripetuta: Trattenuta sindacale/,
    /percentuale dei contributi INPS/,
    /cambiato l'IBAN/,
    /Rata cambiata: Addizionale comunale/,
    /Arrotondamento del mese prima diverso/,
    /Ferie: il saldo non torna/,
  ];
  for (const re of expect) assert.ok(has(r, 'warn', re), 'manca: ' + re + '\n' + titles(r).join('\n'));
  assert.ok(has(r, 'info', /retribuzione fissa/));
  assert.ok(has(r, 'ok', /IRPEF lorda coerente/));
  assert.equal(r.netDelta, -42);
  // la variazione del netto è spiegata voce per voce
  const spiegata = r.parts.reduce((s, p) => s + p.delta, 0);
  assert.ok(Math.abs(spiegata - r.netDelta) < 0.011, 'parti ' + spiegata);
});

test('B novembre vs ottobre: netto sbagliato di 10 €, voci nuove e sparite', async () => {
  const r = analyze(await slip('B-2026-11'), await slip('B-2026-10'));
  assert.equal(r.verified, false);
  const err = r.findings.find(f => f.sev === 'err' && /netto non torna/.test(f.title));
  assert.ok(err, titles(r).join('\n'));
  assert.match(err.text, /10,00 € in meno/);
  assert.ok(has(r, 'info', /voci nuove/));
  assert.ok(has(r, 'info', /non ci sono più/));
  assert.ok(r.rows.some(x => x.status === 'gone' && /integrativo/i.test(x.p.desc)));
});

test('persone diverse: avviso', async () => {
  const r = analyze(await slip('B-2026-11'), await slip('A-2026-10'));
  assert.ok(r.findings.some(f => f.sev !== 'ok' && /person|dipendent/i.test(f.title + f.text)), titles(r).join('\n'));
});
