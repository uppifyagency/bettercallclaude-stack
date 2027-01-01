#!/usr/bin/env node
'use strict';
/**
 * Regia: guida una pratica lungo i passi obbligatori del suo percorso.
 *
 *   regia.js --progetto <radice> <comando>   ("aiuto" elenca i comandi)
 *   regia.js hook                            legge da stdin l'evento di Claude Code
 *
 * Senza una pratica aperta l'unico hook attivo ricorda l'ingresso (userConfig regia: automatica, su-richiesta, sempre).
 */
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const N = require('./regia/nucleo');
const R = require('./regia/registro');
const C = require('./regia/confronto');

const AIUTO = `Comandi:
  ricorso <fascicolo.md> <richiesta.txt> [--al AAAA-MM-GG]   istruttoria indipendente con Codex, solo uso interno
  apri <percorso> <slug> [--documento <file> (--precedente <file> | --prima-versione)] [--allegato <file>]...
                                           --documento per un testo con versioni da confrontare, --allegato per fascicoli e materiali
  documento <file> [--precedente <file> | --prima-versione ["<motivo>"]]   registra una nuova versione ricevuta
                                           (.docx, .md, .txt; per un altro formato converti e aggiungi --da <originale>)
  allegato <file> [--versione-vecchia]
                                         lettera o materiale che accompagna il documento
  documento --nessuno "<motivo>"           il messaggio non portava documenti nuovi
  confronta                                differenze fra l'ultima versione e la precedente
  chiudi                                   archivia una pratica consegnata
  riprendi <cartella>                      torna a una pratica non conclusa
  percorso <nome>                          cambia playbook sulla stessa pratica, conservando il lavoro
  ritocco                                  solo stile, su una bozza gia' consegnata
  consegna [--con-riserve]                 chiude la pratica se tutti i passi sono superati; con riserve dopo due bocciature
  attendi "<domanda>"                      ferma la pratica in attesa dell'utente
  stato                                    passi fatti, da fare e prossima azione
Gli agenti si lanciano con lo strumento Agent: ricevono da soli file e regole, il loro esito viene registrato alla fine.
Percorsi: ${Object.entries(R.PERCORSI).filter(([, p]) => !p.ritocco).map(([k, p]) => `${k} (${p.quando})`).join('; ')}`;
// riferimenti che nessun contratto usa per le proprie clausole: serve sempre una fonte aperta
const NORMA = new RegExp(['cass\\b', 'cassazione', 'corte\\s+(?:di|d\\W|cost|europea|dei)', 'sentenz', 'ordinanza\\s+(?:n|del)', 'giurisprudenz', 'tribunale\\s+di\\s+\\S+[^.]{0,40}\\d',
  'codice\\s+(?:civil|penal|di\\s+proc|del|della|dei|deont|privacy)', 'cod\\.', 'c\\.\\s?[cp]\\b', 'cost\\.', 'costituzione\\b', 'decret[oi]', 'd\\.?\\s?(?:lgs|l|p\\.?r|m)\\b\\.?\\s*(?:n\\.?\\s*)?\\d',
  'legg[ei]\\s+(?:n\\b|\\d|\\S+\\s+\\d)', 'l\\.\\s*(?:n\\.\\s*)?\\d', 'reg(?:olamento|\\.)\\s*\\(?(?:ue|ce|europeo|\\d)', 'dir(?:ettiva|\\.)\\s*\\(?(?:ue|ce|\\d)', 'statuto\\s+dei\\s+lavoratori', 'gdpr\\b', 'ccnl\\b', 'tu(?:ir|b|f)\\b']
  .map((x) => `\\b${x}`).join('|'), 'i');
