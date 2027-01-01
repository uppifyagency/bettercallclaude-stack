'use strict';

const fs = require('node:fs');
const path = require('node:path');
const R = require('../regia/registro');
const N = require('../regia/nucleo');
const C = require('./contratti');
const { chiedi, hash, salva } = require('./astra');
const { ricerca, dataValida } = require('./fonti');

const leggi = f => fs.readFileSync(f, 'utf8');
const plugin = (...parti) => path.join(__dirname, '../..', ...parti);
const modo = (...parti) => leggi(plugin('skills', 'modo-avvocato', ...parti));
const ruolo = nome => leggi(plugin('agents', nome + '.md')).split('---').slice(2).join('---');
const separati = ['advocate', 'adversary', 'judicial'];

function contesto(richiesta, atti, piano, raccolta) {
  const motivi = piano.motivi.map((m, i) => ({ ...m, id: i + 1 }));
  return { richiesta, atti, motivi, fonti: raccolta.fonti, data: raccolta.al };
}

function redigi(finale, fascicolo) {
  const righe = ['# Bozza interna per la revisione di un avvocato', 'Non inoltrare al cliente.'];
  function riferimento(id) {
    return 'Riga ' + id + ' — ' + (fascicolo.atti[id - 1]?.testo || 'DA VERIFICARE');
  }
  for (const [i, m] of finale.motivi.entries()) {
    const indice = fascicolo.motivi[i];
    const fonte = fascicolo.fonti.find(f => f.chiave === m.fonte);
    righe.push('## ' + (indice ? indice.parte + ', motivo ' + indice.numero : m.id) + ' — ' + m.esito,
      m.ragione, riferimento(m.riga), 'Obiezione. ' + m.obiezione, riferimento(m.provaContraria),
      fonte ? [fonte.tipo, fonte.materia, fonte.numero, fonte.url, '«' + m.passo + '»'].filter(Boolean).join(' ') : 'Fonte mancante');
    if (m.limite) righe.push('Da risolvere. ' + m.limite);
  }
  return righe.concat('## Prossimo passo', finale.azione).join('\n\n') + '\n';
}

