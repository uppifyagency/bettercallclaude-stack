'use strict';
/**
 * Nucleo della regia: funzioni pure, nessun accesso a file.
 *
 * Lo stato e' la piega degli eventi del registro. La validita' di una consegna
 * non viene mai salvata: si ricalcola dalle impronte dei file presenti, quindi
 * una modifica fatta fuori da Claude la fa decadere da sola.
 *
 * mondo = { documento: impronta|null, bozza: impronta|null }
 */

const LIMITI = { lanciPerPasso: 4, blocchi: 3, bocciature: 2 };
const VUOTO = '-';

const CONFRONTO = { id: 'confronto', tipo: 'motore', guarda: ['documento'], dopo: [], file: '01-confronto.md' };
/** Passi in vigore: se arriva un testo con versioni, ogni percorso aggiunge il confronto senza perdere i propri. */
function passi(s, percorsi) {
  const p = percorsi[s.percorso];
  if (!p) return [];
  if (p.ritocco || !s.versioni || p.passi.some((x) => x.tipo === 'motore')) return p.passi;
  return [CONFRONTO, ...p.passi.map((x) => (x.tipo === 'verdetto' ? { ...x, dopo: [CONFRONTO.id, ...x.dopo] } : x))];
}

function chiave(passo, mondo) {
  return passo.guarda.map((g) => mondo[g] || VUOTO).join('+');
}
function versione(mondo) {
  return `${mondo.documento || VUOTO}+${mondo.bozza || VUOTO}`;
}

function iniziale() {
  return {
    percorso: null, origine: null, base: null, ricevute: {}, attivi: {}, consegna: null, accettata: null,
    mostrata: null, lanci: 0, blocchi: 0, chiusura: null, attesa: null, attesi: [], riserve: [], versioni: false, bocciature: {},
  };
}

/** Applica un evento. Non modifica lo stato ricevuto. */
function applica(s, e) {
  const n = { ...s };
  switch (e.tipo) {
    case 'istruttoria': return { ...s, rigorosa: true, verificata: null };
    case 'verifica-ricorso': return { ...s, verificata: e.ok ? e.versione : null };
    case 'apri':
      return { ...iniziale(), percorso: e.percorso, origine: e.percorso };
    case 'avvio':
      // chi produce lavora in gruppo: il primo lancio azzera l'esito, poi il gruppo vale quanto il suo peggiore
      if (e.gruppo && !alLavoro(s, e.passo, e.chiave)) n.ricevute = senza(s.ricevute, e.passo, e.chiave);
      n.attivi = { ...s.attivi, [e.agente]: { passo: e.passo, chiave: e.chiave, gruppo: e.gruppo } };
      n.lanci = s.lanci + 1;
      n.attesa = null;
      return n;
    case 'fine': {
      const a = s.attivi[e.agente];
      if (!a) return s; // fine ripetuta, o agente che non era un passo
      n.attivi = { ...s.attivi };
      delete n.attivi[e.agente];
      // quante versioni diverse un giudice non ha approvato: oltre il limite si consegna con riserva dichiarata
      if (!a.gruppo && e.esito !== 'ok') n.bocciature = { ...s.bocciature, [a.passo]: [...new Set([...(s.bocciature[a.passo] || []), a.chiave])] };
      n.ricevute = registra(s.ricevute, a.passo, a.chiave, a.gruppo && (s.ricevute[a.passo] || {})[a.chiave] === 'nd' ? 'nd' : e.esito);
      return n;
    }
    case 'spenti': // il turno e' finito e nessun agente gira piu': chi non ha risposto non rispondera'
      n.attivi = {};
      return n;
    case 'eredita': // un ritocco consegnato vale quanto la versione da cui parte
      n.ricevute = e.passi.reduce((r, x) => ({ ...r, [x.passo]: { ...r[x.passo], [x.a]: r[x.passo][x.da] } }), s.ricevute);
      n.base = e.base;
      return n;
    case 'motore':
      n.ricevute = registra(s.ricevute, e.passo, e.chiave, e.esito);
      return n;
    case 'documento':
      if (e.file) n.versioni = true;
      n.attesi = e.nome ? s.attesi.filter((x) => x !== e.nome && x !== e.da) : []; // nomi gia' in forma NFC
      return n;
    case 'documento-atteso':
      n.attesi = [...new Set([...s.attesi, ...e.nomi])];
      return n;
    case 'consegna':
      n.consegna = e.versione; n.riserve = e.riserve || [];
      return n;
    case 'cambia-percorso':
      n.percorso = e.percorso;
      if (e.base) n.base = e.base; else n.origine = e.percorso; // un ritocco ricorda da dove viene
      return n;
    case 'riserve': // esito delle verifiche dichiarato all'utente, legato a questa versione
      n.accettata = { versione: e.versione, aperte: e.aperte };
      return n;
    case 'accetta':
      n.accettata = s.mostrata; // versione ed esiti mostrati, mai quelli correnti
      return n;
    case 'turno':
      n.lanci = 0; n.blocchi = 0; n.chiusura = null; n.attesa = null;
      return n;
    case 'attesa':
      n.attesa = e.domanda;
      return n;
    case 'blocco':
      n.blocchi = s.blocchi + 1;
      return n;
    case 'chiudi':
      n.chiusura = e.motivo; n.mostrata = { versione: e.versione, aperte: e.aperte || {} };
      return n;
    default:
      return s;
  }
}