const ARTICOLO = /\bartt?\b|\barticol[oi]\b/i; // da soli possono essere clausole del contratto
const NESSUNA_NORMA = /^[\s*_#>`-]*NORME CITATE:\s*[*_`]*\s*NESSUNA\b/im;
const DOCUMENTO = /\.(docx?|pdf|odt|rtf|pages|md|txt)$/i;
const ALLEGATO = /\[(?:file|attached)[^\]]*?([^\\/\]:;"]+\.(?:docx?|pdf|odt|rtf|pages))/gi;
const FONTE = /check_existence|_get_|normattiva|italgiure|WebFetch|eur-lex/i;
const REGOLE_ESPERTO = fs.readFileSync(path.join(__dirname, '../skills/modo-avvocato/esperto.md'), 'utf8').trim();
const CASSAZIONE = path.join(__dirname, '../skills/italgiure-search/scripts/cassazione.sh');
const DAL_SISTEMA = /^\s*<(?:agent-message|task-notification)\b/;

/** Un argomento ignorato e' un documento che nessuno leggera': meglio fermarsi. */
function controllaArgomenti(args, { posizionali, conValore = [], motivo = [], semplici = [], ripetibili = [] }) {
  const visti = new Set(); let liberi = 0;
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (!a.startsWith('--')) { liberi += 1; if (liberi > posizionali) throw new Error(`argomento in piu': "${a}". Per piu' file ripeti l'opzione o il comando`); continue; }
    if (![...conValore, ...motivo, ...semplici].includes(a)) throw new Error(`opzione sconosciuta: ${a}`);
    if (visti.has(a) && !ripetibili.includes(a)) throw new Error(`${a} si usa una volta sola`);
    visti.add(a);
    if (conValore.includes(a)) { if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${a} vuole un valore`); i += 1; } else if (motivo.includes(a) && args[i + 1] && !args[i + 1].startsWith('--')) i += 1;
  }
}
/** Il --da che segue subito un file dice da quale originale e' stato convertito. */
const daDi = (args, i) => (args[i + 2] === '--da' ? args[i + 3] : null);

function apri(args, progetto) {
  const [percorso, slug] = args;
  controllaArgomenti(args, { posizionali: 2, conValore: ['--documento', '--precedente', '--allegato', '--da'], motivo: ['--prima-versione'], ripetibili: ['--allegato', '--da'] });
  const p = R.PERCORSI[percorso];
  if (!p || p.ritocco) throw new Error(`percorso sconosciuto. Scegli fra: ${Object.keys(R.PERCORSI).filter((x) => !R.PERCORSI[x].ritocco).join(', ')}`);
  if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(slug || '')) throw new Error('lo slug usa solo minuscole, cifre e trattini, senza nomi di clienti');
  const doc = opzione(args, '--documento');
  if (p.documento && !doc) throw new Error('questo percorso parte da un documento: aggiungi --documento <file>');
  const prec = opzione(args, '--precedente');
  const allegati = args.flatMap((x, i) => (x === '--allegato' ? [{ file: args[i + 1], da: daDi(args, i) }] : []));
  const daDoc = allegati.length ? daDi(args, args.indexOf('--documento')) || (args.includes('--prima-versione') && daDi(args, args.indexOf('--prima-versione') - 1)) || null : opzione(args, '--da');
  [doc, prec, ...allegati.map((x) => x.file)].filter(Boolean).forEach(leggibile);
  const dichiarazione = doc && !prec ? primaVersione(doc, args, progetto) : null;
  const nome = `${new Date().toISOString().slice(0, 10)}-${slug}`;
  const cartella = path.join(progetto, 'bcc-output', nome);
  const aperta = R.attiva(progetto);
  if (aperta && doc) {
    const { stato: s } = R.leggiStato(aperta);
    const gia = R.documenti(aperta).some((f) => R.impronta(f) === R.impronta(doc));
    if (gia && !N.consegnaValida(s, R.PERCORSI, R.mondo(aperta))) throw new Error(`questo documento e' gia' nella pratica ${path.basename(aperta)}, non conclusa: prosegui li'`);
  }
  if (fs.existsSync(path.join(cartella, '.regia'))) throw new Error(`la pratica ${nome} esiste gia'`);
  fs.mkdirSync(path.join(cartella, '.regia'), { recursive: true });
  fs.mkdirSync(path.join(cartella, 'documenti'), { recursive: true });
  R.scrivi(cartella, { tipo: 'apri', percorso });
  if (doc) deposita(cartella, doc, prec, daDoc, dichiarazione);
  allegati.forEach((x) => allega(cartella, x.file, true, x.da));
  R.imposta(progetto, nome);
  return `Pratica aperta: bcc-output/${nome}`;
}
const candidati = (cartella) => R.documenti(cartella).filter((f) => /^v\d+-/.test(path.basename(f))).reverse().concat(R.bozze(cartella));
/** Fra piu' candidati la versione precedente e' quella che condivide piu' parole, non una lettera di accompagnamento. */
function piuSimile(file, scelte, soglia = 0.3) {
  const conta = (f) => { const c = new Map(); try { C.leggi(f).paragrafi.flatMap(C.parole).forEach((w) => c.set(w, (c.get(w) || 0) + 1)); } catch { /* illeggibile */ } return c; };
  const somma = (c) => [...c.values()].reduce((x, y) => x + y, 0);
  const a = conta(file);
  let scelto = null; let migliore = soglia; // sotto un terzo delle parole in comune non e' lo stesso documento
  for (const f of scelte) {
    const b = conta(f);
    let comuni = 0; a.forEach((n, w) => { comuni += Math.min(n, b.get(w) || 0); });
    const quota = comuni / Math.max(1, somma(a), somma(b));
    if (quota > migliore) { migliore = quota; scelto = f; }
  }
  return scelto;
}
/** "Non esiste una versione precedente" va dichiarato, e se un file somiglia serve un motivo che arriva all'utente. */
function primaVersione(doc, args, progetto) {
  const i = args.indexOf('--prima-versione');
  const altre = R.pratiche(progetto).flatMap((c) => [...R.documenti(c), ...R.bozze(c)]);
  const uguale = R.impronta(doc);
  const simile = piuSimile(doc, [...fileDelProgetto(progetto), ...altre].filter((f) => R.impronta(f) !== uguale), 0.6);
  if (i < 0) throw new Error(`indica la versione precedente con --precedente <file>${simile ? ` (somiglia a "${simile}")` : ''}, oppure --prima-versione se non ne esiste nessuna`);
  const motivo = args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
  if (simile && !motivo) throw new Error(`"${simile}" somiglia molto a questo documento: usalo con --precedente. Se non e' una versione precedente scrivi --prima-versione "<motivo>": sara' riportato all'utente`);
  return simile ? `${nomeDi(doc)} trattato come prima versione benche' somigli a ${nomeDi(simile)}: ${motivo}` : `${nomeDi(doc)}: nessuna versione precedente con cui confrontarlo`;
}
/** Un file che il motore non sa leggere non entra nella pratica: resterebbe senza confronto. */
function leggibile(f) {
  esiste(f);
  try { C.leggi(f); } catch (err) { throw new Error(`${path.basename(f)}: ${err.message}. Converti il file e registra quello convertito con --da "${path.basename(f)}"`); }
}
function esiste(f) { if (!fs.existsSync(f)) throw new Error(`file non trovato: ${f}`); }
function opzione(args, nome) {
  const i = args.indexOf(nome);
  if (i < 0) return null;
  if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${nome} vuole un valore`);
  return args[i + 1];
}
/** Copia il documento nella pratica e annota con cosa va confrontato. */
function deposita(cartella, file, precedente, da, dichiarazione) {
  const versioni = registrati(cartella).filter((e) => e.file);
  const n = String(versioni.length + 1).padStart(2, '0');
  const scelta = precedente || piuSimile(file, candidati(cartella));
  // se la piu' simile non e' l'ultima versione ricevuta di quel documento si confronta con entrambe: potrebbero averne rimandata una vecchia
  const ultima = versioni.map((e) => path.join(cartella, 'documenti', e.file)).reverse().find((f) => piuSimile(file, [f]));
  const prima = [...new Set([scelta, ultima].filter(Boolean))].map((f, i) => {
    const copia = `prima-di-v${n}-${i}${path.extname(f)}`;
    fs.copyFileSync(f, path.join(cartella, '.regia', copia));
    return { copia, nome: path.basename(f) };
  });
  const dest = path.join(cartella, 'documenti', `v${n}-${path.basename(file)}`);
  fs.copyFileSync(file, dest);
  testoLeggibile(cartella, dest);
  R.scrivi(cartella, { tipo: 'documento', ...provenienza(file, da), file: path.basename(dest), prima, ...(dichiarazione ? { dichiarazione } : {}) });
}
const nomeDi = (f) => path.basename(f).normalize('NFC');
/** Nome del file e, se e' una conversione, nome e impronta dell'originale. */
function provenienza(file, da) {
  return { nome: nomeDi(file), ...(da ? { da: nomeDi(da), ...(fs.existsSync(da) ? { improntaDa: R.impronta(da) } : {}) } : {}) };
}
/** Lettere e materiali che accompagnano il documento: si leggono, non si confrontano. */
function allega(cartella, file, vecchia, da) {
  leggibile(file);
  if (!vecchia && piuSimile(file, candidati(cartella), 0.6)) {
    throw new Error('somiglia a una versione del documento: registralo con "documento". Se e\' piu\' vecchia di quelle registrate aggiungi --versione-vecchia');
  }
  const n = R.documenti(cartella).filter((f) => path.basename(f).startsWith('allegato-')).length + 1;
  const dest = path.join(cartella, 'documenti', `allegato-${String(n).padStart(2, '0')}-${path.basename(file)}`);
  fs.copyFileSync(file, dest);
  testoLeggibile(cartella, dest);
  R.scrivi(cartella, { tipo: 'documento', ...provenienza(file, da), allegato: path.basename(dest) });
}
/** Versione in testo: gli esperti la aprono con Read, senza conversioni da shell. */
function testoLeggibile(cartella, dest) {
  try {
    const l = C.leggi(dest);
    fs.mkdirSync(path.join(cartella, 'testo'), { recursive: true });
    fs.writeFileSync(testoDi(cartella, dest), `${l.paragrafi.join('\n\n')}\n${l.barrati.length ? `\nTESTO BARRATO:\n${l.barrati.join('\n')}\n` : ''}`);
  } catch { /* bozza in un formato non leggibile: il giudice la apre da solo */ }
}
const testoDi = (cartella, doc) => path.join(cartella, 'testo', `${path.basename(doc)}.md`);
const registrati = (cartella) => R.eventi(cartella).lista.filter((e) => e.tipo === 'documento' && (e.file || e.allegato));
/** Confronta ogni versione registrata con la sua precedente, non solo l'ultima. */
function confronta(cartella, s, m) {
  const passo = N.passi(s, R.PERCORSI).find((x) => x.tipo === 'motore');
  if (!passo) return 'Nessun testo con versioni da confrontare: registralo con "documento".';
  const noti = registrati(cartella);
  const estranei = R.documenti(cartella).map((f) => path.basename(f)).filter((f) => !noti.some((e) => e.file === f || e.allegato === f));
  if (estranei.length) throw new Error(`file aggiunti a mano in documenti/: ${estranei.join(', ')}. Spostali fuori e registrali con "documento"`);
  const testo = noti.filter((e) => e.file).reverse().map((e) => {
    const dopo = path.join(cartella, 'documenti', e.file);
    if (!e.prima.length) return `# ${e.file}\n\nPrima versione dichiarata: nulla con cui confrontarla.\n${C.leggi(dopo).avvisi.map((x) => `- Attenzione: ${x}\n`).join('')}`;
    return e.prima.map((p) => C.rapporto(p.nome, e.nome, C.confronta(path.join(cartella, '.regia', p.copia), dopo))).join('\n');
  }).join('\n');
  fs.writeFileSync(path.join(cartella, passo.file), testo);
  R.scrivi(cartella, { tipo: 'motore', passo: passo.id, chiave: N.chiave(passo, m), esito: 'ok' });
  return testo.length > 20000 ? `${testo.slice(0, 20000)}\n[...] Il rapporto continua in ${path.join(cartella, passo.file)}: leggilo tutto con Read.` : testo;
}
const testoBozze = (files) => files.flatMap((f) => { const l = C.leggi(f); return [...l.paragrafi, ...l.barrati]; });
const cartellaBase = (cartella) => path.join(cartella, '.regia', 'consegnata');
function consegna(cartella, s, m) {
  const p = R.PERCORSI[s.percorso];
  let controlli = {};
  let dettaglio = '';
  if (p.ritocco) {
    const base = fs.readdirSync(cartellaBase(cartella)).sort().map((f) => path.join(cartellaBase(cartella), f));
    const merito = C.differenzeTesti(testoBozze(base), testoBozze(R.bozze(cartella))).filter(C.toccaMerito);
    dettaglio = merito.map((x) => `\n- tolto "${x.tolto.join(' ')}", aggiunto "${x.aggiunto.join(' ')}"`).join('');
    controlli = {
      cambiaMerito: merito.length > 0,
      documentoCambiato: s.base.documento !== m.documento,
    };
  }
  const d = N.decidiConsegna(s, R.PERCORSI, m, controlli);
  if (d.promuovi) R.scrivi(cartella, { tipo: 'cambia-percorso', percorso: d.promuovi });
  if (!d.ok) throw new Error(`${d.motivo}${d.promuovi && dettaglio ? `\nDifferenze che toccano il merito:${dettaglio}\nSe erano involontarie ripristina il testo consegnato e ripeti "ritocco"; altrimenti rifai le verifiche.` : ''}`);
  const { dichiarazioni } = R.leggiStato(cartella);
  const riserve = p.ritocco ? s.riserve : N.passi(s, R.PERCORSI).filter((x) => N.esitoDi(s, x, m) !== 'ok').map((x) => x.id);
  R.scrivi(cartella, { tipo: 'consegna', versione: d.versione, riserve });
  if (p.ritocco) {
    const origine = { ...s, percorso: s.origine };
    R.scrivi(cartella, { tipo: 'eredita', base: m, passi: N.passi(origine, R.PERCORSI).map((x) => ({ passo: x.id, da: N.chiave(x, s.base), a: N.chiave(x, m) })).filter((x) => x.da !== x.a && (s.ricevute[x.passo] || {})[x.da]) });
  }
  fs.rmSync(cartellaBase(cartella), { recursive: true, force: true });
  fs.mkdirSync(cartellaBase(cartella));
  R.bozze(cartella).forEach((f) => fs.copyFileSync(f, path.join(cartellaBase(cartella), path.basename(f))));
  const dove = (id) => (N.passi(s, R.PERCORSI).find((x) => x.id === id) || {}).file;
  return `${riserve.length ? `Consegna CON RISERVA su: ${riserve.map((x) => (dove(x) ? `${x} (${dove(x)})` : x)).join(', ')}. Nelle prime righe della risposta scrivi che cosa non e' stato approvato e perche'. Non presentare il risultato come verificato.` : 'Consegna valida.'}${dichiarazioni.length ? `\nRiporta all'utente: ${dichiarazioni.join('; ')}.` : ''}`;
}
function nonConcluse(cartella) {
  const progetto = path.dirname(path.dirname(cartella));
  return R.pratiche(progetto).filter((c) => c !== cartella).filter((c) => {
    try { const x = R.leggiStato(c); return !x.abbandonata && !N.consegnaValida(x.stato, R.PERCORSI, R.mondo(c)); } catch { return true; }
  }).map((c) => path.basename(c));
}
function stato(cartella, s, m) {
  const altre = nonConcluse(cartella);
  const righe = N.passi(s, R.PERCORSI).map((x) => `- ${x.id}: ${N.esitoDi(s, x, m) || (Object.keys(s.ricevute[x.id] || {}).length ? 'superato da una modifica, da rifare' : 'da fare')}`);
  return [`Pratica ${path.basename(cartella)}, percorso ${s.percorso}`, ...righe,
    ...(altre.length ? [`Altre pratiche non concluse: ${altre.join(', ')} (comando "riprendi")`] : []),
    ...(R.documenti(cartella).length ? [`Testi da leggere con Read: ${R.documenti(cartella).map((d) => testoDi(cartella, d)).filter((f) => fs.existsSync(f)).join(', ')}`] : []),
    N.consegnaValida(s, R.PERCORSI, m) ? 'Consegna valida per i file attuali.' : `Prossimo: ${N.prossimaAzione(s, R.PERCORSI, m)}`].join('\n');
}

