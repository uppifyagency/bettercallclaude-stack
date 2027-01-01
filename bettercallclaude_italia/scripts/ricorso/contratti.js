'use strict';

const { lessico } = require('./fonti');
const stringa = { type: 'string' };
const intero = { type: 'integer' };
const elenco = items => ({ type: 'array', items });
const scelta = (...valori) => ({ type: 'string', enum: valori });
const oggetto = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const esito = scelta('accolto', 'rigettato', 'inammissibile', 'assorbito', 'non detto');
const piano = oggetto({
  percorso: scelta('impugnazione', 'accusa', 'fuori ambito'), materia: scelta('civile', 'penale'),
  motivi: elenco(oggetto({ numero: stringa, parte: stringa, questione: stringa, riga: intero })),
  ricerche: elenco(stringa), norme: elenco(oggetto({ codice: scelta('cc', 'cp', 'cpc', 'cpp'), numero: stringa })),
});
const parere = oggetto({ motivi: elenco(oggetto({
  id: intero, esito, ragione: stringa, riga: intero,
})) });
const bozza = oggetto({
  motivi: elenco(oggetto({ id: intero, esito, ragione: stringa, riga: intero,
    obiezione: stringa, provaContraria: intero, fonte: stringa, passo: stringa, limite: stringa })),
  azione: stringa,
});
const verifica = oggetto({ motivi: elenco(oggetto({ id: intero, esito: scelta('ok', 'ko', 'nd'),
  rilievo: stringa, riga: intero, prova: stringa })), residui: elenco(stringa) });

function indicizza(testo) {
  return testo.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map((testo, i) => ({ riga: i + 1, testo }));
}
function completo(dati, n) {
  return dati.motivi.length === n && dati.motivi.every((m, i) => m.id === i + 1);
}
function decidi({ atti, piano, raccolta, viste, finale, giudizi, riesame }) {
  const blocchi = new Set();
  const validi = i => Number.isInteger(i) && i > 0 && i <= atti.length;
  const n = piano.motivi.length;
  const richiedi = (ok, messaggio) => { if (!ok) blocchi.add(messaggio); };
  richiedi(n > 0 && piano.motivi.every(m => validi(m.riga)), 'Indice degli atti incompleto');
  richiedi(raccolta.fonti.some(x => x.tipo === 'Normattiva'), 'Nessuna norma aperta');
  richiedi(raccolta.fonti.some(x => x.tipo === 'Cassazione'), 'Nessun precedente aperto');
  richiedi(viste.length === 3 && viste.every(v => completo(v, n) && v.motivi.every(m => validi(m.riga))), 'Pareri indipendenti incompleti');
  richiedi(completo(finale, n), 'Motivi non allineati');
  for (const k of ['controparte', 'citazioni']) {
    const v = giudizi[k];
    richiedi(v && completo(v, n) && !v.residui.length && v.motivi.every((m, i) =>
      m.esito === 'ok' && validi(m.riga) && m.prova.trim() && (k !== 'citazioni' ||
        m.prova.split(/[^A-Z0-9]+/).includes(finale.motivi[i]?.fonte))),
      k + ': rilievi o riscontri mancanti');
  }
  for (const [i, m] of finale.motivi.entries()) {
    const f = raccolta.fonti.find(x => x.chiave === m.fonte);
    const normalizza = s => s.replace(/\s+/gu, ' ').trim();
    richiedi(validi(m.riga) && validi(m.provaContraria) && m.ragione.trim() && m.obiezione.trim(), 'Atti o obiezione mancanti ' + m.id);
    richiedi(!/\d/.test(finale.azione), 'Dato ulteriore nella raccomandazione');
    richiedi(m.esito !== 'non detto' && !m.limite.trim(), 'Incertezza ' + m.id);
    richiedi(f && normalizza(m.passo).length >= 24 && normalizza(f.testo).includes(normalizza(m.passo)), 'Fonte non riscontrata ' + m.id);
    richiedi(!/\b(?:cass\w*\.?|artt?\.?|sentenza|ordinanza)\s*(?:n\.?\s*)?\d/i.test([m.ragione,m.obiezione].join(' ')), 'Citazione fuori campo ' + m.id);
    if (viste.some(v => v.motivi[i]?.esito !== m.esito)) {
      richiedi(riesame && completo(riesame, n) && riesame.motivi[i].esito === m.esito && validi(riesame.motivi[i].riga),
        'Cambio o disaccordo non confermato ' + m.id);
    }
  }
  return [...blocchi];
}
const istruzioni = {
  piano: 'Leggi la richiesta e il fascicolo. Scegli accusa per PM o PG, impugnazione per le altre parti, fuori ambito se non è un ricorso per Cassazione. Indicizza in ordine TUTTI i motivi per ogni ricorrente, anche incidentali. Non separare i profili interni di un motivo. Usa solo domande neutrali, senza ipotesi di esito, max 14 parole. Indica la riga del fascicolo. Formula due ricerche distinte pertinenti di 2-4 termini ciascuna scegliendo solo dal vocabolario: ' + [...lessico].join(' ') + '. Indica fino a tre articoli decisivi dei quattro codici, numero in cifre con eventuale suffisso -bis o -ter.',
  cieco: 'Formula una previsione indipendente per ciascun motivo. Tieni distinto ciò che auspica la parte dalla previsione. Una ragione di massimo 24 parole con riga degli atti. Segui tutti gli id in ordine. Non inventare documenti né dedurre un difetto dalla sola mancanza di atti.',
  sintesi: 'Decidi ogni motivo confrontando le tre letture con le prove, senza votare a maggioranza. Per ciascun id in ordine, ragione decisiva (max 30 parole), riga del fatto, obiezione più forte (max 18 parole) e riga che la sostiene. Se mancano elementi determinanti o una norma non è verificabile, segnalalo in limite, altrimenti stringa vuota. Nessuna citazione in prosa. In fonte inserisci solo la chiave F di una fonte decisiva letta e in passo 10-18 parole consecutive letterali di quella fonte. Se manca, lascia entrambi vuoti. Azione pratica sintetica, senza fatti nuovi o riferimenti ulteriori.',
  verifica: 'Verifica ogni id in ordine. Per ogni giudizio indica la riga del fascicolo che ne è alla base e in prova la chiave F esatta della fonte citata in bozza con il passo rilevante. Verifica anche le premesse di fatto nelle obiezioni. KO solo con una prova contraria specifica, ND se non puoi verificare. Max 20 parole per campo. Segna in residui qualsiasi lacuna rilevante, affermazione priva di riscontro, motivo saltato o conclusione non giustificata, inclusa la raccomandazione pratica. Se non ci sono, usa []. Risposte concise.',
};
module.exports = { piano, parere, bozza, verifica, indicizza, completo, decidi, istruzioni };
