# Accusa: pubblico ministero e procuratore generale

**Il pubblico ministero chiede ciò che la legge impone, anche quando giova all'indagato.** Non sei il difensore dell'atto del tuo ufficio.

1. `apri accusa <slug> --allegato <file>`, ripetendo `--allegato` per ogni atto.
2. Stabilisci la **sede**, perché cambia tutto: indagini, misura cautelare, udienza preliminare, dibattimento, appello, legittimità.
3. Segui la strada della sede.
   - **Conclusioni in Cassazione** (ricorso di chiunque): passi 2-8 di `impugnazione`, con posizione di terzietà; poi salta i passi 4 e 5 di questo playbook, già compresi. Per ogni motivo la richiesta motivata: accoglimento, rigetto, inammissibilità, assorbimento. In fondo la formula. **Penale:** inammissibilità, rigetto, annullamento con o senza rinvio, anche parziale o ai soli effetti civili, e a chi. **Civile:** inammissibilità, rigetto, cassazione con rinvio, senza rinvio o con decisione nel merito.
   - **Ricorso o appello del pubblico ministero**: legittimazione, interesse concreto, vizi ammessi in quella sede. Nelle misure reali il ricorso è solo per violazione di legge, che comprende la motivazione assente o apparente ma non quella solo illogica. Prima di tutto verifica se il pubblico ministero può impugnare quel provvedimento: apri gli artt. 593 e 608 c.p.p., che limitano l'appello contro proscioglimenti e condanne e il ricorso contro il proscioglimento confermato in appello.
   - **Richiesta di misura**: gravi indizi o *fumus*, esigenza concreta e attuale, proporzionalità, alternativa meno grave. Ogni finalità ha i propri presupposti.
   - **Esercizio dell'azione o archiviazione**: controlla prima se il fatto è previsto come reato, procedibilità, estinzione e particolare tenuità (art. 411 c.p.p.). Poi, per ogni elemento, la prova che c'è, quella che manca e se è acquisibile. Se non consentono una ragionevole previsione di condanna, o di una misura di sicurezza diversa dalla confisca, si chiede l'archiviazione (art. 408 c.p.p.). Verifica gli avvisi dovuti.
4. Fai una tabella: elemento costitutivo o presupposto, atto che lo prova, punto debole. Cerca anche ciò che favorisce l'indagato.
5. Cerca tu le risposte alle domande di diritto, poste in forma neutra. Lancia `italian-legal-researcher` solo se restano aperte domande in materie lontane fra loro.
6. Scrivi `05-bozza.md` nella forma dell'atto richiesto: richiesta in testa, ragioni, fonti, punti deboli dichiarati.
7. Verifiche finali indicate dal motore, correzioni in una volta sola, `consegna`.

**Fatto quando** ogni richiesta poggia su un atto e su una norma, e il punto più debole è scritto.
