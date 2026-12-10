# [RH] Payslip — analizzatore di buste paga

Carichi il PDF della busta paga e lo strumento:

- spiega ogni voce in parole semplici (cos'è, come è calcolata, cosa controllare);
- verifica che le voci lette tornino con i totali stampati ("Lettura verificata");
- controlla i conti: netto, contributi INPS, IRPEF, addizionali, TFR, ferie e permessi, progressivi, arrotondamenti;
- confronta con il mese prima: cosa è cambiato, cosa è nuovo, cosa è sparito, e perché il netto è salito o sceso.

- Online (quando arriva su `main`): https://rahodavide95-sketch.github.io/RHDev/buste-paga/
- Su iPhone e iPad: apri il link in Safari, poi Condividi › Aggiungi alla schermata Home.
- I PDF e i dati restano solo nel browser che usi (IndexedDB): non vengono mandati a nessun server, nemmeno a GitHub.
- "Prova con buste d'esempio" (nel menu o nella pagina iniziale) carica buste inventate con alcuni errori messi apposta.

Limiti: legge i PDF con il testo (quelli scaricati dal programma paghe), non le scansioni o le foto. Ogni programma paghe ha la sua impaginazione: se una busta non viene letta bene lo strumento lo dice (niente "Lettura verificata"). Non sostituisce il consulente del lavoro: segnala cosa chiedere.

Test: `node --test buste-paga/test/*.test.js`. Dettagli tecnici in `CLAUDE.md`.
