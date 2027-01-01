# Termini

**Una data sbagliata costa la causa. Calcola dalla norma, poi ricalcola.** Niente pratica nel motore.

1. Identifica atto, evento che fa partire il termine e sua data documentata. Se la data è solo riferita dal cliente, dillo.
2. Apri la norma: durata, decorrenza, termine perentorio o ordinatorio, giorni liberi, calcolo in avanti o all'indietro.
3. Decidi se opera la sospensione feriale, dal 1° al 31 agosto. Vale per i termini processuali, di regola non per prescrizione e decadenze di diritto sostanziale. Verifica le esclusioni per materia, tipo di procedimento, custodia cautelare e urgenza dichiarata.
4. Calcola: `node "${CLAUDE_PLUGIN_ROOT}/scripts/termini.js" --da AAAA-MM-GG --durata 30g|6m|1a --rito civile|penale|amministrativo [--senza-feriale] [--a-ritroso] [--liberi]`. Stampa ogni passaggio. Poi rifai il conto a mano sul calendario.
   - Se scade in giorno festivo si passa al primo giorno non festivo. Il sabato si proroga per gli atti civili fuori udienza e nel processo amministrativo, non nel penale. All'indietro la scadenza si **anticipa**.
   - Non usare `legal-persona-ita_compute_deadlines` per penale e amministrativo: ignora la sospensione feriale.
5. Se i due conti differiscono trova l'errore prima di rispondere.
6. Per la **prescrizione** verifica anche da quando il diritto poteva essere esercitato, gli atti che l'hanno interrotta e le cause di sospensione. Per quella penale usa le regole vigenti alla data del fatto.
7. Rispondi: data, calcolo in una riga, norma, ipotesi da confermare, data prudenziale se la decorrenza è incerta.

**Fatto quando** norma e due conti danno la stessa data.
