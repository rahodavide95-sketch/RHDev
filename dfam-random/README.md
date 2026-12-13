# DFAM Random

Device Max for Live che fa suonare il **Moog DFAM** in modo casuale, a tempo con Ableton Live.
Manda gli impulsi di clock e una CV casuale direttamente dalle uscite DC-coupled dell'**Apollo Twin X**:
non serve un convertitore MIDI→CV.

> Il device non è ancora stato provato in Live. Se all'apertura compare un errore, copia il messaggio
> della Max Console (menu Window → Max Console nell'editor di Max) e mandamelo.

## Cosa ti serve

- Ableton Live 11 o 12 **Suite** (oppure Standard con Max for Live)
- Apollo Twin X: uscite **Line Out 3** e **Line Out 4**
- DFAM, con **ADV/CLOCK** collegato a Line Out 4

## Installazione

1. Scarica [`DFAM Random.amxd`](DFAM%20Random.amxd) e mettilo in una cartella della User Library di Live.
2. Crea una **traccia audio** e trascinaci il device.
3. Imposta la traccia:
   - **Audio From**: No Input
   - **Audio To**: Ext. Out, poi **3/4**
   - volume a **0 dB**, pan al centro
4. Spegni l'altra sorgente di clock che usavi su Out 4, altrimenti il DFAM riceve impulsi doppi.
5. Lascia il DFAM in **RUN**. Secondo una risposta sul forum Moog, con ADV/CLOCK collegato il clock interno si stacca
   e ogni impulso fa avanzare di uno step: verificalo sul tuo.
6. Premi Play in Live.

La traccia **non deve andare al Master**: gli impulsi sono click forti e non devono arrivare alle casse.

### Collegamenti

| Uscita Apollo | Canale del device | Jack del DFAM |
|---|---|---|
| Line Out 4 | R: impulsi | **ADV/CLOCK** (avanza di uno step e lo suona) |
| Line Out 3 | L: CV casuale (facoltativa) | **VCO 1 CV**, **VCO 2 CV**, **VELOCITY** o **VCF MOD** |

Con **Trigger su** puoi scambiare i due canali. Se preferisci che il DFAM non avanzi nella sua sequenza,
collega gli impulsi a **TRIGGER** invece che ad ADV/CLOCK: suona lo step corrente senza passare al successivo.

## Controlli

**Ritmo**

| Controllo | Cosa fa |
|---|---|
| Rate | durata di uno step: 1/8, 1/16, 1/32, 1/8T, 1/16T |
| Passi | lunghezza del pattern, da 1 a 64 step. Con valori come 5 o 7 il pattern gira sopra la battuta (poliritmo) |
| Seed | il numero da cui nasce il pattern. Stesso seed, stesso pattern: viene salvato nel set |
| Nuovo | sceglie un seed a caso |
| Densità | quanti step suonano. Alzandola si aggiungono colpi senza togliere quelli che c'erano |
| Mutazione | probabilità che uno step cambi ogni volta che passa. 0 = loop fisso, 100 = sempre diverso |
| Swing | 50% dritto, fino a 75%: ritarda gli step pari (il 2°, il 4°…) |
| Ratchet | quanti step fanno colpi ripetuti dentro lo step. Su ADV/CLOCK diventano rullate veloci attraverso gli step del DFAM |
| Ratchet max | colpi per ratchet: x2, fino a x3, fino a x4 |
| Primo step | "sempre" fa suonare sempre il primo step del pattern, come àncora |

**CV**: cambia a ogni step che suona e resta ferma fino al colpo successivo.

| Controllo | Cosa fa |
|---|---|
| Profondità | quanto si allarga la CV casuale |
| Offset | sposta tutta la CV in alto o in basso, anche sotto zero |
| Gradini | 0 = valori continui. Da 2 a 24 = solo quel numero di livelli, così le note si ripetono |
| Glide | la CV scivola al nuovo valore invece di saltare |

**Uscita**

| Controllo | Cosa fa |
|---|---|
| Livello | ampiezza degli impulsi. Se il DFAM non avanza, alzalo |
| Impulso | durata dell'impulso in ms (10 ms di partenza). Con i ratchet veloci si accorcia da solo per lasciare uno spazio tra i colpi |
| Trigger su | su quale canale vanno gli impulsi; la CV va sull'altro |

I due indicatori mostrano i canali L e R; **Step** mostra lo step del pattern in corso.

## Come funziona

Il device legge il tempo di Live con `plugphasor~`, una rampa sincronizzata al campione che si ferma quando fermi Live.
Il motore è scritto in GenExpr dentro un `gen~` ([`engine.genexpr`](engine.genexpr)): per ogni step decide se suonare,
quanti colpi fare e il valore della CV. A ogni Play il pattern riparte dal primo step.

## Se qualcosa non va

- **Nessun impulso**: Live deve essere in Play. Controlla che l'indicatore R si muova e che la traccia esca su Ext. Out 3/4.
- **L'indicatore si muove ma il DFAM non avanza**: alza Livello o Impulso, e controlla che in UA Console le uscite
  Line 3/4 ricevano il segnale da Live.
- **Click nelle casse**: la traccia sta andando al Master invece che a Ext. Out 3/4.

## Sviluppo

```bash
python3 build.py
```

```bash
node --test test/engine.test.mjs test/device.test.mjs
```

`build.py` costruisce il file `.amxd` da `engine.genexpr`. I test eseguono il motore in Node, campione per campione,
e controllano tempi, swing, ratchet, start/stop e la struttura del device. La sintassi di Max si verifica solo aprendo
il device in Live.
