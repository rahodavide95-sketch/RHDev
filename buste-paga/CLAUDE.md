# Buste paga — "[RH] Payslip"

Analizzatore di buste paga italiane: si carica il PDF, lo strumento legge ogni voce, la spiega, controlla i conti e confronta con il mese prima.
Il nome che si vede è "[RH] Payslip" (stile simile ma non uguale a "[RH] Documents", richiesta di D: "molto simile e non uguale, attenzione, non uguale"). La cartella e l'indirizzo sono `buste-paga`.
L'utente si chiama D, scrive in italiano, non è uno sviluppatore: spiega le cose in modo semplice e fai tu le modifiche al codice.
D usa lo strumento nel suo ambito lavorativo e vuole che sia **affidabile**: ogni affermazione mostra i numeri da cui viene, e quando la lettura non è sicura lo strumento lo dice invece di indovinare.

## Privacy

Il repo è pubblico e tutta la cartella è pubblicata su GitHub Pages dal workflow `deploy-pages.yml` (solo da `main`).
Le buste paga contengono dati personali: **tutto resta nel browser**. PDF e dati letti in IndexedDB (`rh-payslip`, store `slips` e `pdfs`), tema in `localStorage` (`rh-payslip-theme`). Nessuna chiamata a server, niente analytics. D: "tutte le buste paga che carico non deve vederle nessuno, nemmeno tu".
Per garantirlo la pagina ha una Content-Security-Policy (`<meta http-equiv>` in `index.html`) che permette collegamenti solo allo stesso sito (`connect-src 'self'`, niente `form-action`): anche per sbaglio il browser non può mandare dati altrove. I caratteri (Inter variabile e IBM Plex Mono, licenza OFL in `fonts/`) sono inclusi nella cartella, non presi da Google Fonts. Non aggiungere CDN, font, script o immagini da altri siti: la policy li bloccherebbe, ed è giusto così. Se IndexedDB non è disponibile (navigazione privata) i dati restano solo in memoria e un messaggio lo dice.
Non mettere mai dati personali veri nel codice o in `esempi/`: le buste d'esempio sono inventate (DEMO ALEX, PROVA GIULIA, codici fiscali e IBAN finti).

## File