/** Una bocciatura resta finche' cambia la versione guardata: rilanciare il giudice non la cancella. */
function registra(ricevute, passo, k, esito) {
  const del = ricevute[passo] || {};
  const nuovo = del[k] === 'ko' ? 'ko' : esito;
  return { ...ricevute, [passo]: { ...del, [k]: nuovo } };
}

const alLavoro = (s, passo, k) => Object.values(s.attivi).some((a) => a.passo === passo && a.chiave === k);
function senza(ricevute, passo, k) {
  const { [k]: _, ...resto } = ricevute[passo] || {};
  return { ...ricevute, [passo]: resto };
}
const aspetta = (s, passo, mondo) => passo.tipo === 'prodotto' && alLavoro(s, passo.id, chiave(passo, mondo));

function esitoDi(s, passo, mondo) {
  return (s.ricevute[passo.id] || {})[chiave(passo, mondo)] || null;
}
function fatto(s, passo, mondo) {
  const e = esitoDi(s, passo, mondo);
  // un gruppo al lavoro non ha ancora finito; per il resto anche un ND e' una risposta, che resta come riserva
  return !aspetta(s, passo, mondo) && (passo.tipo === 'motore' ? e === 'ok' : e !== null);
}
function superato(s, passo, mondo) {
  const e = esitoDi(s, passo, mondo);
  if (aspetta(s, passo, mondo)) return false;
  if (e === 'ok') return true;
  return passo.tipo !== 'motore' && e !== null && s.accettata !== null
    && s.accettata.versione === versione(mondo) && s.accettata.aperte[passo.id] === e;
}
function completo(s, percorsi, mondo) {
  if (s.rigorosa && s.verificata !== versione(mondo)) return false;
  const p = percorsi[s.percorso];
  return Boolean(p && mondo.bozza && !s.attesi.length && passi(s, percorsi).every((x) => superato(s, x, mondo)));
}
function consegnaValida(s, percorsi, mondo) {
  return s.consegna !== null && s.consegna === versione(mondo) && completo(s, percorsi, mondo);
}
function lanciabili(s, percorsi, mondo) {
  const p = percorsi[s.percorso];
  if (!p) return [];
  const elenco = passi(s, percorsi);
  return elenco.filter((x) => !superato(s, x, mondo)
    && esitoDi(s, x, mondo) !== 'ko'
    && x.dopo.every((d) => fatto(s, elenco.find((y) => y.id === d), mondo))
    && (!x.guarda.includes('bozza') || mondo.bozza));
}
function bocciati(s, percorsi, mondo) {
  return passi(s, percorsi).filter((x) => esitoDi(s, x, mondo) === 'ko' && !superato(s, x, mondo));
}
/** Tutte le verifiche senza OK, anche gia' accettate: una nuova accettazione sostituisce la precedente. */
function aperte(s, percorsi, mondo) {
  return Object.fromEntries(passi(s, percorsi).filter((x) => x.tipo !== 'motore')
    .map((x) => [x.id, esitoDi(s, x, mondo)]).filter(([, e]) => e && e !== 'ok'));
}
/** Si consegna con riserva solo se ogni giudice ha risposto su questa versione e chi non approva lo ha gia' fatto piu' volte. */
function riservabile(s, percorsi, mondo) {
  if (s.rigorosa) return false;
  if (!mondo.bozza || s.attesi.length) return false;
  const elenco = passi(s, percorsi);
  if (!elenco.length || elenco.every((x) => superato(s, x, mondo))) return false;
  return elenco.every((x) => superato(s, x, mondo) || (x.tipo === 'verdetto' && esitoDi(s, x, mondo) !== null && (s.bocciature[x.id] || []).length >= LIMITI.bocciature));
}
function limiteLanci(s, percorsi) {
  return LIMITI.lanciPerPasso * Math.max(1, passi(s, percorsi).length);
}

