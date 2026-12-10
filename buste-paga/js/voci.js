/* [RH] Payslip — glossario delle voci della busta paga.
   Ogni voce letta dal PDF viene riconosciuta dalla descrizione (non dal codice, che cambia
   da un programma paghe all'altro). La prima regola che corrisponde vince: le più precise stanno sopra.
   Testi in italiano semplice. Le regole fiscali citate sono quelle in vigore nel 2026:
   in caso di dubbio va sempre sentito l'ufficio paghe o un consulente del lavoro. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BPVoci = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CATS = {
    ret: 'Retribuzione fissa',
    var: 'Straordinari e maggiorazioni',
    ass: 'Assenze, ferie e permessi',
    ind: 'Indennità e rimborsi',
    agg: 'Mensilità aggiuntive e premi',
    inps: 'Contributi',
    fis: 'Imposte',
    bon: 'Agevolazioni fiscali',
    alt: 'Altre trattenute',
    tfr: 'TFR e previdenza',
    arr: 'Arrotondamenti',
    oth: 'Altro',
  };

  // fixed: elemento fisso (deve restare uguale ogni mese); monthly: c'è di solito tutti i mesi
  const V = [
    // ---------- arrotondamenti ----------
    { id: 'arr-prec', cat: 'arr', re: /ARROTONDAMENT[OI]? (MESE )?PREC|ARR\.? ?(MESE )?PREC|ARR\.? ?M\.? ?P\.?$|RECUPERO ARROTONDAMENTO/, name: 'Arrotondamento del mese precedente',
      text: 'Lo scorso mese sono stati aggiunti (o tolti) dei centesimi per pagare una cifra tonda: questo mese vengono ripresi. È normale e vale pochi centesimi.' },
    { id: 'arr', cat: 'arr', re: /ARROTONDAMENT|^ARR\.? ?(ATT|MESE|CORR)/, name: 'Arrotondamento del mese',
      text: 'Centesimi aggiunti per pagare una cifra tonda. Il mese prossimo verranno ripresi con l\'arrotondamento del mese precedente.' },

    // ---------- TFR ----------
    { id: 'tfr-imp', cat: 'tfr', re: /(IMPOSTA|IMP\.?) SOST(ITUTIVA|\.)?.*(T\.?F\.?R|RIVAL)|RIVALUTAZIONE T\.?F\.?R|17 ?%.*T\.?F\.?R/, name: 'Imposta sulla rivalutazione del TFR',
      text: 'Ogni anno il TFR lasciato in azienda si rivaluta (1,5% fisso più il 75% dell\'inflazione) e su questa rivalutazione si paga un\'imposta del 17%. Di solito si prende dal fondo TFR e non dal netto.' },
    { id: 'tfr-fondo', cat: 'tfr', re: /T\.?F\.?R\.? ?(A |AL |C\/|VERSO )?(FONDO|PREV|F\.DO)|TFR (CONFERITO|DESTINATO|VERSATO)|FONDO TESORERIA/, name: 'TFR versato al fondo',
      text: 'Il TFR del mese viene versato al fondo pensione complementare (o, nelle aziende con almeno 50 dipendenti, al Fondo di Tesoreria INPS) invece di restare in azienda. Non tocca il netto.' },
    { id: 'tfr-liq', cat: 'tfr', re: /(ANTICIPO|ANTICIPAZIONE|LIQUIDAZIONE) T\.?F\.?R|T\.?F\.?R\.? (IN BUSTA|MENSIL|LIQUID|EROGAT|ANTICIP)|QU\.?I\.?R\.?/, name: 'TFR pagato',
      text: 'Una parte del TFR (anticipo, TFR mensile o liquidazione di fine rapporto) pagata in busta. È tassata a parte, con un\'aliquota media degli ultimi anni.' },
    { id: 'tfr', cat: 'tfr', re: /QUOTA T\.?F\.?R|ACCANTONAMENTO T\.?F\.?R|^T\.?F\.?R\.?( |$)|TRATTAMENTO (DI )?FINE RAPPORTO/, name: 'Quota TFR del mese',
      text: 'La parte di TFR che hai maturato nel mese: circa la retribuzione del mese divisa per 13,5. Non è nel netto: si accumula e la ricevi a fine rapporto (o va al fondo pensione).' },

    // ---------- agevolazioni fiscali (prima di IRPEF e bonus) ----------
    { id: 'integrativo', cat: 'bon', side: 'comp', re: /TRATTAMENTO INTEGRATIVO|TRATT\.? INTEGR|EX BONUS RENZI|BONUS (100|RENZI)|L\.? ?21\/2020|D\.?L\.? ?3\/2020/, name: 'Trattamento integrativo (ex bonus Renzi)',
      text: 'Fino a 100 € al mese che lo Stato ti riconosce tramite l\'azienda se il reddito annuo è fino a 15.000 € (in alcuni casi fino a 28.000 €). Si aggiunge al netto.',
      tip: 'Se sparisce o cambia, di solito è perché il reddito previsto per l\'anno è cambiato. Se a fine anno non spettava, viene ripreso con il conguaglio di dicembre.' },
    { id: 'cuneo', cat: 'bon', re: /CUNEO|SOMMA (ESENTE|NON IMPONIBILE|AGGIUNTIVA)|L\.? ?207\/2024|ULTERIORE DETRAZIONE|RIDUZIONE CUNEO|ART\.? ?1,? C(OMMA|\.)? ?(4|5)\b/, name: 'Taglio del cuneo fiscale',
      text: 'Dal 2025 il taglio del cuneo fiscale funziona così: con un reddito annuo fino a 20.000 € ricevi una somma esentasse in busta (tra il 4,8% e il 7,1% dello stipendio); tra 20.000 e 40.000 € hai invece un\'ulteriore detrazione fino a 1.000 € l\'anno, che riduce l\'IRPEF.',
      tip: 'Dipende dal reddito previsto per tutto l\'anno: se cambia molto (straordinari, premi) può cambiare anche questa voce e può essere ricalcolata a dicembre.' },

    // ---------- imposte ----------
    { id: 'add-reg', cat: 'fis', side: 'trat', monthly: true, re: /ADD(IZIONALE|IZ\.|\.)? ?REG(IONALE|\.)?/, name: 'Addizionale regionale IRPEF',
      text: 'Imposta della tua regione sul reddito dell\'anno precedente. Si trattiene a rate uguali, di solito da gennaio a novembre: a dicembre non c\'è.',
      tip: 'La rata deve essere la stessa ogni mese. L\'aliquota dipende dalla regione dove avevi la residenza al 1° gennaio dell\'anno a cui si riferisce.' },
    { id: 'add-com', cat: 'fis', side: 'trat', monthly: true, re: /ADD(IZIONALE|IZ\.|\.)? ?COM(UNALE|\.)?/, name: 'Addizionale comunale IRPEF',
      text: 'Imposta del tuo comune. Ci sono due parti: il saldo dell\'anno precedente (a rate da gennaio a novembre) e l\'acconto dell\'anno in corso (30% di quella dell\'anno prima, da marzo a novembre). A dicembre di solito non c\'è.',
      tip: 'Ogni rata deve restare uguale da un mese all\'altro, finché non finiscono le rate.' },
    { id: 'conguaglio', cat: 'fis', re: /CONGUAGLIO (IRPEF|FISCALE|DI FINE ANNO|ANNUO|IMPOSTE)|CONG\.? ?(IRPEF|FISC)|CONGUAGLIO A (CREDITO|DEBITO)/, name: 'Conguaglio fiscale',
      text: 'A fine anno (o a fine rapporto) l\'azienda ricalcola l\'IRPEF di tutto l\'anno e la confronta con quella trattenuta mese per mese: la differenza può essere a tuo favore (credito) o da pagare (debito).',
      tip: 'Se è un debito molto alto, puoi chiedere che venga diviso in rate (oltre una certa cifra la legge lo consente).' },
    { id: '730', cat: 'fis', re: /\b730\b|RIMBORSO (IRPEF|IMPOSTE)|CREDITO 730|DEBITO 730|ASSISTENZA FISCALE|ACCONTO IRPEF/, name: 'Risultato del 730',
      text: 'Il risultato della tua dichiarazione dei redditi: un rimborso (in più nel netto) o un debito con eventuali acconti (trattenuta), di solito tra luglio e settembre, con altri acconti a novembre.',
      tip: 'Controlla che l\'importo sia quello del prospetto di liquidazione del tuo 730.' },
    { id: 'detrazioni', cat: 'fis', re: /DETRAZION/, name: 'Detrazioni d\'imposta',
      text: 'Riducono l\'IRPEF. Quelle per lavoro dipendente dipendono dal reddito previsto per l\'anno; ci sono anche quelle per il coniuge e altri familiari a carico (per i figli sotto i 21 anni c\'è l\'Assegno Unico, pagato dall\'INPS).' },
    { id: 'irpef', cat: 'fis', side: 'trat', monthly: true, re: /I\.?R\.?P\.?E\.?F|RITENUT[AE] (D'ACCONTO|FISCAL)|IMPOSTA (DEL MESE|NETTA|SUL REDDITO)/, name: 'IRPEF del mese',
      text: 'L\'imposta sul reddito che l\'azienda trattiene e versa allo Stato per te. Si calcola sull\'imponibile fiscale (stipendio meno contributi) con le aliquote del 2026 (23% fino a 28.000 €, 33% fino a 50.000 €, 43% oltre, riportate al mese), meno le detrazioni.',
      tip: 'Cambia insieme all\'imponibile: con straordinari o premi può salire più che in proporzione, perché la parte in più può cadere nello scaglione più alto.' },

    // ---------- contributi ----------
    { id: 'inps-1', cat: 'inps', side: 'trat', re: /AGGIUNTIV[OA] (1|IVS|ECCEDENZA)|1 ?% (ECCEDENZA|AGGIUNTIVO|IVS)|ECCEDENZA (MASSIMALE|FASCIA|PRIMA FASCIA)|CONTRIBUTO 1 ?%/, name: 'Contributo aggiuntivo 1%',
      text: 'Contributo in più dell\'1% sulla parte di retribuzione dell\'anno che supera la prima fascia pensionabile fissata ogni anno dall\'INPS. Compare solo con stipendi alti, di solito verso fine anno.' },
    { id: 'inps-cig', cat: 'inps', side: 'trat', re: /CONTRIBUT[OI]? ?(CIGS|C\.I\.G\.S|FIS\b|F\.I\.S|FONDO (DI )?INTEGRAZIONE)|C\.?I\.?G\.?S\.? (C\/)?DIP/, name: 'Contributo cassa integrazione',
      text: 'Piccolo contributo a tuo carico (spesso 0,30%) per finanziare la cassa integrazione straordinaria o il Fondo di integrazione salariale. A volte è già compreso nella percentuale dei contributi INPS.' },
    { id: 'fondo-pens', cat: 'tfr', side: 'trat', monthly: true, re: /FONDO PENSION|PREVIDENZA COMPLEMENTARE|PREV\.? ?COMPL|COMETA|FON\.? ?TE\b|FONCHIM|COOPERLAVORO|PREVIAMBIENTE|FONDAPI|\bARCO\b|LABORFONDS|SOLIDARIETA VENETO|ALIFOND|FONTEMP|PEGASO|ESPERO|PERSEO|PREVEDI|PRIAMO|ASTRI|BYBLOS|FONDENERGIA|EUROFER|FONDOPOSTE|MEDIAFOND|FONSER|AGRIFONDO|FILCOOP|QUADRI E CAPI|FONDO NEGRI|PREVINDAI|PREVIP/, name: 'Fondo pensione (tua quota)',
      text: 'Il tuo contributo al fondo pensione complementare, in percentuale dello stipendio. Riduce l\'imponibile IRPEF (è deducibile fino a 5.164,57 € l\'anno). Di solito anche l\'azienda versa una sua quota, che non vedi tra le trattenute.',
      tip: 'Se la percentuale cambia, controlla di non averla cambiata tu con il fondo.' },
    { id: 'fondo-san', cat: 'inps', side: 'trat', monthly: true, re: /(FONDO|CASSA|ASSISTENZA) (SANITARI|MALATTIA|ASSISTENZA)|FONDO EST\b|\bEST\b|METASALUTE|\bFASI\b|FASCHIM|SANARTI|SAN\.?ARTI|FASIE|ASSIDAI|ENTE BILATERALE|\bEB[A-Z]{1,5}\b|\bE\.B\.|\bQUAS\b|SANIMODA|ALTEA|CADIPROF|ASIM|FONDO SANIT/, name: 'Fondo sanitario o ente bilaterale',
      text: 'Contributo al fondo sanitario integrativo o all\'ente bilaterale previsto dal contratto collettivo: pochi euro al mese, ti dà rimborsi per visite e cure o altre prestazioni.' },
    { id: 'inps', cat: 'inps', side: 'trat', monthly: true, re: /(CONTRIBUT[OI]|CONTR\.?|RITENUT[AE]|QUOTA) ?(IVS|I\.V\.S|INPS|PREVIDENZIAL|F\.?P\.?L\.?D|PENSIONISTIC|C\/DIP|A CARICO (DEL )?DIP)|^IVS\b|\bIVS\b|\bFPLD\b|CONTRIBUTI? DIPENDENTE|^CONTRIBUTI$|^INPS\b/, name: 'Contributi INPS (pensione)',
      text: 'I contributi previdenziali a tuo carico, che servono per la tua pensione. Di solito sono il 9,19% dell\'imponibile previdenziale (9,49% nelle aziende con più di 15 dipendenti, per la cassa integrazione straordinaria; 5,84% per gli apprendisti). L\'azienda ne paga circa il triplo, che non vedi in busta.',
      tip: 'La percentuale deve essere la stessa tutti i mesi: se cambia senza un motivo (cambio di azienda, di contratto, apprendistato finito), chiedi spiegazioni.' },

    // ---------- altre trattenute ----------
    { id: 'sindacato', cat: 'alt', side: 'trat', monthly: true, re: /SINDACAL|QUOTA (ASSOCIATIVA|SIND)|\bFIOM\b|\bFIM\b|\bUILM\b|\bCGIL\b|\bCISL\b|\bUIL\b|\bUGL\b|\bUSB\b|FILCAMS|FISASCAT|UILTUCS|FLC\b|FP CGIL/, name: 'Quota sindacale',
      text: 'L\'iscrizione al sindacato, trattenuta perché l\'hai autorizzata tu (delega). La puoi revocare quando vuoi.',
      tip: 'Deve comparire una sola volta al mese.' },
    { id: 'pignoramento', cat: 'alt', side: 'trat', monthly: true, re: /PIGNORAMENT|ASSEGNAZIONE (DEL )?(CREDITO|SOMME)|ORDINANZA DI ASSEGNAZIONE/, name: 'Pignoramento',
      text: 'Una trattenuta ordinata dal giudice per un debito. Di regola non può superare un quinto dello stipendio.',
      tip: 'La rata deve restare uguale; quando il debito è pagato deve sparire.' },
    { id: 'prestito', cat: 'alt', side: 'trat', monthly: true, re: /CESSIONE|QUINTO|DELEGAZIONE|DELEGA DI PAGAMENTO|FINANZIAMENTO|PRESTITO|MUTUO/, name: 'Rata di un prestito',
      text: 'La rata di un prestito (cessione del quinto o delegazione di pagamento) trattenuta direttamente dallo stipendio e versata alla finanziaria. La cessione del quinto non può superare un quinto dello stipendio netto.',
      tip: 'La rata deve essere sempre la stessa fino alla fine del prestito.' },
    { id: 'anticipo', cat: 'alt', side: 'trat', re: /ANTICIP[OI] (STIPENDIO|RETRIBUZIONE|SU)|ACCONTO (STIPENDIO|RETRIBUZIONE|SU)|ACCONTI? (EROGAT|CORRISP|PERCEPIT|GIA)|^ANTICIP[OI]$|^ACCONTO$/, name: 'Anticipo già ricevuto',
      text: 'Soldi che hai già ricevuto prima (un anticipo sullo stipendio) e che ora vengono tolti dal netto.' },
    { id: 'recupero', cat: 'alt', re: /RECUPER|CONGUAGLI|STORNO|RETTIFICA/, name: 'Recupero o conguaglio',
      text: 'La correzione di qualcosa pagato o calcolato in modo diverso nei mesi precedenti.',
      tip: 'Se nessuno te l\'ha spiegato, chiedi a quale mese e a quale voce si riferisce.' },
    { id: 'tratt-mensa', cat: 'alt', side: 'trat', re: /TRATTENUTA (MENSA|PASTI|VITTO|ALLOGGIO)|QUOTA (MENSA|PASTI)/, name: 'Trattenuta mensa o vitto',
      text: 'La parte a tuo carico del costo della mensa, del vitto o dell\'alloggio forniti dall\'azienda.' },

    // ---------- assenze ----------
    { id: 'malattia-inps', cat: 'ass', re: /(IND(ENNITA|\.)?|INDENN\.?) ?(DI )?MALATTIA ?(C\/|A CARICO |CARICO )?INPS|MALATTIA (C\/|A CARICO )?INPS|MAL\.? ?INPS/, name: 'Indennità di malattia INPS',
      text: 'La parte della malattia pagata dall\'INPS, anticipata dall\'azienda in busta: dal 4° giorno, il 50% della retribuzione media giornaliera fino al 20° giorno, poi il 66,66%. I primi 3 giorni (carenza) non li paga l\'INPS.' },
    { id: 'malattia-az', cat: 'ass', re: /INTEGRAZION[EI].*MALATTIA|MALATTIA.*(C\/|A CARICO )?(AZ|DITTA|DATORE)|CARENZA|MAL\.? ?(INTEGR|AZ)/, name: 'Integrazione malattia (azienda)',
      text: 'La parte che l\'azienda aggiunge a quella dell\'INPS secondo il contratto collettivo, spesso fino ad arrivare al 100% (compresi i primi 3 giorni di carenza, che l\'INPS non paga).',
      tip: 'Le percentuali cambiano molto da un CCNL all\'altro e anche con il numero di malattie nell\'anno: controlla il tuo contratto.' },
    { id: 'malattia', cat: 'ass', re: /MALATTIA|MALATT\.?/, name: 'Assenza per malattia',
      text: 'I giorni di malattia del mese. Di solito si toglie la retribuzione normale di quei giorni e la si sostituisce con l\'indennità INPS e con l\'integrazione dell\'azienda.',
      tip: 'Somma le tre righe (assenza tolta, indennità INPS, integrazione): la differenza è quanto perdi per la malattia.' },
    { id: 'infortunio', cat: 'ass', re: /INFORTUNI|INAIL|MALATTIA PROFESSIONALE/, name: 'Infortunio sul lavoro',
      text: 'Assenza per infortunio sul lavoro. Il giorno dell\'infortunio lo paga l\'azienda; i 3 giorni seguenti (carenza) di solito l\'azienda al 60% o più secondo il contratto; dal 4° giorno l\'INAIL (60% fino al 90° giorno, poi 75%), spesso con integrazione dell\'azienda.' },
    { id: 'maternita', cat: 'ass', re: /MATERNITA|PATERNITA|CONGEDO (PARENTALE|OBBLIGATORIO|DI MATERNITA|DI PATERNITA|FACOLTATIVO)|ASTENSIONE (OBBLIGATORIA|FACOLTATIVA)|ALLATTAMENTO|RIPOSI GIORNALIERI/, name: 'Maternità, paternità e congedi',
      text: 'Indennità per maternità, paternità, congedo parentale o riposi per allattamento, pagata dall\'INPS tramite l\'azienda. La maternità obbligatoria è pagata all\'80% (spesso l\'azienda integra fino al 100%); il congedo parentale ha percentuali diverse a seconda dei mesi usati.' },
    { id: 'l104', cat: 'ass', re: /\b104\b|L\.? ?104|LEGGE 104|HANDICAP|DISABILIT/, name: 'Permessi legge 104',
      text: 'Permessi per assistere un familiare con disabilità grave (o per te): fino a 3 giorni al mese, pagati dall\'INPS tramite l\'azienda.' },
    { id: 'sciopero', cat: 'ass', re: /SCIOPER/, name: 'Sciopero',
      text: 'Ore o giorni di sciopero: non sono pagati, quindi vengono tolti dallo stipendio.' },
    { id: 'non-retr', cat: 'ass', re: /ASSENZ[AE] (NON RETRIBUIT|INGIUSTIFICAT|NON GIUSTIFICAT)|ASPETTATIVA|PERMESS[OI] NON RETRIBUIT|ORE NON (LAVORATE|RETRIBUITE)|NON RETRIBUIT/, name: 'Assenza non retribuita',
      text: 'Ore o giorni di assenza che non vengono pagati (permesso non retribuito, aspettativa, assenza ingiustificata): vengono tolti dallo stipendio.',
      tip: 'Controlla che le ore corrispondano alle assenze del mese.' },
    { id: 'cig', cat: 'ass', re: /CASSA INTEGRAZIONE|\bC\.?I\.?G\.?[ODS]?\b|INTEGRAZIONE SALARIALE|\bF\.?I\.?S\.?\b|ASSEGNO (DI )?INTEGRAZIONE|SOSPENSIONE/, name: 'Cassa integrazione',
      text: 'Ore di sospensione dal lavoro pagate dall\'INPS (circa l\'80% della retribuzione, con un tetto mensile), anticipate dall\'azienda in busta o pagate direttamente dall\'INPS.' },
    { id: 'exfest', cat: 'ass', re: /EX[- ]?FEST|FESTIVITA SOPPRESSE|FEST\.? SOPPR/, name: 'Ex festività',
      text: 'Permessi retribuiti che sostituiscono alcune vecchie festività abolite (di solito 4 giorni o 32 ore l\'anno). Se li usi non cambiano lo stipendio; quelli non goduti a fine anno di solito vengono pagati.' },
    { id: 'ferie-liq', cat: 'ass', re: /FERIE (NON GODUTE|LIQUIDATE|MATURATE E NON|RESIDUE|PAGATE)|(INDENNITA|IND\.?) (SOSTITUTIVA )?(DI )?FERIE|LIQUIDAZIONE FERIE|PERMESSI (NON GODUTI|LIQUIDATI|SCADUTI)|ROL (NON GODUTI|LIQUIDATI|SCADUTI)/, name: 'Ferie o permessi pagati',
      text: 'Ferie o permessi non usati e pagati. Le ferie minime di legge (4 settimane l\'anno) non si possono pagare durante il rapporto, salvo alla fine; i permessi ROL scaduti invece spesso vengono pagati secondo il contratto.' },
    { id: 'ferie', cat: 'ass', re: /^FERIE|FERIE (GODUTE|GOD\.?|FRUITE|USUFRUITE)|\bFERIE\b/, name: 'Ferie godute',
      text: 'Ore o giorni di ferie che hai fatto nel mese. Di solito non cambiano lo stipendio (sono pagate come se lavorassi): la riga serve a toglierle dal contatore delle ferie.',
      tip: 'Le ore qui devono corrispondere a quelle tolte nel riquadro delle ferie.' },
    { id: 'permessi', cat: 'ass', re: /PERMESS|\bR\.?O\.?L\.?\b|\bP\.?A\.?R\.?\b|RIDUZIONE (DI )?ORARIO/, name: 'Permessi retribuiti (ROL / PAR)',
      text: 'Ore di permesso retribuito usate nel mese (riduzione dell\'orario prevista dal contratto). Non cambiano lo stipendio: si tolgono dal contatore dei permessi.' },
    { id: 'congedi', cat: 'ass', re: /CONGEDO MATRIMONIALE|MATRIMONIO|LUTTO|DECESSO|DONAZION|DONATORI|ELETTORAL|SEGGIO|STUDIO|ESAMI/, name: 'Permesso o congedo speciale',
      text: 'Un permesso previsto dalla legge o dal contratto (matrimonio, lutto, donazione del sangue, seggio elettorale, studio…). Di solito è pagato normalmente.' },

    // ---------- straordinari e maggiorazioni ----------
    { id: 'straord', cat: 'var', re: /STRAORD|SUPPLEMENTAR|LAVORO EXTRA|ORE EXTRA/, name: 'Straordinario',
      text: 'Ore lavorate oltre l\'orario normale, pagate con una maggiorazione (la percentuale la fissa il contratto collettivo, spesso tra il 15% e il 50%). Per chi è part-time si chiama lavoro supplementare.',
      tip: 'Spesso gli straordinari di un mese si pagano il mese dopo: controlla le ore con quelle che hai fatto.' },
    { id: 'notturno', cat: 'var', re: /NOTTURN|NOTTE/, name: 'Lavoro notturno',
      text: 'Maggiorazione per le ore lavorate di notte, con la percentuale del contratto collettivo.' },
    { id: 'fest-cad', cat: 'var', re: /FESTIVITA (NON GODUTA|CADENTE|GODUTA|INFRASETTIMANALE|IN DOMENICA)|FEST\.? (NON GOD|CAD|IN DOM)|FESTIVO CADENTE/, name: 'Festività in domenica o non goduta',
      text: 'Quando una festività cade di domenica (o non la puoi godere), la legge prevede che ti sia pagata una giornata in più.' },
    { id: 'festivo', cat: 'var', re: /FESTIV|DOMENIC/, name: 'Lavoro festivo o domenicale',
      text: 'Maggiorazione per il lavoro di domenica o nei giorni festivi, con la percentuale del contratto collettivo.' },
    { id: 'turno', cat: 'var', re: /TURN[OI]/, name: 'Indennità di turno',
      text: 'Maggiorazione o indennità per il lavoro a turni.' },
    { id: 'reperibilita', cat: 'var', re: /REPERIBIL/, name: 'Reperibilità',
      text: 'Indennità per i periodi in cui devi essere raggiungibile e pronto a intervenire, anche se poi non vieni chiamato.' },
    { id: 'bancaore', cat: 'var', re: /BANCA (DELLE )?ORE/, name: 'Banca ore',
      text: 'Ore lavorate in più messe da parte per essere recuperate come riposo, o pagate quando non vengono usate.' },
    { id: 'maggioraz', cat: 'var', re: /MAGGIORAZ/, name: 'Maggiorazione',
      text: 'Una parte in più rispetto alla paga normale per lavoro svolto in condizioni particolari (orari, giorni, mansioni).' },

    // ---------- mensilità aggiuntive e premi ----------
    { id: 'tredicesima', cat: 'agg', re: /TREDICESIMA|13\s*[A°ªE^]?\s*MENSILITA|RATEO 13|\b13\s*[A°ªE^]\b|13MA/, name: 'Tredicesima',
      text: 'Una mensilità in più, di solito a dicembre: matura un dodicesimo per ogni mese lavorato nell\'anno. Il netto spesso sembra più basso di uno stipendio normale perché le detrazioni d\'imposta si applicano solo alle 12 mensilità ordinarie.' },
    { id: 'quattordicesima', cat: 'agg', re: /QUATTORDICESIMA|14\s*[A°ªE^]?\s*MENSILITA|RATEO 14|\b14\s*[A°ªE^]\b|14MA/, name: 'Quattordicesima',
      text: 'Una mensilità in più prevista da alcuni contratti collettivi (commercio, turismo e altri), di solito pagata a giugno o luglio, in proporzione ai mesi lavorati da luglio dell\'anno prima.' },
    { id: 'pdr', cat: 'agg', re: /PREMIO DI (RISULTATO|PRODUTTIVITA)|\bP\.?D\.?R\.?\b|DETASSAT|IMPOSTA SOSTITUTIVA/, name: 'Premio di risultato',
      text: 'Premio legato ai risultati dell\'azienda previsto da un accordo aziendale o territoriale. Entro i limiti di legge è tassato con un\'imposta sostitutiva ridotta invece dell\'IRPEF, e si può convertire in welfare senza tasse.' },
    { id: 'arretrati', cat: 'agg', re: /ARRETRAT|UNA ?TANTUM|RINNOVO (CCNL|CONTRATTUALE)|AUMENTI? (CCNL|CONTRATTUAL)/, name: 'Arretrati o una tantum',
      text: 'Soldi che si riferiscono a mesi passati, di solito dopo il rinnovo del contratto collettivo (aumenti con effetto retroattivo) o una somma una tantum prevista dall\'accordo.' },
    { id: 'premio', cat: 'agg', re: /PREMIO|BONUS|GRATIFIC|INCENTIV|PROVVIGION|ONORARI|COMPENSO (VARIABILE|AGGIUNTIVO)/, name: 'Premio, bonus o provvigioni',
      text: 'Una somma variabile in più (premio, bonus, provvigioni, gratifica). È tassata e soggetta a contributi come lo stipendio, salvo che sia un premio di risultato agevolato.' },
    { id: 'preavviso', cat: 'agg', re: /PREAVVISO/, name: 'Preavviso',
      text: 'Indennità sostitutiva del preavviso: se il rapporto finisce senza rispettare il periodo di preavviso, chi non lo rispetta paga all\'altro la retribuzione di quel periodo.' },

    // ---------- indennità e rimborsi ----------
    { id: 'trasferta', cat: 'ind', re: /TRASFERT|DIARIA|MISSION/, name: 'Trasferta',
      text: 'Rimborso o indennità per il lavoro fuori dalla sede. La diaria forfettaria non è tassata fino a 46,48 € al giorno in Italia (77,47 € all\'estero); le spese documentate rimborsate non sono tassate.' },
    { id: 'km', cat: 'ind', re: /CHILOMETRI|KILOMETRI|RIMBORSO (SPESE )?KM|\bKM\b|AUTO PROPRIA|INDENNITA KM/, name: 'Rimborso chilometrico',
      text: 'Rimborso per l\'uso della tua auto per lavoro, di solito calcolato con le tabelle ACI. Se è documentato (data, percorso, chilometri) non è tassato.' },
    { id: 'rimborso', cat: 'ind', re: /RIMBORS|RIMB\.|NOTA SPESE/, name: 'Rimborso spese',
      text: 'Restituzione di spese che hai pagato tu per lavoro. Se sono documentate non sono tassate.' },
    { id: 'pasto', cat: 'ind', re: /BUON[OI] PAST|TICKET|MENSA|PASTI|VITTO|SOSTITUTIVA MENSA/, name: 'Buoni pasto o mensa',
      text: 'Buoni pasto o indennità sostitutiva della mensa. Sono esenti da tasse fino a un limite giornaliero (più alto per quelli elettronici). Spesso compaiono in busta solo come informazione, senza cambiare il netto.' },
    { id: 'fringe', cat: 'ind', re: /FRINGE|BENEFIT|AUTO (AD USO|AZIENDALE)|USO PROMISCUO|COMPENS[OI] IN NATURA|BENI E SERVIZI|WELFARE|BUONI? (ACQUISTO|CARBURANTE|SPESA)/, name: 'Fringe benefit o welfare',
      text: 'Il valore di beni o servizi che l\'azienda ti dà (auto aziendale, telefono, buoni acquisto, welfare). Non sono soldi nel netto: compaiono tra le competenze per essere tassati e poi vengono tolti. Per il 2025–2027 non sono tassati fino a 1.000 € l\'anno (2.000 € con figli a carico).',
      tip: 'Di solito la stessa cifra compare sia tra le competenze sia tra le trattenute.' },
    { id: 'anf', cat: 'ind', re: /NUCLEO FAMILIARE|ASSEGN[OI] (PER IL )?NUCLEO|\bA\.?N\.?F\.?\b|ASSEGN[OI] FAMILIAR/, name: 'Assegni familiari (ANF)',
      text: 'Dal 2022 per chi ha figli c\'è l\'Assegno Unico pagato direttamente dall\'INPS, non in busta. Gli assegni familiari in busta restano solo in alcuni casi (per esempio coniuge o familiari a carico senza figli).' },
    { id: 'indennita', cat: 'ind', re: /^INDENNITA|^IND\.? |INDENNITA (DI )?(CASSA|MANEGGIO|FUNZIONE|QUADRO|POSIZIONE|RUOLO|DISAGIO|RISCHIO|CANTIERE|TRASPORTO|VESTIARIO)/, name: 'Indennità',
      text: 'Un\'indennità prevista dal contratto collettivo o dall\'azienda per una mansione, un ruolo o una condizione di lavoro particolare.',
      tip: 'Se è fissa, deve restare uguale ogni mese.' },

    // ---------- retribuzione fissa ----------
    { id: 'ivc', cat: 'ret', fixed: true, re: /VACANZA CONTRATTUALE|\bI\.?V\.?C\.?\b/, name: 'Indennità di vacanza contrattuale',
      text: 'Un piccolo anticipo quando il contratto collettivo è scaduto e non ancora rinnovato. Sparisce o viene assorbita con il rinnovo.' },
    { id: 'contingenza', cat: 'ret', fixed: true, monthly: true, re: /CONTINGENZA/, name: 'Contingenza',
      text: 'Una parte fissa dello stipendio rimasta dal vecchio sistema di adeguamento all\'inflazione (scala mobile, bloccata nel 1992). È uguale ogni mese.' },
    { id: 'edr', cat: 'ret', fixed: true, monthly: true, re: /\bE\.? ?D\.? ?R\.?\b|ELEMENTO DISTINTO/, name: 'EDR (elemento distinto della retribuzione)',
      text: 'Una piccola somma fissa (10,33 € al mese nella maggior parte dei contratti) introdotta con gli accordi del 1992. È uguale ogni mese.' },
    { id: 'scatti', cat: 'ret', fixed: true, monthly: true, re: /SCATT/, name: 'Scatti di anzianità',
      text: 'Aumento automatico legato agli anni passati in azienda (di solito ogni 2 o 3 anni, fino a un numero massimo stabilito dal contratto collettivo).',
      tip: 'Quando compare o aumenta, controlla che corrisponda alla data in cui maturi lo scatto (dipende dalla data di assunzione).' },
    { id: 'superminimo', cat: 'ret', fixed: true, monthly: true, re: /SUPER ?MINIMO|SUPERMIN|AD PERSONAM|ASSEGNO PERSONALE/, name: 'Superminimo',
      text: 'Una somma in più rispetto al minimo del contratto collettivo, concordata con te o con il sindacato. Può essere assorbibile (si riduce con gli aumenti del contratto) o non assorbibile: lo dice la tua lettera di assunzione.',
      tip: 'Se diminuisce, controlla se è assorbibile e se c\'è stato un aumento del contratto collettivo nello stesso mese.' },
    { id: 'terzo', cat: 'ret', fixed: true, monthly: true, re: /TERZO ELEMENTO|3\.? ?ELEMENTO|ELEMENTO (PEREQUATIVO|DI GARANZIA|RETRIBUTIVO)/, name: 'Terzo elemento o elemento perequativo',
      text: 'Una parte della retribuzione prevista da alcuni contratti collettivi (per esempio per chi non ha premi aziendali).' },
    { id: 'funzione', cat: 'ret', fixed: true, monthly: true, re: /INDENNITA (DI )?(FUNZIONE|QUADRO|POSIZIONE)/, name: 'Indennità di funzione',
      text: 'Indennità fissa legata al ruolo (quadri e funzioni di responsabilità).' },
    { id: 'retr', cat: 'ret', fixed: true, monthly: true, re: /RETRIBUZIONE( ORDINARIA| MENSILE| BASE| CONTRATTUALE| ORARIA)?$|RETRIB\.? ?(ORD|MENS|BASE)|PAGA BASE|MINIMO (TABELLARE|CONTRATTUALE|CONGLOBATO)|STIPENDIO|PAGA (ORARIA|GIORNALIERA|MENSILE)|ORE (ORDINARIE|LAVORATE)|GIORNI (LAVORATI|RETRIBUITI)|LAVORO ORDINARIO/, name: 'Retribuzione ordinaria',
      text: 'Lo stipendio del mese per il lavoro normale: la paga base del contratto collettivo più gli altri elementi fissi (contingenza, EDR, superminimo…). Chi è pagato a mese di solito ha 26 giorni (o l\'orario del contratto) indipendentemente dai giorni del mese; chi è pagato a ore la vede cambiare con le ore lavorate.',
      tip: 'Deve restare uguale ogni mese, salvo aumenti del contratto collettivo, scatti di anzianità, cambio di livello o di orario. Se scende senza uno di questi motivi, chiedi all\'ufficio paghe.' },
  ];

  function normDesc(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  }

  function lookup(desc) {
    const d = normDesc(desc);
    for (const v of V) if (v.re.test(d)) return v;
    return null;
  }

  return { CATS, VOCI: V, lookup, normDesc };
});