async function esegui(progetto, args, comando) {
  if (![2, 4].includes(args.length) || (args.length === 4 && args[2] !== '--al')) throw Error('ricorso <fascicolo.md> <richiesta.txt> [--al AAAA-MM-GG]');
  const [file, domanda] = args.map(a => path.resolve(progetto, a));
  const al = args[3] || new Date().toISOString().slice(0, 10);
  dataValida(al);
  if (!/\.(md|txt)$/i.test(file) || !/\.(txt|md)$/i.test(domanda)) throw Error('Usa solo Markdown o testo');
  if (R.attiva(progetto)) throw Error('Usa una cartella dedicata senza pratiche attive');
  const richiesta = leggi(domanda).trim();
  const corpo = leggi(file);
  const atti = C.indicizza(corpo);
  if (!richiesta || !atti.length) throw Error('Fascicolo o richiesta vuoti');
  const radice = path.join(progetto, 'bcc-output');
  fs.mkdirSync(radice, { recursive: true, mode: 0o700 });
  const dir = fs.mkdtempSync(path.join(radice, '.analisi-'));
  const inferenza = (nome, istruzioni, dati, schema) => chiedi(dir, nome, istruzioni, dati, schema);
  const piano = await inferenza('ingresso', modo('SKILL.md') + '\n' + C.istruzioni.piano, { richiesta, atti }, C.piano);
  if (piano.percorso === 'fuori ambito' || !piano.motivi.length) throw Error('Richiesta non classificata come ricorso');
  if (leggi(file) !== corpo || leggi(domanda).trim() !== richiesta || R.attiva(progetto)) throw Error('Pratica cambiata durante la lettura');
  comando('apri', [piano.percorso, 'ricorso-' + path.basename(dir).slice(-6).toLowerCase(), '--allegato', file], progetto);
  const cartella = R.attiva(progetto);
  const evento = e => R.scrivi(cartella, e);
  evento({ tipo: 'istruttoria', analisi: path.basename(dir) });
  const documento = R.mondo(cartella).documento;
  if (leggi(R.documenti(cartella)[0]) !== corpo) throw Error('Allegato cambiato');
  const raccolta = await ricerca(piano, al);
  salva(path.join(dir, 'fonti.json'), raccolta);
  const comune = contesto(richiesta, atti, piano, raccolta);
  const regole = modo('principi.md') + '\n' + modo('playbooks', 'impugnazione.md') +
    (piano.percorso === 'accusa' ? '\n' + modo('playbooks', 'accusa.md') : '');
  const cieco = (nome, scheda) => inferenza(nome, ruolo(scheda) + '\n' + regole +
    '\nFase autonoma preliminare, prima del confronto. ' + C.istruzioni.cieco, comune, C.parere);
  // Solo input comuni. La sintesi non viene avviata finché i tre rapporti non sono su disco.
  const viste = await Promise.all(separati.map(nome => cieco(nome, nome)));
  evento({ tipo: 'pareri', documento, impronte: viste.map(hash) });
  const finale = await inferenza('sintesi', ruolo('judicial') + '\n' + regole + '\n' + C.istruzioni.sintesi,
    { ...comune, letture: viste }, C.bozza);
  const testo = redigi(finale, comune);
  const fileBozza = path.join(cartella, '05-bozza.md');
  fs.writeFileSync(fileBozza, testo, { flag: 'wx', mode: 0o600 });
  const mondo = R.mondo(cartella);
  const versione = N.versione(mondo);
  const diverso = viste.some(v => v.motivi.some((m, i) => m.esito !== finale.motivi[i]?.esito));
  const riesame = diverso ? await cieco('riesame', 'judicial') : null;
  const giudizi = {};
  const passi = R.PERCORSI[piano.percorso].passi;
  for (const passo of passi) {
    const tipoAgente = 'bettercallclaude-italia:' + passo.agenti[0];
    const decisione = N.decidiAgente(R.leggiStato(cartella).stato, R.PERCORSI, mondo, tipoAgente);
    if (!decisione.ok || decisione.passo?.id !== passo.id) throw Error('Passo non autorizzato: ' + passo.id);
    evento({ tipo: 'avvio', agente: passo.id, passo: passo.id, tipoAgente, chiave: N.chiave(passo, mondo) });
    const scheda = passo.id === 'citazioni' ? 'citation' : 'adversary';
    const giudizio = await inferenza(passo.id, ruolo(scheda) + '\n' + modo('esperto.md') + '\n' +
      passo.mandato + '\n' + C.istruzioni.verifica, { ...comune, bozza: finale }, C.verifica);
    giudizi[passo.id] = giudizio;
    fs.writeFileSync(path.join(cartella, passo.file), giudizio.motivi.map(m =>
      '## Motivo ' + m.id + ' — ' + m.esito + '\n' + m.rilievo + '\n' + m.prova
    ).concat(giudizio.residui).join('\n\n'), { flag: 'wx', mode: 0o600 });
    const ok = C.completo(giudizio, comune.motivi.length) && !giudizio.residui.length &&
      giudizio.motivi.every(m => m.esito === 'ok' && m.prova.trim());
    evento({ tipo: 'fine', agente: passo.id, passo: passo.id, tipoAgente, esito: ok ? 'ok' : 'nd' });
  }
  const ricevute = fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'fonti.json')
    .map(f => JSON.parse(leggi(path.join(dir, f))));
  if (new Set(ricevute.map(r => r.sessione)).size !== ricevute.length ||
      ricevute.some(r => r.output !== hash(r.valore))) throw Error('Sessioni o verbali non validi');
  const blocchi = C.decidi({ atti, piano, raccolta, viste, finale, giudizi, riesame });
  if (documento !== mondo.documento || N.versione(R.mondo(cartella)) !== versione ||
      leggi(fileBozza) !== testo || leggi(file) !== corpo || leggi(domanda).trim() !== richiesta ||
      R.attiva(progetto) !== cartella || R.leggiStato(cartella).illeggibili) throw Error('Materiale o registro cambiato durante i controlli');
  if (blocchi.length) {
    fs.writeFileSync(path.join(cartella, '00-sospesa.md'), '# Sospesa per revisione umana\n\n' +
      blocchi.map(b => '- ' + b).join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  }
  const esito = { versione, blocchi, stato: blocchi.length ? 'sospesa' : 'revisione avvocato',
    analisi: path.basename(dir), invioCliente: false };
  salva(path.join(cartella, 'esito.json'), esito);
  evento({ tipo: 'verifica-ricorso', versione, ok: !blocchi.length });
  if (blocchi.length) comando('attendi', ['Verifica umana richiesta. Vedi esito.json'], progetto);
  else comando('consegna', [], progetto);
  return { ...esito, cartella };
}
module.exports = { esegui, contesto, redigi };