/** Decide se un agente puo' partire. */
function decidiAgente(s, percorsi, mondo, tipoAgente) {
  const nome = tipoAgente.split(':').pop();
  if (consegnaValida(s, percorsi, mondo) && !tipoAgente.startsWith('bettercallclaude-italia:')) return { ok: true, passo: null };
  if (!tipoAgente.startsWith('bettercallclaude-italia:')) {
    return { ok: false, motivo: `Agente "${tipoAgente}" non ammesso in una pratica: usa gli esperti del plugin.` };
  }
  const passo = passi(s, percorsi).find((x) => (x.agenti || []).includes(nome));
  if (!passo) return { ok: true, passo: null }; // consulto in piu': ammesso, non vale come passo
  if (superato(s, passo, mondo)) return { ok: true, passo: null }; // passo gia' fatto: e' un consulto in piu'
  if (s.lanci >= limiteLanci(s, percorsi)) {
    return { ok: false, motivo: 'Raggiunto il limite di lanci per questo messaggio. Chiudi il turno: la pratica risultera\' incompleta.' };
  }
  if (lanciabili(s, percorsi, mondo).some((x) => x.id === passo.id)) return { ok: true, passo };
  if (esitoDi(s, passo, mondo) === 'ko') {
    return { ok: false, motivo: `Il passo "${passo.id}" ha bocciato questa versione: correggi la bozza, poi rilancialo.` };
  }
  return { ok: false, motivo: `Il passo "${passo.id}" viene dopo: ${passo.dopo.join(', ')}.` };
}

/** Decide la fine del turno. */
function decidiStop(s, percorsi, mondo, { inSottofondo = false } = {}) {
  if (consegnaValida(s, percorsi, mondo)) return { azione: 'chiudi', motivo: 'consegnata' };
  if (s.attesa) return { azione: 'chiudi', motivo: 'attesa' };
  if (inSottofondo && Object.keys(s.attivi).length) return { azione: 'chiudi', motivo: 'in-corso' };
  if (s.blocchi >= LIMITI.blocchi) return { azione: 'chiudi', motivo: 'incompleta' };
  return { azione: 'blocca', motivo: prossimaAzione(s, percorsi, mondo) };
}

/** Consegna: valida, promuove un ritocco che tocca il merito, o spiega cosa manca. */
function decidiConsegna(s, percorsi, mondo, { cambiaMerito = false, documentoCambiato = false } = {}) {
  const p = percorsi[s.percorso];
  if (!mondo.bozza) return { ok: false, motivo: 'Non c\'e\' ancora una bozza.' };
  if (p.ritocco && (cambiaMerito || documentoCambiato)) {
    return { ok: false, promuovi: s.origine, motivo: `Non e' un ritocco: ${documentoCambiato ? 'il documento e\' cambiato' : 'cambia il merito'}. Torna il percorso "${s.origine}".` };
  }
  if (!completo(s, percorsi, mondo)) return { ok: false, motivo: prossimaAzione(s, percorsi, mondo) };
  return { ok: true, versione: versione(mondo) };
}

function prossimaAzione(s, percorsi, mondo) {
  if (s.rigorosa && s.verificata !== versione(mondo)) return "Istruttoria indipendente incompleta o sospesa. Nessuna consegna automatica. Verifica esito.json.";
  if (s.attesi.length) return `L'utente ha citato file non registrati: ${s.attesi.join(', ')}. Registrali con "documento <file>" o "allegato <file>", oppure dichiara "documento --nessuno <motivo>".`;
  const ko = bocciati(s, percorsi, mondo);
  if (riservabile(s, percorsi, mondo)) return `Le verifiche non hanno approvato piu' versioni (${Object.keys(aperte(s, percorsi, mondo)).join(', ')}). Se basta un taglio fallo e rilancia una volta; altrimenti esegui "consegna --con-riserve" e riporta le riserve nelle prime righe. Non fermarti ad aspettare l'utente.`;
  if (ko.length) return `Bozza bocciata da: ${ko.map((x) => x.id).join(', ')}. Correggi la bozza e rilancia, oppure fermati con "attendi <domanda>" e lascia decidere l'utente.`;
  const inCorso = passi(s, percorsi).filter((x) => alLavoro(s, x.id, chiave(x, mondo)));
  const ora = lanciabili(s, percorsi, mondo).filter((x) => !inCorso.includes(x));
  if (!ora.length && inCorso.length) return `Attendi gli esperti al lavoro su: ${inCorso.map((x) => x.id).join(', ')}.`;
  if (!ora.length && !mondo.bozza) return 'Scrivi in 05-bozza.md il testo da consegnare (tu, oppure l\'agente bettercallclaude-italia:italian-legal-drafter); poi si verifica.';
  if (ora.length) {
    return `Passi da fare ora: ${ora.map((x) => (x.tipo === 'motore' ? `${x.id} (comando "confronta")` : `${x.id} (agente bettercallclaude-italia:${x.agenti[0]})`)).join('; ')}.`;
  }
  if (completo(s, percorsi, mondo)) return 'Tutti i passi sono superati: esegui "consegna".';
  return 'Controlla "stato": un passo attende quello che lo precede.';
}

module.exports = {
  LIMITI, passi, riservabile, iniziale, applica, chiave, versione, completo, consegnaValida, lanciabili, bocciati, superato, aperte,
  decidiAgente, decidiStop, decidiConsegna, prossimaAzione, limiteLanci, esitoDi,
};
