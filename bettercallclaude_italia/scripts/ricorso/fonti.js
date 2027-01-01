'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const I = require('../../skills/italgiure-search/scripts/italgiure-query');
const exec = promisify(execFile);

// La ricerca remota riceve solo termini da un vocabolario chiuso, mai la frase del fascicolo.
const lessico = new Set((
  'accertamento accise acquisto amministratore annullamento appalto appello arresto assicurazione ' +
  'associazione autorizzazione bancarotta banca beni cautelare competenza concorso condanna ' +
  'condominio confisca contratto continuazione conto convalida corrente credito danno delibera ' +
  'deposito detenzione dichiarazione difesa dimissioni disciplinare distanza distanze erogazioni ' +
  'errore esecuzione espropriazione fallimento falso fatto fatture finanziamento garanzia ' +
  'giudicato giudizio illecita imposta impugnazione inammissibilità indennità indizi ingiunzione ' +
  'ingiusta interesse interpretazione interruzione invalidità ipoteca iva lavoro licenziamento ' +
  'liquidazione motivazione mutuo notifica notificazione nullità obbligazione occupazione omissione ' +
  'onere onlus opposizione ordinanza pagamento patrocinio peculato penale pericolo prescrizione ' +
  'prevenzione procedimento processo profitto prova pubblico reato recesso recupero reimpiego ' +
  'responsabilità revoca ricorso rigetto rimborso rinvio riparazione risarcimento riscossione ' +
  'sanzione sentenza sequestro società somministrazione spese stima straordinario stupefacenti ' +
  'tari termine testimonianza titolo tosap tributo truffa usura violazione vizio volontariato ' +
  'concorrenza patto esproprio colpa misura mafiosa riconoscimento atti elettrodotto opposizione ' +
  'cauzionale decadenza imposte compensazione obbligo fatturazione notifiche interesse'
).split(' '));
const codici = {
  cc: 'regio.decreto:1942-03-16;262:2', cpc: 'regio.decreto:1940-10-28;1443:1',
  cp: 'regio.decreto:1930-10-19;1398:1', cpp: 'decreto.del.presidente.della.repubblica:1988-09-22;447',
};
const pulito = s => s.replace(/\s+/gu, ' ').trim();

function dataValida(al) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(al) || new Date(al).toISOString().slice(0, 10) !== al) throw Error('Data non valida');
  return al.replaceAll('-', '');
}
async function scarica(url, args = []) {
  const { stdout } = await exec('curl', ['-fsSL', '--proto', '=https', '--proto-redir', '=https',
    '--retry', '1', '--max-time', '30', ...args, url], { maxBuffer: 16 * 1024 * 1024, timeout: 70000 });
  return stdout;
}
async function solr(q, al, lettura) {
  const fields = 'id,szdec,tipoprov,datdec,numdec,anno,pd,kind' + (lettura ? ',ocr,ocrdis' : '');
  const raw = await scarica(I.ITALGIURE_BASE + '/isapi/hc.dll/sn.solr/sn-collection/select?app.query',
    ['--data-urlencode', 'q=' + q, '--data-urlencode', 'fq=pd:[* TO ' + dataValida(al) + ']',
      '--data', 'rows=8&wt=json&fl=' + fields + '&sort=score desc']);
  const docs = JSON.parse(raw).response.docs;
  if (docs.some(x => !/^\d{8}$/.test(x.pd) || String(x.pd) > dataValida(al))) throw Error('Data deposito non ammessa');
  return docs;
}
function termini(query) {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(w => lessico.has(w)))].slice(0, 5);
}
async function cerca(query, materia, al) {
  const parole = termini(query);
  while (parole.length >= 2) {
    const testo = parole.join(' ');
    const docs = await solr(I.buildTestoIntegrale({ query: testo, materia }), al, false);
    if (docs.length) return { testo, docs };
    parole.pop();
  }
  return { testo: parole.join(' '), docs: [] };
}
async function apri(r, materia, al) {
  const numero = Number(r.numdec) + '/' + r.anno;
  const docs = await solr(I.buildLettura({ query: numero, materia }), al, true);
  const x = docs.find(d => d.id === r.id && d.kind === (materia === 'civile' ? 'snciv' : 'snpen'));
  if (!x || !x.ocr?.length) throw Error('Decisione non disponibile');
  const testo = pulito([].concat(x.ocr, x.ocrdis || []).join(' '));
  if (testo.length < 500 || testo.length > 42000) throw Error('Testo incompleto o troppo lungo, non citabile');
  return { tipo: 'Cassazione', id: x.id, deposito: x.pd, numero, materia, testo };
}
function articolo(html, numero) {
  const pagina = html.split(/<div class="bodyTesto">/i)[1];
  if (!pagina) throw Error('Nessun testo su Normattiva');
  let profondita = 1, corpo;
  for (const tag of pagina.matchAll(/<\/?div\b[^>]*>/gi)) {
    profondita += tag[0][1] === '/' ? -1 : 1;
    if (!profondita) { corpo = pagina.slice(0, tag.index); break; }
  }
  if (!corpo) throw Error('Testo incompleto');
  const testo = pulito(corpo.replace(/<[^>]*>/g, ' ').replace(/&([AEIOUaeiou])(grave|acute);/g,
    (_, a, accento) => (a + (accento === 'grave' ? '\u0300' : '\u0301')).normalize()).replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)));
  const titolo = testo.match(/^Art\.\s*(\d+(?:\s*-\s*[a-z]+)?)(?![\da-z-])/i);
  if (!titolo || titolo[1].replace(/\s/g, '') !== numero || testo.length < 45 || testo.length > 32000) throw Error('Articolo non riscontrato');
  return testo;
}
function urlNorma({ codice, numero }, al) {
  if (!Object.hasOwn(codici, codice) || !/^\d{1,4}(-bis|-ter|-quater)?$/.test(numero)) throw Error('Estremi non validi');
  dataValida(al);
  // Normattiva usa art16bis nell'URN ma mostra 16-bis nel testo.
  return 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:' + codici[codice] + '~art' + numero.replace('-', '') + '!vig=' + al;
}
async function norma({ codice, numero }, al) {
  const url = urlNorma({ codice, numero }, al);
  return { tipo: 'Normattiva', numero: codice + ' art. ' + numero, url, al, testo: articolo(await scarica(url, ['--compressed']), numero) };
}
async function ricerca(piano, al) {
  const fonti = [], ricerche = [], problemi = [];
  const { materia } = piano;
  for (const q of piano.ricerche.slice(0, 3)) {
    try {
      const { testo, docs } = await cerca(q, materia, al);
      ricerche.push({ testo, risultati: docs.map(d => d.id) });
      for (const d of docs.slice(0, 3)) {
        if (fonti.some(f => f.id === d.id)) continue;
        try { fonti.push(await apri(d, materia, al)); break; }
        catch (err) { problemi.push(d.id + ': ' + err.message); }
      }
    } catch (err) { problemi.push('Ricerca fallita: ' + err.message); }
  }
  for (const n of piano.norme.slice(0, 3)) {
    try { fonti.push(await norma(n, al)); }
    catch (err) { problemi.push(n.codice + ' ' + n.numero + ': ' + err.message); }
  }
  return { al, ricerche, problemi, fonti: fonti.map((f, i) => ({ ...f, chiave: 'F' + (i + 1) })) };
}
module.exports = { ricerca, norma, urlNorma, articolo, termini, lessico, dataValida };
