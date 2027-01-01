# Verifica dei ricorsi in Cassazione con Astra

Percorso interno per uno studio legale. Richiede Node 20 o successivo, curl e Codex CLI con accesso a GPT-6.3 Astra low. Usa una cartella dedicata con un solo fascicolo in Markdown o testo e la richiesta in un secondo file. Prima di procedere valuta quali informazioni puoi affidare al modello. I testi vengono inviati a Codex. Il plugin apre decisioni pubbliche di ItalGiure e articoli su Normattiva. Per le interrogazioni usa solo termini presenti nel vocabolario giuridico o estremi degli articoli dei quattro codici.

Dal repository, con i file nella cartella pratica, esegui

```sh
node bettercallclaude_italia/scripts/regia.js --progetto pratica ricorso fascicolo.md richiesta.txt
```

Per una ricostruzione storica aggiungi `--al AAAA-MM-GG`. Il limite vale per i depositi della Cassazione e la data richiesta a Normattiva. Non determina da solo quale disciplina si applica al fatto. Non usare dati di produzione per le prove.

## Come funziona

Il comando seleziona il percorso, indicizza i motivi e le righe del fascicolo, ricerca precedenti e apre i testi. Per ciascuna ricerca seleziona il primo risultato disponibile e leggibile tra i primi tre, scartando duplicati e testi troppo lunghi. Non presume che il testo sia pertinente solo perché compare nei risultati.

Tre sessioni isolate leggono gli stessi materiali. Avvocato, controparte e giudice depositano le loro valutazioni prima che inizi il confronto. Il redattore produce una sintesi con riferimenti agli atti e alle fonti. Ogni divergenza attiva un ulteriore giudizio alla cieca. Due sessioni controllano la bozza finale secondo i mandati della regia. I riferimenti controllati meccanicamente riguardano esistenza della riga, fonte e citazione letterale. Il nesso logico con la conclusione richiede ancora valutazione professionale.

Il file `esito.json` distingue tra sospensione e bozza per l'avvocato. Il comando produce anche un archivio locale riservato sotto `bcc-output/.analisi-*` con le fonti, i giudizi e le impronte delle richieste. Se il comando esce con errore o manca il verbale conclusivo, la pratica resta incompleta. Nessun messaggio parte verso clienti. Una sospensione non può essere superata con la consegna con riserve. Per una nuova esecuzione usa una nuova cartella con gli atti aggiornati.

Il comando riguarda le impugnazioni e le conclusioni del pubblico ministero in Cassazione con Astra. Il percorso interattivo di Claude Code rimane disponibile separatamente. La verifica dipende dalle fonti raggiungibili, dalla corretta estrazione dei motivi e da giudizi dello stesso modello. Le sessioni sono indipendenti nel contesto, ma possono commettere lo stesso errore.