- `index.html`: pagina completa con il CSS; carica in ordine `js/voci.js`, `js/parse.js`, `js/extract.js`, `js/analyze.js`, `js/app.js`. Nessun passaggio di build.
- `js/extract.js` (`BPExtract.extractPages(pdf)`): da pdf.js a pezzi di testo con posizione (`{w, h, items:[{s, x, y, w, h}]}`, y dall'alto; solo testo orizzontale).
- `js/parse.js` (`BPParse.parsePayslip(pages)`): dalla posizione del testo ai dati della busta. Righe per y, celle, colonne dalla riga di intestazione (COMPETENZE + TRATTENUTE/RITENUTE), assegnazione dei numeri alle colonne rispettando l'ordine, etichette → valore (dopo ":", a destra o sotto), griglie ferie/permessi nei due versi, periodo, codice fiscale, IBAN (controllo mod-97), formato numeri italiano o inglese. Restituisce `period, employee, company, fixed, totals, tfr, prog, voci[], counters, iban, ibanValid, pos, text, scanned`.
- `js/voci.js` (`BPVoci.lookup(desc)`): glossario di circa 70 voci con spiegazione in italiano semplice; vince la prima regola che corrisponde, quindi l'ordine conta (le più specifiche prima, `retr` per ultima). Categorie in `CATS`.
- `js/analyze.js` (`BPAnalyze.analyze(cur, prev)`): tutti i controlli e il confronto. Restituisce `findings` (`sev`: err / warn / info / ok, con `ref` per evidenziare nel PDF), `rows` (voce per voce: new / gone / changed / same), `counters`, `parts` (da cosa viene la variazione del netto), `verified`, `summary`.
- `js/app.js`: interfaccia (Analisi, Archivio, menu, PDF affiancato con evidenziazione, correzioni a mano, CSV).
- `fonts/`: Inter (variabile, pesi 100–900) e IBM Plex Mono 400/500, solo alfabeto latino, con le licenze.
- `vendor/pdfjs/`: pdf.js 4.10.38 (build "legacy", licenza Apache 2.0 in `LICENSE`), caricato con `import()` solo quando serve. `package.json` con `"type":"module"` serve per usarlo anche in Node nei test.
- `esempi/`: buste inventate usate da "Prova con buste d'esempio" e dai test. Si rigenerano con `node buste-paga/test/make-fixtures.js` (serve Playwright).
- `test/analisi.test.js`: test con `node --test buste-paga/test/*.test.js`. Da far passare dopo ogni modifica a lettura o controlli.

## Controlli (in `analyze.js`)

- **Lettura verificata**: somma delle voci = totali stampati di competenze e trattenute, e netto = competenze − trattenute ± arrotondamenti. Se non torna, è un errore in evidenza (o una voce non letta: il testo lo dice).
- Calcolo di ogni voce: quantità × importo unitario, percentuali, maggiorazioni (25%, 30%…). Voci ripetute con lo stesso importo.
- INPS: percentuale normale tra 5,5% e 10,7% (9,19% di solito, 9,49% con CIGS, 5,84% apprendisti) e cambio rispetto al mese prima.
- IRPEF: stima dell'IRPEF lorda dal mese con gli scaglioni dell'anno (2026: 23% fino a 28.000, 33% fino a 50.000, 43% oltre; fino al 2025 il secondo era 35%; `brackets()`), IRPEF netta = lorda − detrazioni. Se cambiano le aliquote per legge, aggiornare `brackets()`.
- Confronto con il mese prima: persona diversa, mesi saltati, dati del contratto, IBAN cambiato (avviso anti-truffa), elementi fissi della retribuzione, voci nuove o sparite, rate delle addizionali, arrotondamento ripreso, progressivi dell'anno, fondo TFR, quota TFR = retribuzione utile ÷ 13,5, ferie e permessi (conti interni e continuità), tredicesima mancante a dicembre.
- Il mese di confronto è il precedente della stessa persona (codice fiscale, altrimenti nome) e dello stesso tipo (mensile / tredicesima / quattordicesima); si può scegliere a mano.

## Interfaccia

- Tre temi su `data-theme`: `light` (Chiaro, blu), `navy` (Notte, blu scuro), `ink` (Inchiostro, bianco e nero). Al primo avvio segue il tema del sistema.
- Barra in alto fissa (`.top`, altezza in `--barB`), schede Analisi / Archivio, pulsante "Carica busta paga", menu con temi, esempi, CSV, "Cancella tutto" (due tocchi).
- Analisi: intestazione con mese, frecce mese prima/dopo, "Confronta con", "Originale"; riquadri Netto / Competenze / Trattenute / Controlli; "Cosa controllare"; grafico "Perché il netto è cambiato" (barre divergenti, blu = in più, rosso = in meno); "Dal lordo al netto"; elenco voci con filtri (Tutte / Cambiate / Nuove / Sparite) e dettaglio; ferie e permessi; tasse e contributi; dati della busta con correzioni.
- Toccando un controllo o "Mostra nel PDF" la voce si evidenzia sull'originale (`highlight(ref)`). Da 1100 px il PDF sta a destra; sul telefono si apre a tutto schermo.
- Correzioni a mano (in `slip.edits`, la lettura originale resta): mese, anno, tipo, nome, "È una trattenuta / competenza", "Non è una voce". `eff(slip)` applica le correzioni.
- PDF con password: chiede la password e la tiene con la busta. PDF scansionati: messaggio che chiede il PDF originale (nessun OCR).
- Riepilogo per Excel: CSV con punto e virgola, virgola decimale, UTF-8 con BOM.

## Da sapere

- Ogni programma paghe ha un'impaginazione diversa. Se D carica una busta letta male, guardare "Testo letto dal PDF" (in Dati della busta) e adattare `parse.js` (etichette in `LABELS`, intestazioni di colonna, `stopRow`), poi aggiungere un caso ai test con dati inventati.
- `layout()` riconosce il formato dei numeri (italiano o inglese), raggruppa il testo in righe per y (con tolleranza sull'altezza del carattere) e unisce i pezzi vicini in celle: i numeri restano celle a sé, con l'unità (GG, H, %) attaccata.
- Possibili sviluppi: funzionamento senza internet (service worker come in documenti-raho), lettura delle scansioni (OCR), spiegazione con l'AI su richiesta.
