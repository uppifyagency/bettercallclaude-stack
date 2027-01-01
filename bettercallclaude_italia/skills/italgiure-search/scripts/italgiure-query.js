#!/usr/bin/env node
/**
 * Costruzione della query Solr di ItalGiure e mappatura della risposta.
 *
 * Puro di proposito: questo script NON fa richieste di rete. La gamba di rete
 * è `curl`, eseguita da cassazione.sh o dalla skill.
 *
 * Divergenza dal server `cassazione`: qui il client è PIÙ preciso del
 * server. Il server non può osservare la semantica del proprio
 * buildSolrQuery (dall'infrastruttura di datacenter italgiure.giustizia.it la
 * fonte scarta la connessione), quindi la sua ricerca per estremi non è mai
 * stata verificabile: qui la ricerca per estremi è implementata con clausole
 * fielded `numdec`/`anno`, ed è il canale che funziona.
 *
 * Uso:
 *   node italgiure-query.js build --query "responsabilita medica" \
 *        [--materia civile|penale] [--anno 2024] [--tipo sentenza|ordinanza|decreto]
 *   node italgiure-query.js format      # legge il JSON Solr da stdin
 */

'use strict';

const ITALGIURE_BASE = 'https://www.italgiure.giustizia.it/sncass';

// Valori ammessi dai filtri: un valore fuori elenco deve fallire, non
// allargare la ricerca in silenzio.
const MATERIA_VALUES = ['civile', 'penale'];
const TIPO_VALUES = ['sentenza', 'ordinanza', 'decreto'];

// --- Riconoscimento della citazione di una DECISIONE ------------------------
//
// La ricerca per estremi vale solo per le decisioni. Un atto normativo ha un
// numero e un anno come una decisione, ma non un `numdec`: cercarlo per
// estremi restituirebbe una sentenza con lo stesso numero e l'anno giusto —
// un falso positivo che il modello non distinguerebbe. Ogni input che porta
// un marcatore legislativo resta quindi testo libero.
const LEGISLATIVE_RE =
  /\b(?:d\.?\s*l\.?\s*g\.?\s*s\.?|d\.?\s*l\.|\bl\.|legge|legisl\.|decret\w*|dlg|art\.|d\.)/i;

// Marcatori che possono precedere la citazione e vanno tolti: la corte, il
// qualificativo di materia, la sezione e il tipo di provvedimento. Sono
// ammessi in qualsiasi ordine e separati da virgole, come li scrive un
// avvocato: "Cass. civ., sez. III, n. 12345/2019". Sono alternative esatte:
// se il testo che segue non è la forma numero+anno, l'input resta testo
// libero.
const LEADING_MARKER_RE =
  /^(?:corte\s+di\s+cassazione|cassazione\b|cass\.|cass\b|civ\.|pen\.|civile\b|penale\b|ss\.?\s*uu\.?|sezione(?:\s+[a-z0-9]+)?|sez\.?\s*(?:[ivxlcdm]+|\d+)|sentenza\b|ordinanza\b|decisione\b)\s*,?\s*/i;
// Punteggiatura finale della citazione: "Cass. n. 577/2008." è la stessa
// citazione di "Cass. n. 577/2008".
const TRAILING_PUNCTUATION_RE = /[\s.,;:]+$/;