const trova = (progetto, scritto, nome = scritto && path.basename(scritto)) => (nome ? R.cartellaDi(progetto, nome) || R.pratiche(progetto).find((c) => path.basename(c).endsWith(`-${nome}`)) : null);
function comando(nome, args, progetto) {
  if (nome === 'aiuto' || nome === '--help') return AIUTO;
  if (nome === 'apri') { const x = apri(args, progetto); segnaTurno(progetto, null, true); return `${x}\n${comando('stato', [], progetto)}`; }
  if (nome === 'fuori') { if (!args.join(' ').trim()) throw new Error('serve un motivo'); segnaTurno(progetto, null, true); return 'Registrato: messaggio senza lavoro legale.'; }
  if (nome === 'riprendi') {
    const scelta = trova(progetto, args[0]);
    if (!scelta) throw new Error(`pratica non trovata: ${args[0]}`);
    R.scrivi(scelta, { tipo: 'ripresa' });
    R.imposta(progetto, path.basename(scelta));
    return comando('stato', [], progetto);
  }
  const cartella = R.attiva(progetto);
  if (!cartella) throw new Error(`nessuna pratica aperta in ${progetto}: usa "apri"${R.pratiche(progetto).length ? `, oppure "riprendi" con una di queste: ${R.pratiche(progetto).map((c) => path.basename(c)).join(', ')}` : ''}`);
  const { stato: s, illeggibili } = R.leggiStato(cartella);
  const m = R.mondo(cartella);
  if (illeggibili) process.stderr.write(`Attenzione: ${illeggibili} righe del registro illeggibili, ignorate.\n`);
  switch (nome) {
    case 'stato': return stato(cartella, s, m);
    case 'documento':
      if (args[0] === '--nessuno') {
        if (!args.slice(1).join(' ').trim()) throw new Error('serve un motivo');
        R.scrivi(cartella, { tipo: 'documento', dichiarazione: `file citati e non confrontati (${s.attesi.join(', ') || 'nessuno'}): ${args.slice(1).join(' ')}` });
        return 'Registrato: nessun documento nuovo.';
      }
      if (!args[0]) throw new Error('indica il file');
      controllaArgomenti(args, { posizionali: 1, conValore: ['--precedente', '--da'], motivo: ['--prima-versione'] });
      {
        const prec = opzione(args, '--precedente');
        if (prec) leggibile(prec);
        leggibile(args[0]);
        const dichiarazione = !prec && !piuSimile(args[0], candidati(cartella)) ? primaVersione(args[0], args, progetto) : null;
        if (R.PERCORSI[s.percorso].ritocco) R.scrivi(cartella, { tipo: 'cambia-percorso', percorso: s.origine });
        deposita(cartella, args[0], prec, opzione(args, '--da'), dichiarazione);
      }
      return comando('stato', [], progetto);
    case 'allegato':
      if (!args[0]) throw new Error('indica il file');
      controllaArgomenti(args, { posizionali: 1, conValore: ['--da'], semplici: ['--versione-vecchia'] });
      allega(cartella, args[0], args.includes('--versione-vecchia'), opzione(args, '--da'));
      return comando('stato', [], progetto);
    case 'percorso': {
      const nuovo = R.PERCORSI[args[0]];
      if (!nuovo || nuovo.ritocco) throw new Error(`percorso sconosciuto. Scegli fra: ${Object.keys(R.PERCORSI).filter((x) => !R.PERCORSI[x].ritocco).join(', ')}`);
      if (args[0] === s.percorso) return stato(cartella, s, m);
      if (nuovo.documento && !s.versioni) throw new Error('questo percorso confronta versioni: registra prima il testo con "documento <file>"');
      R.scrivi(cartella, { tipo: 'cambia-percorso', percorso: args[0], dichiarazione: `playbook cambiato da ${s.percorso} a ${args[0]}` });
      return comando('stato', [], progetto);
    }
    case 'confronta': return confronta(cartella, s, m);
    case 'ritocco':
      if (!fs.existsSync(cartellaBase(cartella))) throw new Error('un ritocco parte solo da una bozza gia\' consegnata');
      if (R.PERCORSI[s.percorso].ritocco) return 'Percorso ritocco gia\' attivo.';
      if (!N.consegnaValida(s, R.PERCORSI, m)) throw new Error('la consegna non e\' piu\' valida per i file attuali: completa il percorso');
      R.scrivi(cartella, { tipo: 'cambia-percorso', percorso: 'ritocco', base: m });
      return 'Percorso ritocco: modifica la bozza, poi "consegna". Se tocca il merito torna il percorso completo.';
    case 'consegna': {
      controllaArgomenti(args, { posizionali: 0, semplici: ['--con-riserve'] });
      if (!args.length) return consegna(cartella, s, m);
      if (!N.riservabile(s, R.PERCORSI, m)) throw new Error(`le riserve si usano solo quando ogni giudice ha risposto su questa versione e chi non approva ha gia' bocciato ${N.LIMITI.bocciature} versioni. ${N.prossimaAzione(s, R.PERCORSI, m)}`);
      R.scrivi(cartella, { tipo: 'riserve', versione: N.versione(m), aperte: N.aperte(s, R.PERCORSI, m) });
      return consegna(cartella, R.leggiStato(cartella).stato, m);
    }
    case 'chiudi':
      if (!N.consegnaValida(s, R.PERCORSI, m)) throw new Error('si archivia solo una pratica consegnata; per rinunciare l\'utente scrive /bettercallclaude-italia:regia-abbandona');
      R.imposta(progetto, null);
      return `Pratica archiviata.${nonConcluse(cartella).length ? ` Dillo all'utente, restano non concluse: ${nonConcluse(cartella).join(', ')} (comando "riprendi").` : ''}`;
    case 'attendi': {
      const domanda = args.join(' ').trim();
      if (!domanda) throw new Error('serve la domanda per l\'utente');
      R.scrivi(cartella, { tipo: 'attesa', domanda });
      return 'Registrato. Poni la domanda e chiudi il turno, dicendo che la pratica non e\' conclusa.';
    }
    default: throw new Error(`comando sconosciuto: ${nome}`);
  }
}