// Forma con marcatore esplicito: "n." (o "n°", o "numero") dichiara il numero
// della decisione. Accetta da una a sei cifre: il marcatore rende esplicita
// l'intenzione.
const MARKED_CITATION_RE = /^n(?:umero)?(?:\.|°)?\s*(\d{1,6})\s*(?:\/|del|dell['’])\s*(\d{4})$/i;
// Forma senza marcatori ("577/2008", "577 del 2008"): il numero deve avere al
//meno tre cifre. Con una o due cifre l'input è una data ("10/2024" =
// ottobre 2024), non un numero di decisione.
const PLAIN_CITATION_RE = /^(\d{3,6})\s*(?:\/|del|dell['’])\s*(\d{4})$/;

/** Un oggetto JSON (non un array, non null). */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Riconosce un input in forma di citazione di una DECISIONE.
 *
 * Il riconoscimento è deliberatamente stretto: tolto un eventuale marcatore
 * in testa (corte, materia, sezione, tipo di provvedimento), il resto deve
 * essere la forma numero+anno e nient'altro. Qualunque altro testo tiene
 * l'input a testo libero: una frase che contiene per caso "n. 123/2020" non
 * è una citazione e non deve diventare una ricerca per estremi (perderesti
 * gli altri termini e il resto della frase).
 *
 * Restituisce null se l'input non è una citazione di decisione — anche se
 * contiene un numero e un anno. In quel caso l'input resta testo libero.
 */
function parseCitation(raw) {
  // Una citazione normativa non è una decisione: esce subito.
  if (LEGISLATIVE_RE.test(raw)) return null;

  let resto = raw.trim();
  // I marcatori si tolgono in testa, uno per volta: possono comparire in
  // qualsiasi ordine ("Cass. civ., sez. III, n. …").
  for (;;) {
    const marker = resto.match(LEADING_MARKER_RE);
    if (!marker) break;
    resto = resto.slice(marker[0].length);
  }
  resto = resto.trim().replace(TRAILING_PUNCTUATION_RE, '');

  const m = MARKED_CITATION_RE.exec(resto) || PLAIN_CITATION_RE.exec(resto);
  if (!m) return null;
  return { numero: m[1], anno: m[2] };
}

/** L'indice salva i numeri con almeno cinque cifre: "577" si trova solo come "00577". */
function numeroIndice(numero) {
  return String(Number(numero)).padStart(5, '0');
}

/**
 * Query per la ricerca nel testo integrale: le parole vanno tutte presenti,
 * le espressioni fra virgolette restano unite.
 */
function buildTestoIntegrale(opts) {
  if (/[*?]/.test(String(opts.query || ''))) throw new Error('* e ? non valgono come caratteri jolly: scrivi la parola intera');
  const pezzi = String(opts.query || '').match(/"[^"]+"|[^\s"]+/g) || [];
  const termini = pezzi.filter(function (x) { return !/^(?:and|or|not)$/i.test(x); }).map(function (x) {
    return x[0] === '"' ? x : x.replace(/([+\-!(){}[\]^~*?:\\/])/g, '\\$1');
  });
  if (!termini.length) throw new Error('indica i termini da cercare');
  const filtri = [];
  if (opts.sezione) {
    if (!/^(?:[1-7]|L|U|F)$/i.test(opts.sezione)) throw new Error('sezione non valida: 1-7, L (lavoro), U (unite), F (feriale)');
    filtri.push('szdec:"' + String(opts.sezione).toUpperCase() + '"');
  }
  const q = 'ocr:(' + termini.join(' AND ') + ')';
  return [buildSolrQuery({ query: q, materia: opts.materia, anno: Number(opts.anno) || 0, tipo: opts.tipo })].concat(filtri).join(' AND ');
}

/**
 * Query che recupera una decisione per estremi. L'indice usa l'anno di deposito;
 * in penale si cita spesso la data di udienza, quindi con una data si cerca per data.
 */
function buildLettura(opts) {
  const q = String(opts.query || '').trim();
  if (!opts.materia) throw new Error('indica --materia civile o penale: lo stesso numero esiste in entrambe');
  const n = /^(?:.*\bn\.?\s*)?(\d{1,6})(?=\s*(?:\/|del\b|,?\s*dep))/i.exec(q);
  const deposito = /\bdep(?:\.|ositat\w*)?\s*(?:il\s+)?(?:\d{1,2}[/.]\d{1,2}[/.])?(\d{4})/i.exec(q);
  const data = /\bdel\s+(\d{1,2})[/.](\d{1,2})[/.](\d{4})/i.exec(q);
  const anno = /(?:\/|\bdel\s+)\s*(\d{4})\b/.exec(q);
  if (!n || !(deposito || data || anno) || /\b(?:legge|d\.?\s?lgs|d\.?\s?l\.|art\.|decreto)/i.test(q)) throw new Error('indica numero e anno di deposito della decisione, per esempio 3734/2024, oppure n. 3734 del 23/11/2023');
  const quando = deposito ? 'anno:"' + deposito[1] + '"' : data ? 'datdec:"' + data[3] + data[2].padStart(2, '0') + data[1].padStart(2, '0') + '"' : 'anno:"' + anno[1] + '"';
  return buildSolrQuery({ query: 'numdec:"' + numeroIndice(n[1]) + '" AND ' + quando, materia: opts.materia });
}

const pulisci = function (t) { return String(t).replace(/<\/?em>/g, '').replace(/\s+/g, ' ').trim(); };

/** Estremi e passaggi del testo in cui compaiono i termini cercati. */
function formatEstratti(payload) {
  const r = formatResponse(payload);
  const h = payload.highlighting || {};
  const righe = r.massime.map(function (m) {
    const brani = ((h[m.id] || {}).ocr || []).map(function (b) { return '  > ' + pulisci(b); });
    return ['- ' + (m.id.indexOf('snpen') === 0 ? 'Cass. pen., ' : 'Cass. civ., ') + m.estremi + ' (decisa il ' + m.dataDecisione + ')'].concat(brani).join('\n');
  });
  return 'Decisioni trovate: ' + r.totale + ', mostrate ' + righe.length + '. Fonte: ItalGiure (SentenzeWeb), testi integrali dal 2022.\n' +
    (r.totale === 0 ? 'Nessuna decisione contiene tutti i termini: togline uno o usa un\'espressione piu\' breve.\n' : '') + righe.join('\n');
}

/** Testo della decisione: di norma dalla motivazione in diritto in poi. */
function formatTesto(payload, tutto) {
  const r = formatResponse(payload);
  if (!r.totale) return 'NON TROVATA nell\'indice pubblico (copre le decisioni depositate dal 2022). Non significa che non esista: controlla numero, anno di deposito e materia.';
  return payload.response.docs.map(function (d, i) {
    const t = (Array.isArray(d.ocr) ? d.ocr.join(' ') : String(d.ocr || '')).replace(/[ \t]+/g, ' ');
    // solo titoli in maiuscolo: "considerato che" a meta' frase taglierebbe via le ragioni
    const m = tutto ? null : /(?:CONSIDERATO\s+IN\s+DIRITTO|RAGIONI\s+(?:IN\s+DIRITTO\s+)?DELLA\s+DECISIONE|MOTIVI\s+DELLA\s+DECISIONE)/.exec(t);
    return [r.massime[i].estremi + ' (decisa il ' + r.massime[i].dataDecisione + ')',
      m ? '[parte in fatto omessa: --tutto per leggerla]\n' + t.slice(m.index) : t,
      Array.isArray(d.ocrdis) ? 'DISPOSITIVO: ' + d.ocrdis.join(' ') : ''].join('\n');
  }).join('\n\n');
}

/**
 * Costruisce il parametro `q` della query Solr.
 *
 * Se la query contiene già sintassi Solr viene usata così. Altrimenti:
 * un input in forma di citazione ("Cass. n. 577/2008") diventa una ricerca
 * per estremi con clausole fielded `numdec`/`anno`; tutto il resto è testo
 * libero con prossimità implicita.
 *
 * `materia` e `tipo` sono validati contro i rispettivi elenchi: un valore
 * sconosciuto fa fallire la costruzione invece di produrre una ricerca
 * più larga del richiesto. Se il filtro è assente non viene emessa alcuna
 * clausola.
 */
function buildSolrQuery(opts) {
  const input = opts || {};
  const raw = typeof input.query === 'string' ? input.query.trim() : '';
  if (!raw) {
    throw new Error('buildSolrQuery: la query non può essere vuota');
  }

  const clauses = [];

  const sintassiSolr =
    raw.startsWith('(') || raw.includes(':') || raw.includes('~') ||
    raw.includes('AND') || raw.includes('OR');
  // La sintassi Solr ha la precedenza: se il testo è già una query, la
  // riconoscimento della citazione non deve toccarla.
  const citazione = sintassiSolr ? null : parseCitation(raw);

  if (sintassiSolr) {
    clauses.push(raw);
  } else if (citazione) {
    clauses.push('numdec:"' + numeroIndice(citazione.numero) + '"');
    clauses.push('anno:"' + citazione.anno + '"');
  } else {
    const escaped = raw.replace(/([+\-!(){}[\]^"~*?:\\/])/g, '\\$1');
    clauses.push('(' + escaped + ')');
  }

  if (input.materia) {
    if (MATERIA_VALUES.indexOf(input.materia) === -1) {
      throw new Error(
        'buildSolrQuery: materia non valida "' + input.materia +
        '" (valori ammessi: ' + MATERIA_VALUES.join(', ') + ')'
      );
    }
    clauses.push('kind:"' + (input.materia === 'civile' ? 'snciv' : 'snpen') + '"');
  }

  if (input.anno && input.anno > 0) {
    if (citazione) {
      if (String(input.anno) !== citazione.anno) {
        throw new Error(
          'buildSolrQuery: il filtro --anno ' + input.anno +
          ' è in conflitto con l\'anno ' + citazione.anno + ' della citazione'
        );
      }
      // L\'anno è già nella clausola della citazione: non duplicarlo.
    } else {
      clauses.push('anno:"' + input.anno + '"');
    }
  }

  if (input.tipo) {
    const tipoMin = String(input.tipo).toLowerCase();
    if (TIPO_VALUES.indexOf(tipoMin) === -1) {
      throw new Error(
        'buildSolrQuery: tipo non valido "' + input.tipo +
        '" (valori ammessi: ' + TIPO_VALUES.join(', ') + ')'
      );
    }
    const tipo = tipoMin.charAt(0).toUpperCase() + tipoMin.slice(1);
    clauses.push('tipoprov:"' + tipo + '"');
  }

  return clauses.join(' AND ');
}

/**
 * Mappa la risposta Solr nella forma standard del plugin, identica a quella
 * di cassazione_search_massime.
 *
 * Fallisce esplicitamente quando il payload non è una risposta Solr valida:
 * `response` deve essere un oggetto, `response.docs` un array e
 * `response.numFound` un numero. Un errore di trasporto o un corpo non JSON
 * non è una ricerca senza risultati: restituire `totale: 0` farebbe credere
 * all'avvocato che quei precedenti non esistano.
 */
function formatResponse(payload) {
  if (!isPlainObject(payload)) {
    throw new Error(invalidPayloadMessage(payload, 'il payload non è un oggetto JSON'));
  }

  const response = payload.response;
  if (!isPlainObject(response)) {
    throw new Error(invalidPayloadMessage(payload, 'manca l\'oggetto "response"'));
  }
  if (!Array.isArray(response.docs)) {
    throw new Error(invalidPayloadMessage(payload, '"response.docs" non è un array'));
  }
  if (typeof response.numFound !== 'number' || !Number.isFinite(response.numFound)) {
    throw new Error(invalidPayloadMessage(payload, '"response.numFound" non è un numero'));
  }

  const docs = response.docs;
  const totale = response.numFound;

  const massime = docs.map(function (doc) {
    const d = doc || {};
    const estremi =
      d.numdec && d.anno && d.szdec
        ? 'Sez. ' + d.szdec + ' ' + (d.tipoprov || 'Provvedimento') + ' n. ' + d.numdec + ' del ' + d.anno
        : String(d.id || '');

    let urlPdf;
    if (Array.isArray(d.filename) && d.filename.length && d.filename[0]) {
      const clean = String(d.filename[0]).replace(/^\.\//, '');
      urlPdf = ITALGIURE_BASE + '/' + clean;
    }

    const out = {
      id: String(d.id || ''),
      estremi: estremi,
      sezione: d.szdec || '',
      tipo: d.tipoprov || '',
      dataDecisione: d.datdec || '',
    };

    if (Array.isArray(d.datdep) && d.datdep.length) {
      out.dataDeposito = d.datdep[0];
    }
    if (urlPdf) {
      out.urlPdf = urlPdf;
    }

    return out;
  });

  return { totale: totale, massime: massime };
}

/**
 * Messaggio di errore per un payload che non è una risposta Solr valida.
 * Include il campo `error` del payload, quando c'è: è l'unica indicazione
 * utile su cosa abbia risposto il server.
 */
function invalidPayloadMessage(payload, dettaglio) {
  let errore;
  if (isPlainObject(payload)) {
    if (payload.error !== undefined) {
      errore = payload.error;
    } else if (isPlainObject(payload.response) && payload.response.error !== undefined) {
      errore = payload.response.error;
    }
  }
  const dettaglioErrore = errore === undefined
    ? ''
    : ' (campo "error" del payload: ' + JSON.stringify(errore) + ')';
  return 'formatResponse: risposta Solr non valida — la ricerca è FALLITA, non vuota (' +
    dettaglio + ')' + dettaglioErrore;
}

/**
 * Parsing degli argomenti della CLI.
 * build: --query (obbligatorio), --materia, --anno, --tipo
 */
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tutto') continue;
    if (['--query', '--materia', '--anno', '--tipo', '--sezione'].indexOf(a) === -1) throw new Error('argomento non riconosciuto: ' + a + '. I termini vanno in un solo argomento fra apici, le opzioni si scrivono "--anno 2025"');
    if (argv[i + 1] === undefined) throw new Error(a + ' vuole un valore');
    if (a === '--anno' && !/^\d{4}$/.test(argv[i + 1])) throw new Error('anno non valido: ' + argv[i + 1]);
    if (a === '--query') out.query = argv[++i];
    else if (a === '--materia') out.materia = argv[++i];
    else if (a === '--anno') out.anno = Number(argv[++i]);
    else if (a === '--tipo') out.tipo = argv[++i];
    else if (a === '--sezione') out.sezione = argv[++i];
  }
  return out;
}

function readStdin() {
  return new Promise(function (resolve, reject) {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', function (chunk) { data += chunk; });
    process.stdin.on('end', function () { resolve(data); });
    process.stdin.on('error', reject);
  });
}

async function main() {
  const mode = process.argv[2];

  if (mode === 'build') {
    const q = buildSolrQuery(parseArgs(process.argv.slice(3)));
    process.stdout.write(q + '\n');
    return;
  }

  if (mode === 'build-testo' || mode === 'build-lettura') {
    const o = parseArgs(process.argv.slice(3));
    process.stdout.write((mode === 'build-testo' ? buildTestoIntegrale(o) : buildLettura(o)) + '\n');
    return;
  }

  if (mode === 'format' || mode === 'estratti' || mode === 'testo') {
    const raw = await readStdin();
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch (e) {
      throw new Error('format: lo stdin non contiene JSON valido — la ricerca è FALLITA, non vuota: ' + e.message);
    }
    if (mode === 'testo' && payload.response && payload.response.numFound === 0) process.exitCode = 3; // non letta: non vale come fonte aperta
    process.stdout.write((mode === 'format' ? JSON.stringify(formatResponse(payload), null, 2)
      : mode === 'estratti' ? formatEstratti(payload) : formatTesto(payload, process.argv.includes('--tutto'))) + '\n');
    return;
  }

  throw new Error('uso: italgiure-query.js build [--query Q] [--materia M] [--anno A] [--tipo T] | format');
}

if (require.main === module) {
  main().catch(function (err) {
    console.error('[' + (err && err.message ? err.message : err) + ']');
    process.exit(1);
  });
}

module.exports = {
  buildSolrQuery: buildSolrQuery,
  buildTestoIntegrale: buildTestoIntegrale,
  buildLettura: buildLettura,
  formatEstratti: formatEstratti,
  formatTesto: formatTesto,
  formatResponse: formatResponse,
  parseArgs: parseArgs,
  ITALGIURE_BASE: ITALGIURE_BASE,
};