// --- modalita' "sempre": ogni messaggio va classificato -----------------------------------------
const sempre = () => process.env.CLAUDE_PLUGIN_OPTION_REGIA === 'sempre';
function segnaTurno(progetto, sessione, fatto) {
  const f = path.join(os.tmpdir(), `bcc-regia-${crypto.createHash('sha256').update(path.resolve(progetto)).digest('hex').slice(0, 24)}`);
  if (fatto) fs.rmSync(f, { force: true }); else if (sessione) fs.writeFileSync(f, sessione);
  return fs.existsSync(f);
}

// --- hook ---------------------------------------------------------------------------------------
const contesto = (evento, testo) => ({ hookSpecificOutput: { hookEventName: evento, additionalContext: testo } });
const nega = (motivo) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `Regia: ${motivo}` } });
const cli = (progetto) => `node "${__filename}" --progetto "${progetto}"`;

function hook(e) {
  const evento = e.hook_event_name;
  const progetto = process.env.CLAUDE_PROJECT_DIR || e.cwd || process.cwd();
  // chi finisce consegna alla pratica che lo ha lanciato, anche se nel frattempo se ne e' aperta un'altra
  const mittente = evento === 'SubagentStop' ? R.pratiche(progetto).find((c) => { try { return R.leggiStato(c).stato.attivi[e.agent_id]; } catch { return false; } }) : null;
  const cartella = mittente || R.attiva(progetto);
  if (!cartella) return senzaPratica(e, progetto);
  if (evento === 'PreToolUse') { const g = guardia(e); if (g) return g; }
  const { stato: s, illeggibili, dichiarazioni } = R.leggiStato(cartella);
  const m = R.mondo(cartella);
  const scrivi = (x) => R.scrivi(cartella, x);
  switch (evento) {
    case 'SessionStart':
      return contesto(evento, `Pratica legale aperta.\n${stato(cartella, s, m)}\nComandi: ${cli(progetto)} aiuto|stato|documento|allegato|confronta|ritocco|consegna|attendi`);
    case 'UserPromptSubmit': {
      const testo = e.prompt || '';
      let avviso = '';
      if (!DAL_SISTEMA.test(testo)) {
        const c = testo.match(/^\s*\/(?:bettercallclaude-italia:)?regia-(accetta|abbandona)\b[ \t]*(\S*)/);
        if (c && c[1] === 'abbandona') {
          const quale = c[2] ? trova(progetto, c[2]) : cartella;
          if (!quale) return contesto(evento, `Nessuna pratica si chiama "${c[2]}". Dillo all'utente: non e' stato abbandonato nulla.`);
          R.scrivi(quale, { tipo: 'abbandonata' });
          if (quale === cartella) R.imposta(progetto, null);
          return contesto(evento, `L'utente ha chiuso la pratica ${path.basename(quale)} senza consegna. Non proseguirla.`);
        }
        if (c) {
          scrivi({ tipo: 'accetta' });
          avviso = s.mostrata && s.mostrata.versione === N.versione(m) ? 'L\'utente accetta le riserve sulla versione che ha visto.\n'
            : 'I file sono cambiati dopo l\'ultima versione mostrata: l\'accettazione non copre quella attuale. Dillo all\'utente.\n';
        }
        scrivi({ tipo: 'turno' });
        const nomi = citati(testo, progetto, cartella);
        if (nomi.length) scrivi({ tipo: 'documento-atteso', nomi });
      }
      const dopo = R.leggiStato(cartella).stato;
      const daClassificare = sempre() && N.consegnaValida(dopo, R.PERCORSI, m) ? senzaPratica(e, progetto) : null;
      if (daClassificare) avviso += `${daClassificare.hookSpecificOutput.additionalContext}\nSe il messaggio prosegue questa pratica: ${cli(progetto)} fuori "prosegue".\n`;
      return contesto(evento, `${avviso}${stato(cartella, dopo, m)}\nComandi: ${cli(progetto)} aiuto|stato|documento|allegato|confronta|ritocco|consegna|attendi`);
    }
    case 'PreToolUse': {
      if (e.tool_name !== 'Agent' && e.tool_name !== 'Task') return null;
      if (e.agent_id) return null; // gli esperti si organizzano da soli: contano solo i lanci del filo principale
      const d = N.decidiAgente(s, R.PERCORSI, m, (e.tool_input || {}).subagent_type || 'general-purpose');
      return d.ok ? null : nega(`${d.motivo} ${N.prossimaAzione(s, R.PERCORSI, m)}`);
    }
    case 'SubagentStart': {
      const d = N.decidiAgente(s, R.PERCORSI, m, e.agent_type || '');
      if ((e.agent_type || '').endsWith(':italian-legal-drafter')) {
        return contesto(evento, `Scrivi il testo in ${path.join(cartella, '05-bozza.md')} (oppure 05-bozza-<nome>.docx nella stessa cartella). Documenti e confronto sono in ${cartella}: leggili con Read.`);
      }
      if (!d.ok || !(e.agent_type || '').startsWith('bettercallclaude-italia:')) return null;
      if (!d.passo) return contesto(evento, mandato(cartella, { id: 'consulto', tipo: 'consulto' }));
      scrivi({ tipo: 'avvio', agente: e.agent_id, tipoAgente: e.agent_type, passo: d.passo.id, chiave: N.chiave(d.passo, m), ...(d.passo.tipo === 'prodotto' ? { gruppo: true } : {}) });
      R.bozze(cartella).filter((f) => /\.docx$/i.test(f)).forEach((f) => testoLeggibile(cartella, f));
      const ripresa = d.passo.tipo === 'verdetto' ? giroPrecedente(cartella, d.passo) : '';
      return contesto(evento, mandato(cartella, d.passo) + ripresa);
    }
    case 'SubagentStop': return fineAgente(e, cartella, s, m, scrivi);
    case 'Stop': {
      if (e.agent_id) return null;
      if (N.consegnaValida(s, R.PERCORSI, m)) { const x = senzaPratica(e, progetto); if (x) return x; }
      const inSottofondo = (e.background_tasks || []).some((x) => x.type !== 'shell');
      if (!inSottofondo && Object.keys(s.attivi).length) scrivi({ tipo: 'spenti' });
      const d = N.decidiStop(inSottofondo ? s : N.applica(s, { tipo: 'spenti' }), R.PERCORSI, m, { inSottofondo });
      if (d.azione === 'blocca') {
        scrivi({ tipo: 'blocco' });
        return { decision: 'block', reason: `Regia: la pratica non e' conclusa. ${d.motivo} Se serve l'utente: ${cli(progetto)} attendi "<domanda>".` };
      }
      const aperte = N.aperte(s, R.PERCORSI, m);
      scrivi({ tipo: 'chiudi', motivo: d.motivo, versione: N.versione(m), aperte });
      const lista = Object.entries(aperte).map(([k, v]) => `${k}: ${v}`).join(', ');
      const riserve = lista ? ` Verifiche non superate: ${lista}. Per accettarle: /bettercallclaude-italia:regia-accetta.` : '';
      const nota = illeggibili ? ` Attenzione: ${illeggibili} righe del registro illeggibili.` : '';
      if (d.motivo === 'incompleta') return { systemMessage: `PRATICA INCOMPLETA. ${N.prossimaAzione(s, R.PERCORSI, m)}${riserve}${nota}` };
      if (d.motivo === 'attesa') return { systemMessage: `Pratica non conclusa, in attesa di te: ${s.attesa}${riserve}${nota}` };
      if (d.motivo === 'in-corso') return { systemMessage: `Verifiche in corso: la pratica non e' ancora conclusa.${riserve}${nota}` };
      const altre = nonConcluse(cartella);
      const avvisi = `${altre.length ? `Altre pratiche non concluse: ${altre.join(', ')}.` : ''}${s.chiusura !== 'consegnata' && dichiarazioni.length ? ` Dichiarato da Claude: ${dichiarazioni.join('; ')}.` : ''}${nota}`.trim();
      return avvisi ? { systemMessage: avvisi } : null;
    }
    default: return null;
  }
}
/** File citati nel messaggio che la pratica non conosce ancora, o conosce con un contenuto diverso. */
function citati(testo, progetto, cartella) {
  const eventi = registrati(cartella);
  const note = new Set([...[...R.documenti(cartella), ...R.bozze(cartella)].map(R.impronta), ...eventi.map((e) => e.improntaDa)]);
  const messaggio = testo.normalize('NFC').toLowerCase();
  // si parte dai file che esistono: cosi' reggono spazi, parentesi, chiocciole e percorsi
  const assoluti = [...testo.matchAll(/(?:^|[\s"'(@])((?:\/|~\/|[A-Za-z]:\\)[^"'\n]*?\.(?:docx?|pdf|odt|rtf|pages|md|txt))\b/gi)]
    .map((x) => x[1].replace(/\\ /g, ' ').replace(/^~(?=\/)/, os.homedir())).filter((f) => fs.existsSync(f));
  const presenti = [...new Set([...fileDelProgetto(progetto).filter((f) => messaggio.includes(nomeDi(f).toLowerCase())), ...assoluti])];
  const nuovi = presenti.filter((f) => !presenti.some((g) => nomeDi(g).length > nomeDi(f).length && nomeDi(g).toLowerCase().endsWith(nomeDi(f).toLowerCase())))
    .filter((f) => !note.has(R.impronta(f)));
  // gli allegati della chat non stanno nel progetto: lo stesso nome puo' avere un contenuto nuovo, quindi si attendono sempre.
  // un nome senza file e senza allegato e' di solito un file da creare
  const allegati = [...testo.matchAll(ALLEGATO)].map((x) => x[1].trim().normalize('NFC'));
  return [...new Set([...nuovi.map(nomeDi), ...allegati])];
}
function fileDelProgetto(progetto) {
  const trovati = []; let visti = 0;
  const coda = [[progetto, 0]];
  while (coda.length && visti < 20000) {
    const [dir, livello] = coda.shift();
    let voci; try { voci = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const v of voci) {
      visti += 1;
      if (v.name.startsWith('.') || v.name === 'node_modules' || (livello === 0 && v.name === 'bcc-output')) continue;
      if (v.isDirectory()) { if (livello < 8) coda.push([path.join(dir, v.name), livello + 1]); } else if (DOCUMENTO.test(v.name)) trovati.push(path.join(dir, v.name));
    }
  }
  return trovati;
}
function guardia(e) {
  const i = e.tool_input || {};
  if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(e.tool_name) && /[\\/]\.regia(?:[\\/]|-attiva)/.test(i.file_path || i.notebook_path || '')) {
    return nega('lo stato della pratica lo scrive solo il motore.');
  }
  if (e.tool_name === 'Bash' && (/\.regia(?:\/|-attiva|\b)/.test(i.command || '') || /regia\.js["']?\s+hook\b/.test(i.command || ''))) {
    return nega('lo stato della pratica si legge e si cambia solo con i comandi di regia.js.');
  }
  return null;
}
/** Le descrizioni delle skill da sole fanno partire il plugin circa una volta su due: qui si ricorda da dove si entra. */
const INGRESSO = 'Se questo messaggio chiede lavoro legale (anche una domanda breve, un termine, una lettera, un contratto da guardare, una trattativa, riprendere una pratica), prima di rispondere e prima di ogni altra skill carica bettercallclaude-italia:modo-avvocato e apri il playbook adatto. Se non riguarda il diritto, o chiede solo una traduzione o informazioni sul plugin, ignora questa nota e non citarla.';
function senzaPratica(e, progetto) {
  if (!sempre()) {
    const testo = (e.prompt || '').trim();
    if (e.hook_event_name !== 'UserPromptSubmit' || process.env.CLAUDE_PLUGIN_OPTION_REGIA === 'su-richiesta' || !testo || testo.startsWith('/') || DAL_SISTEMA.test(testo)) return null;
    return contesto('UserPromptSubmit', INGRESSO);
  }
  if (e.hook_event_name === 'UserPromptSubmit' && !DAL_SISTEMA.test(e.prompt || '')) {
    segnaTurno(progetto, e.session_id || 'x', false);
    const lista = Object.entries(R.PERCORSI).filter(([, p]) => !p.ritocco).map(([k, p]) => `- ${k}: ${p.quando}`).join('\n');
    return contesto('UserPromptSubmit', `Prima di rispondere scegli il percorso ed esegui: ${cli(progetto)} apri <percorso> <slug>\n${lista}\nSe il messaggio non contiene lavoro legale: ${cli(progetto)} fuori "<motivo>".`);
  }
  if (e.hook_event_name === 'Stop' && !e.stop_hook_active && segnaTurno(progetto, null, false)) {
    segnaTurno(progetto, null, true);
    return { decision: 'block', reason: `Regia: messaggio non classificato. Apri una pratica o esegui: ${cli(progetto)} fuori "<motivo>".` };
  }
  return null;
}
function mandato(cartella, passo) {
  const f = (l) => l.map((x) => `  - ${x}`).join('\n') || '  - (nessuno)';
  const righe = [passo.tipo === 'consulto' ? 'Sei un consulente in una pratica guidata.' : `Lavori al passo "${passo.id}" di una pratica guidata.`, ...(passo.mandato ? [passo.mandato] : []), REGOLE_ESPERTO,
    `Cassazione: sh "${CASSAZIONE}" cerca '"locuzione" termine' --materia civile|penale [--sezione U] [--anno 2025], poi leggi <numero>/<anno> --materia civile|penale. Leggi la decisione prima di citarla.`,
    `Documenti (aprili con Read):\n${f(R.documenti(cartella).map((d) => (fs.existsSync(testoDi(cartella, d)) ? testoDi(cartella, d) : d)))}`, `Bozza (aprila con Read):\n${f(R.bozze(cartella).map((b) => (/\.docx$/i.test(b) ? testoDi(cartella, b) : b)))}`];
  const conf = path.join(cartella, '01-confronto.md');
  if (fs.existsSync(conf)) righe.push(`Differenze fra versioni: ${conf}`);
  if (passo.tipo !== 'consulto') righe.push('Il tuo messaggio finale viene salvato cosi\' com\'e\' nella pratica.');
  if (passo.tipo === 'prodotto') righe.push('Se non hai potuto leggere un documento chiudi con una riga da sola: "ESITO: ND".');
  if (passo.tipo === 'verdetto') {
    righe.push('Chiudi con una riga da sola: "ESITO: OK" se la bozza regge, "ESITO: KO" se va corretta prima di usarla, "ESITO: ND" se non hai potuto verificare.');
  }
  if (passo.fonti) righe.push('Per ogni citazione controlla che la fonte esista e che dica cio\' che la bozza le attribuisce. Il controllo di formato non basta: apri la fonte, e se non e\' raggiungibile chiudi con ND. Gli articoli del contratto o della lettera non sono norme: controllali sui documenti. Se la bozza non cita norme ne\' sentenze scrivi la riga "NORME CITATE: NESSUNA" e giudica il resto.');
  return righe.join('\n');
}
/**
 * Dal secondo giro il giudice riceve il verdetto precedente e le modifiche: controlla quelle e cio' che toccano.
 * Vale solo se il documento e' lo stesso e il giro precedente ha giudicato davvero (OK o KO).
 */
function giroPrecedente(cartella, passo) {
  const dir = path.join(cartella, '.regia', `giudicata-${passo.id}`);
  const verdetto = path.join(cartella, passo.file);
  const m = R.mondo(cartella);
  if (!fs.existsSync(path.join(dir, 'documento')) || !fs.existsSync(verdetto) || fs.readFileSync(path.join(dir, 'documento'), 'utf8') !== String(m.documento)) return '';
  const base = fs.readdirSync(dir).filter((f) => f !== 'documento').sort().map((f) => path.join(dir, f));
  const blocchi = C.differenzeTesti(testoBozze(base), testoBozze(R.bozze(cartella)));
  const elenco = blocchi.map((b) => `- tolto "${b.tolto.join(' ')}", aggiunto "${b.aggiunto.join(' ')}"`).join('\n');
  if (!blocchi.length || elenco.length > 12000) return '';
  return `\n\nQuesto e' un giro successivo. Verdetto precedente: ${verdetto} (leggilo). Modifiche da allora:\n${elenco}\nLeggi la bozza intera, ma concentra il controllo su tre cose: le correzioni chieste sono state fatte; le parti nuove reggono e le loro fonti dicono quella cosa; il resto non e' stato contraddetto dalle modifiche. Non riaprire cio' che il giro precedente ha gia' verificato e non e' cambiato. KO solo per una correzione chiesta e non fatta o per un errore nelle parti modificate: una questione nuova su parti invariate va sotto "Suggerimenti".`;
}
/** Conserva la versione appena giudicata, per dire al giro dopo che cosa e' cambiato. */
function conservaGiudicata(cartella, passo) {
  const dir = path.join(cartella, '.regia', `giudicata-${passo.id}`);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  R.bozze(cartella).forEach((f) => fs.copyFileSync(f, path.join(dir, path.basename(f))));
  fs.writeFileSync(path.join(dir, 'documento'), String(R.mondo(cartella).documento));
}
function fineAgente(e, cartella, s, m, scrivi) {
  const a = s.attivi[e.agent_id];
  if (!a) return null;
  const passo = N.passi(s, R.PERCORSI).find((x) => x.id === a.passo);
  if (!passo) { scrivi({ tipo: 'fine', agente: e.agent_id, esito: 'nd', nota: 'percorso cambiato' }); return null; }
  const testo = (e.last_assistant_message || '').trim();
  let esito; let nota;
  if (passo.tipo === 'verdetto') {
    const v = [...testo.matchAll(/^[\s*_#>`-]*ESITO:\s*[*_`]*\s*(OK|KO|ND)\b/gim)].pop();
    if (!v && !e.stop_hook_active) return { decision: 'block', reason: 'Chiudi con una riga da sola: ESITO: OK, ESITO: KO oppure ESITO: ND.' };
    esito = v ? v[1].toLowerCase() : 'nd';
    if (passo.fonti && esito === 'ok' && !haApertoFonti(e.agent_transcript_path)) {
      const bozza = testoBozze(R.bozze(cartella)).join(' ');
      if (NORMA.test(bozza) || (ARTICOLO.test(bozza) && !NESSUNA_NORMA.test(testo))) {
        if (!e.stop_hook_active) return { decision: 'block', reason: 'La bozza contiene riferimenti che sembrano norme o sentenze e non risulta aperta nessuna fonte. Apri le fonti e riscrivi il messaggio finale. Se sono solo articoli del contratto aggiungi la riga "NORME CITATE: NESSUNA". Se non puoi verificare chiudi con ESITO: ND.' };
        esito = 'nd'; nota = 'OK dichiarato senza aprire fonti';
      }
    }
  } else {
    if (!testo && !e.stop_hook_active) return { decision: 'block', reason: 'Il messaggio finale e\' vuoto: riporta il risultato.' };
    esito = !testo || /^[\s*_#>`-]*ESITO:\s*[*_`]*\s*ND\b/im.test(testo) ? 'nd' : 'ok';
  }
  if (esito === 'ok') {
    const manca = nonAperti(cartella, passo, e.agent_transcript_path);
    if (manca.length && !e.stop_hook_active) return { decision: 'block', reason: `Non risulta che tu abbia aperto con Read: ${manca.join(', ')}. Aprili, rivedi il giudizio e riscrivi il messaggio finale completo.` };
    if (manca.length) { esito = 'nd'; nota = `non risulta aperto: ${manca.map((x) => path.basename(x)).join(', ')}`; }
  }
  if (testo) salvaEsito(cartella, passo, testo);
  // si confronta con cio' che il giudice ha letto: se la bozza e' cambiata mentre lavorava il giro dopo riparte da capo
  if (passo.tipo === 'verdetto' && esito !== 'nd' && a.chiave === N.chiave(passo, m)) conservaGiudicata(cartella, passo);
  scrivi({ tipo: 'fine', agente: e.agent_id, tipoAgente: e.agent_type, passo: passo.id, esito, ...(nota ? { nota } : {}) });
  return null;
}
/** Piu' ricercatori in parallelo: ognuno ha il suo file, anche se finiscono insieme. Un verdetto nuovo sostituisce il precedente. */
function salvaEsito(cartella, passo, testo) {
  if (passo.tipo !== 'prodotto') { fs.writeFileSync(path.join(cartella, passo.file), `${testo}\n`); return; }
  for (let n = 1; ; n += 1) {
    try { fs.writeFileSync(path.join(cartella, n > 1 ? passo.file.replace(/(\.\w+)$/, `-${n}$1`) : passo.file), `${testo}\n`, { flag: 'wx' }); return; } catch (err) { if (err.code !== 'EEXIST') throw err; }
  }
}
/** Una versione da cui ne e' partita un'altra: basta leggere l'ultima. */
const superata = (cartella, e) => e.file && registrati(cartella).some((x) => x !== e && x.ora > e.ora && x.prima && x.prima.some((p) => p.nome === e.file));
/** File che il passo doveva leggere e che l'agente non ha aperto con Read. */
function nonAperti(cartella, passo, trascrizione) {
  const letti = strumentiUsati(trascrizione).filter((x) => x.name === 'Read').map((x) => nomeDi(String((x.input || {}).file_path || '')));
  const aperto = (f) => letti.includes(nomeDi(f)) || letti.includes(`${nomeDi(f)}.md`);
  const manca = [];
  if (passo.guarda.includes('documento')) {
    // una versione con precedente si puo' leggere attraverso il confronto; prime versioni e allegati no
    registrati(cartella).filter((x) => !(x.prima && x.prima.length && letti.includes('01-confronto.md'))).filter((x) => !superata(cartella, x))
      .map((x) => path.join(cartella, 'documenti', x.file || x.allegato)).filter((d) => !aperto(d)).forEach((d) => manca.push(testoDi(cartella, d)));
  }
  if (passo.tipo === 'verdetto') manca.push(...R.bozze(cartella).filter((b) => !aperto(b)));
  return manca;
}
/** Strumenti usati con successo dall'agente, letti dalla sua trascrizione e non dal suo racconto. */
function strumentiUsati(file) {
  if (!file || !fs.existsSync(file)) return [];
  const voci = fs.readFileSync(file, 'utf8').split('\n').flatMap((r) => {
    let c; try { c = JSON.parse(r).message.content; } catch { return []; }
    return Array.isArray(c) ? c : [];
  });
  const falliti = new Set(voci.filter((x) => x.type === 'tool_result' && x.is_error).map((x) => x.tool_use_id));
  return voci.filter((x) => x.type === 'tool_use' && !falliti.has(x.id));
}
function haApertoFonti(file) {
  return strumentiUsati(file).some((x) => {
    if (x.name !== 'Bash') return FONTE.test(x.name);
    const c = String((x.input || {}).command || '');
    // cercare non e' leggere: per la Cassazione conta la decisione aperta
    return /cassazione\.sh/.test(c) ? /\bleggi\b/.test(c) : /italgiure\.giustizia|normattiva|eur-lex/i.test(c);
  });
}

function principale() {
  const argomenti = process.argv.slice(2);
  let progetto = process.env.CLAUDE_PROJECT_DIR || null;
  if (argomenti[0] === '--progetto') progetto = path.resolve(argomenti.splice(0, 2)[1] || '.');
  const [nome, ...args] = argomenti;
  if (nome === 'hook') {
    let grezzo = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { grezzo += c; });
    process.stdin.on('end', () => {
      try {
        const r = hook(JSON.parse(grezzo));
        if (r) process.stdout.write(JSON.stringify(r));
      } catch (err) { // un guasto della regia non deve bloccare il lavoro, ma si deve vedere
        process.stdout.write(JSON.stringify({ systemMessage: `Regia non attiva per un errore: ${err.message}. I passi obbligatori NON sono garantiti.` }));
      }
    });
    return;
  }
  try {
    if (!progetto && nome && !/^(aiuto|--help)$/.test(nome)) throw new Error('manca la radice del progetto: regia.js --progetto <radice> <comando>');
    if (nome === 'ricorso') {
      require('./ricorso/esegui').esegui(progetto, args, comando)
        .then(r => console.log(JSON.stringify(r)))
        .catch(err => { console.error('Regia:', err.message); process.exitCode = 1; });
      return;
    }
    process.stdout.write(`${comando(nome || 'aiuto', args, progetto)}\n`);
  } catch (err) { process.stderr.write(`Regia: ${err.message}\n`); process.exitCode = 1; }
}
principale();
