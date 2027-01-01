'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const zlib = require('zlib');
const { spawn, spawnSync } = require('child_process');
const C = require('./regia/confronto');
const CLI = path.join(__dirname, 'regia.js');
const BCC = 'bettercallclaude-italia:';

function docxParti(parti) { // ZIP minimo a piu' voci
  const locali = []; const indice = []; let pos = 0;
  for (const [nome, xml] of Object.entries(parti)) {
    const n = Buffer.from(nome); const d = zlib.deflateRawSync(Buffer.from(xml));
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(8, 8); l.writeUInt32LE(d.length, 18); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    locali.push(l, n, d); indice.push(c, n); pos += 30 + n.length + d.length;
  }
  const i = Buffer.concat(indice); const f = Buffer.alloc(22); const q = Object.keys(parti).length;
  f.writeUInt32LE(0x06054b50); f.writeUInt16LE(q, 8); f.writeUInt16LE(q, 10); f.writeUInt32LE(i.length, 12); f.writeUInt32LE(pos, 16);
  return Buffer.concat([...locali, i, f]);
}
const docx = (paragrafi) => docxParti({ 'word/document.xml': `<w:document><w:body>${paragrafi.map((p) => `<w:p>${p.startsWith('<') ? p : `<w:r><w:t xml:space="preserve">${p}</w:t></w:r>`}</w:p>`).join('')}</w:body></w:document>` });
function ambiente(extra = {}) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'regia-prova-'));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: dir, CLAUDE_PLUGIN_OPTION_REGIA: '', ...extra };
  const cli = (...a) => { const r = spawnSync('node', [CLI, '--progetto', dir, ...a], { cwd: dir, env: { ...env, CLAUDE_PROJECT_DIR: '' }, encoding: 'utf8' }); return { ok: r.status === 0, testo: r.stdout + r.stderr }; };
  const hook = (hook_event_name, x = {}) => {
    const r = spawnSync('node', [CLI, 'hook'], { cwd: dir, env, encoding: 'utf8', input: JSON.stringify({ hook_event_name, session_id: 's', cwd: dir, ...x }) });
    assert.equal(r.status, 0, r.stderr); return r.stdout ? JSON.parse(r.stdout) : null;
  };
  const pratica = () => path.join(dir, 'bcc-output', fs.readFileSync(path.join(dir, 'bcc-output/.regia-attiva'), 'utf8').trim());
  let n = 0;
  const lancia = (nome) => hook('PreToolUse', { tool_name: 'Agent', tool_input: { subagent_type: BCC + nome } });
  const agente = (nome, testo, { mentre, strumenti = [], legge = true, attivo = false } = {}) => {
    const no = lancia(nome); if (no) return no;
    const id = `a${n += 1}`; const tr = path.join(dir, `${id}.jsonl`);
const apre = () => (typeof legge === 'object' ? legge : legge ? (fs.existsSync(path.join(pratica(), 'testo')) ? fs.readdirSync(path.join(pratica(), 'testo')) : []).map((f) => ['Read', { file_path: path.join(pratica(), 'testo', f) }]).concat([['Read', { file_path: path.join(pratica(), '05-bozza.md') }]]) : []);
    hook('SubagentStart', { agent_id: id, agent_type: BCC + nome });
    fs.writeFileSync(tr, [...apre(), ...strumenti.map((x) => [x, {}])].map(([name, input], i) => JSON.stringify({ message: { content: [{ type: 'tool_use', id: `${id}-${i}`, name, input }] } })).join('\n'));
    if (mentre) mentre();
    return hook('SubagentStop', { agent_id: id, agent_type: BCC + nome, last_assistant_message: testo, agent_transcript_path: tr, stop_hook_active: attivo });
  };
  const bozza = (t) => fs.writeFileSync(path.join(pratica(), '05-bozza.md'), t);
  const redatta = () => { agente('italian-legal-researcher', 'Ricerca.'); bozza('Pago 100 euro ex art. 1218 c.c.'); };
  const giudici = () => { agente('italian-legal-adversary', 'Regge.\nESITO: OK'); agente('italian-citation-specialist', 'ESITO: OK', { strumenti: ['mcp__x__check_existence'] }); };
  return { dir, cli, hook, pratica, agente, lancia, bozza, redatta, giudici, fine: () => fs.rmSync(dir, { recursive: true }) };
}
// REGIA_PARTE=1/4 esegue un quarto dei casi: quattro processi insieme fanno la suite intera
const [parte, parti] = (process.env.REGIA_PARTE || '1/1').split('/').map(Number); let numero = 0;
const caso = (nome, f, extra) => (numero += 1) % parti === parte - 1 && test(nome, () => { const a = ambiente(extra); try { f(a); } finally { a.fine(); } });
const negato = (r) => r?.hookSpecificOutput?.permissionDecision === 'deny';

caso('senza pratica aperta si ricorda solo l\'ingresso', (a) => {
  assert.match(a.hook('UserPromptSubmit', { prompt: 'quando scade l\'appello?' }).hookSpecificOutput.additionalContext, /modo-avvocato/);
  for (const prompt of ['/bettercallclaude-italia:traduci x', '', '<task-notification>x']) assert.equal(a.hook('UserPromptSubmit', { prompt }), null);
  for (const e of ['SessionStart', 'Stop', 'SubagentStop']) assert.equal(a.hook(e), null);
});
caso('su richiesta e senza pratica aperta gli hook tacciono', (a) => {
  for (const e of ['SessionStart', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'Stop']) assert.equal(a.hook(e, { prompt: 'ciao' }), null);
  assert.equal(a.hook('PreToolUse', { tool_name: 'Agent', tool_input: { subagent_type: 'general-purpose' } }), null);
  assert.ok(!fs.existsSync(path.join(a.dir, 'bcc-output')));
}, { CLAUDE_PLUGIN_OPTION_REGIA: 'su-richiesta' });
caso('percorso completo fino alla consegna', (a) => {
  assert.ok(a.cli('apri', 'redazione', 'prova').ok);
  a.bozza('Prima stesura.'); assert.ok(negato(a.lancia('italian-legal-adversary')), 'il giudice non parte prima della ricerca');
  a.redatta(); assert.ok(!a.cli('consegna').ok); a.giudici();
  assert.ok(a.cli('consegna').ok); assert.equal(a.hook('Stop'), null);
});
caso('agenti generici rifiutati, consulti del plugin ammessi', (a) => {
  a.cli('apri', 'redazione', 'prova');
  assert.ok(negato(a.hook('PreToolUse', { tool_name: 'Agent', tool_input: { subagent_type: 'general-purpose' } })));
  assert.ok(negato(a.hook('PreToolUse', { tool_name: 'Agent', tool_input: {} })));
  assert.equal(a.lancia('fiscal-legal-expert'), null);
});
caso('una modifica dopo la verifica fa decadere la consegna', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.giudici(); assert.ok(a.cli('consegna').ok);
  a.bozza('Pago 900 euro ex art. 1218 c.c.');
  assert.equal(a.hook('Stop').decision, 'block'); assert.ok(!a.cli('consegna').ok);
});
caso('una modifica mentre il giudice lavora non passa', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta();
  a.agente('italian-legal-adversary', 'ESITO: OK', { mentre: () => a.bozza('Pago 900 euro.') });
  a.agente('italian-citation-specialist', 'ESITO: OK', { strumenti: ['WebFetch'] });
  assert.ok(!a.cli('consegna').ok);
});
caso('bocciatura: non si rilancia il giudice, si corregge', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.agente('italian-legal-adversary', 'ESITO: KO');
  assert.ok(negato(a.lancia('italian-legal-adversary')));
  a.bozza('Pago 100 euro, salvo inadempimento.'); assert.equal(a.lancia('italian-legal-adversary'), null);
});
caso('OK sulle citazioni senza aprire fonti vale ND', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.agente('italian-legal-adversary', 'ESITO: OK');
  a.agente('italian-citation-specialist', 'ESITO: OK', { strumenti: ['mcp__p__legal-citations-ita_validate'], attivo: true });
  assert.match(a.cli('stato').testo, /citazioni: nd/); assert.ok(!a.cli('consegna').ok);
});
caso('chi non apre i file non supera il passo', (a) => {
  const f = path.join(a.dir, 'v.txt'); fs.writeFileSync(f, 'Pago 10 euro.');
  a.cli('apri', 'documento-ricevuto', 'prova', '--documento', f, '--prima-versione'); a.cli('confronta'); a.bozza('Va bene.');
  assert.equal(a.agente('italian-legal-adversary', 'ESITO: OK', { legge: false }).decision, 'block');
  a.agente('italian-legal-adversary', 'ESITO: OK', { legge: false, attivo: true }); assert.match(a.cli('stato').testo, /controparte: nd/);
  a.agente('italian-legal-adversary', 'ESITO: OK', { legge: [['Bash', { command: 'ls 05-bozza.md v01-v.txt.md 01-confronto.md' }], ['Read', { file_path: '/x/01-confronto.md' }]], attivo: true }); assert.match(a.cli('stato').testo, /controparte: nd/);
  a.agente('italian-legal-adversary', 'ESITO: OK'); assert.match(a.cli('stato').testo, /controparte: ok/);
});
caso('gli allegati si leggono ma non entrano nel confronto', (a) => {
  const f = (n, x) => { const p = path.join(a.dir, n); fs.writeFileSync(p, x); return p; };
  a.cli('apri', 'documento-ricevuto', 'prova', '--documento', f('v2.txt', 'Pago 20 euro.'), '--precedente', f('v1.txt', 'Pago 10 euro.')); a.cli('confronta');
  assert.ok(a.cli('allegato', f('lettera.txt', 'Solo forma.')).ok);
  assert.match(a.cli('stato').testo, /confronto: superato/); assert.match(a.cli('stato').testo, /allegato-01-lettera/);
  assert.match(a.cli('confronta').testo, /Tolto: "10"/);
});
caso('un documento arrivato durante una redazione impone il confronto', (a) => {
  const f = (n, x) => { const p = path.join(a.dir, n); fs.writeFileSync(p, x); return p; };
  const base = 'Il fornitore consegna la merce entro dieci giorni e risponde dei vizi della merce consegnata.';
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.giudici(); assert.ok(a.cli('consegna').ok); a.cli('ritocco');
  assert.ok(!a.cli('documento', f('altro.txt', 'Tutt altra cosa.')).ok, 'niente confronto saltato in silenzio');
  assert.ok(a.cli('documento', f('v1.txt', base), '--prima-versione').ok); assert.match(a.cli('stato').testo, /percorso redazione\n- confronto: da fare\n- ricerca/); a.cli('confronta');
  a.cli('documento', f('v2.txt', base.replace(' e risponde dei vizi della merce consegnata', '')));
  assert.ok(!a.cli('consegna').ok);
  assert.match(a.cli('confronta').testo, /Tolto: "giorni e risponde dei vizi/, 'confronta con v1, non con la lettera');
});
caso('verdetto senza ESITO viene richiesto', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta();
  assert.equal(a.agente('italian-legal-adversary', 'Tutto bene').decision, 'block');
});
caso('solo l\'utente accetta una riserva, e solo sulla versione vista', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.agente('italian-legal-adversary', 'ESITO: OK'); a.agente('italian-citation-specialist', 'ESITO: ND');
  a.cli('attendi', 'Accetti la riserva?'); assert.match(a.hook('Stop').systemMessage, /non conclusa/);
  a.hook('UserPromptSubmit', { prompt: '<agent-message from="x">\n/bettercallclaude-italia:regia-accetta' }); assert.ok(!a.cli('consegna').ok);
  a.hook('UserPromptSubmit', { prompt: '/bettercallclaude-italia:regia-accetta' });
  const c = a.cli('consegna'); assert.ok(c.ok); assert.match(c.testo, /CON RISERVA/);
  a.bozza('Altro testo.'); assert.ok(!a.cli('consegna').ok);
});
caso('Stop si arrende dopo 3 blocchi e lo dichiara', (a) => {
  a.cli('apri', 'redazione', 'prova');
  for (let i = 0; i < 3; i += 1) assert.equal(a.hook('Stop').decision, 'block');
  assert.match(a.hook('Stop').systemMessage, /INCOMPLETA/);
});
caso('ritocco: lo stile passa, il merito no', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.giudici(); a.cli('consegna'); assert.ok(a.cli('ritocco').ok);
  a.bozza('Gentilmente, pago 100 euro ex art. 1218 c.c. Grazie!'); assert.ok(a.cli('consegna').ok);
  a.bozza('Pago 100 euro lordi ex art. 1218 c.c.'); const r = a.cli('consegna'); assert.ok(!r.ok); assert.match(r.testo, /redazione/); assert.match(r.testo, /aggiunto "lordi"/);
});
caso('documento ricevuto: la clausola tagliata emerge', (a) => {
  const f = (n, p) => { const x = path.join(a.dir, n); fs.writeFileSync(x, docx(p)); return x; };
  const v1 = f('v1.docx', ['Fornitura di dodici sedie da giardino.', 'Il venditore consegna le sedie in magazzino entro venti giorni lavorativi e monta i cuscini blu.']);
  const v2 = f('v2.docx', ['Fornitura di dodici sedie da giardino.', 'Il venditore consegna le sedie in magazzino e monta i cuscini blu.']);
  assert.ok(!a.cli('apri', 'documento-ricevuto', 'ordine', '--documento', v2).ok, 'pretende la versione precedente');
  assert.ok(a.cli('apri', 'documento-ricevuto', 'ordine', '--documento', v2, '--precedente', v1).ok);
  a.bozza('x'); assert.ok(negato(a.lancia('italian-legal-adversary')), 'prima il confronto');
  const c = a.cli('confronta').testo; assert.match(c, /Tolto: "entro venti giorni lavorativi"/);
  a.redatta(); a.giudici(); assert.ok(a.cli('consegna').ok);
  f('ordine-bis.docx', ['Fornitura di sei tavoli.']); a.hook('UserPromptSubmit', { prompt: 'ecco ordine-bis.docx' }); assert.equal(a.hook('Stop').decision, 'block');
  assert.ok(a.cli('documento', path.join(a.dir, 'ordine-bis.docx'), '--precedente', v1).ok); assert.match(a.cli('stato').testo, /confronto: superato da una modifica/);
});
caso('lo stato non si tocca a mano', (a) => {
  a.cli('apri', 'redazione', 'prova');
  const f = path.join(a.pratica(), '.regia/eventi.jsonl');
  assert.ok(negato(a.hook('PreToolUse', { tool_name: 'Write', tool_input: { file_path: f } })));
  assert.ok(negato(a.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: `echo x >> "${f}"` } })));
  assert.ok(negato(a.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: `echo '{}' | node "${CLI}" hook` } })));
  assert.equal(a.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: `node "${CLI}" stato` } }), null);
});
caso('registro danneggiato: avvisa, non finge', (a) => {
  a.cli('apri', 'redazione', 'prova'); const f = path.join(a.pratica(), '.regia/eventi.jsonl');
  fs.appendFileSync(f, '{"tipo":"cons'); fs.appendFileSync(f, '\n'); assert.match(a.cli('stato').testo, /illeggibili/);
  fs.writeFileSync(f, ''); assert.match(a.hook('Stop').systemMessage, /NON sono garantiti/);
});
caso('modalita\' sempre: ogni messaggio va classificato', (a) => {
  assert.match(a.hook('UserPromptSubmit', { prompt: 'aiuto' }).hookSpecificOutput.additionalContext, /apri <percorso>/);
  assert.equal(a.hook('Stop', { stop_hook_active: false }).decision, 'block');
  a.hook('UserPromptSubmit', { prompt: 'ciao' }); assert.ok(a.cli('fuori', 'saluto').ok); assert.equal(a.hook('Stop', { stop_hook_active: false }), null);
}, { CLAUDE_PLUGIN_OPTION_REGIA: 'sempre' });
test('40 agenti partono insieme senza perdere righe del registro', async () => {
  const a = ambiente(); try {
    a.cli('apri', 'redazione', 'prova'); const f = path.join(a.pratica(), '.regia/eventi.jsonl');
    await Promise.all(Array.from({ length: 40 }, (_, i) => new Promise((ok) => {
      const c = spawn('node', [CLI, 'hook'], { cwd: a.dir, env: { ...process.env, CLAUDE_PROJECT_DIR: a.dir } }); c.on('close', ok);
      c.stdin.end(JSON.stringify({ hook_event_name: 'SubagentStart', agent_id: `p${i}`, agent_type: `${BCC}italian-legal-researcher` }));
    })));
    const righe = fs.readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse).filter((x) => x.tipo === 'avvio');
    // il limite di lanci per messaggio (4 per passo, 3 passi) puo' essere superato solo dai processi gia' partiti insieme
    assert.ok(righe.length >= 12); assert.equal(new Set(righe.map((x) => x.agente)).size, righe.length);
  } finally { a.fine(); }
});
caso('riserve: si accetta solo cio\' che e\' stato mostrato', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.agente('italian-legal-adversary', 'ESITO: KO');
  a.cli('attendi', 'Accetti?'); assert.match(a.hook('Stop').systemMessage, /controparte: ko/);
  a.hook('UserPromptSubmit', { prompt: '/bettercallclaude-italia:regia-accetta' });
  a.agente('italian-citation-specialist', 'ESITO: KO'); assert.ok(!a.cli('consegna').ok, 'la bocciatura successiva non e\' coperta');
  a.cli('attendi', 'Accetti anche questa?'); assert.match(a.hook('Stop').systemMessage, /controparte: ko, citazioni: ko/);
  a.hook('UserPromptSubmit', { prompt: '/bettercallclaude-italia:regia-accetta' }); assert.match(a.cli('consegna').testo, /RISERVA.*controparte.*citazioni/);
});
caso('le riserve restano dopo un ritocco', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.agente('italian-legal-adversary', 'ESITO: ND'); a.agente('italian-citation-specialist', 'ESITO: OK', { strumenti: ['WebFetch'] });
  a.cli('attendi', 'Accetti?'); a.hook('Stop'); a.hook('UserPromptSubmit', { prompt: '/regia-accetta' }); assert.match(a.cli('consegna').testo, /RISERVA/);
  a.cli('ritocco'); a.bozza('Pago 100 euro ex art. 1218 c.c. Grazie.'); assert.match(a.cli('consegna').testo, /RISERVA.*controparte/);
});
caso('ogni documento registrato viene confrontato', (a) => {
  const base = 'Il fornitore consegna la merce entro dieci giorni e il canone resta fermo a ottomila euro.';
  const f = (n, x) => { const p = path.join(a.dir, n); fs.writeFileSync(p, x); return p; };
  a.cli('apri', 'documento-ricevuto', 'prova', '--documento', f('v1.txt', base), '--prima-versione');
  a.cli('documento', f('v2.txt', base.replace('ottomila', 'novemila'))); a.cli('documento', f('v3.txt', `${base.replace('ottomila', 'novemila')} Fine.`));
  const c = a.cli('confronta').testo; assert.match(c, /novemila/); assert.match(c, /Fine/);
  assert.ok(!a.cli('allegato', f('v4.txt', base.replace('dieci', 'venti'))).ok, 'una versione non si registra come allegato');
  f(path.relative(a.dir, path.join(a.pratica(), 'documenti/v09-a-mano.txt')), base); assert.ok(!a.cli('confronta').ok);
});
caso('due documenti citati nel messaggio: servono entrambi', (a) => {
  const f = (n) => { const p = path.join(a.dir, n); fs.writeFileSync(p, `Testo di ${n} con qualche parola diversa.`); return p; };
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.giudici(); assert.ok(a.cli('consegna').ok);
  f('uno.txt'); f('due.txt'); a.hook('UserPromptSubmit', { prompt: 'ecco uno.txt e due.txt' });
  a.cli('documento', path.join(a.dir, 'uno.txt'), '--prima-versione'); assert.match(a.cli('stato').testo, /due\.txt/); assert.equal(a.hook('Stop').decision, 'block');
});
caso('file citati: spazi, parentesi, chiocciole, sottocartelle, file da creare', (a) => {
  const crea = (n) => { const p = path.join(a.dir, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, `Contenuto di ${n}, unico nel suo genere.`); return p; };
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.giudici(); a.cli('consegna');
  for (const [n, frase] of [['contratto (1).txt', 'ecco contratto (1).txt'], ['v2.txt', 'guarda @v2.txt'], ['docs/v3.txt', 'vedi docs/v3.txt'], ['nuova lettera.txt', 'ho la nuova lettera.txt']]) {
    const f = crea(n); a.hook('UserPromptSubmit', { prompt: frase }); assert.ok(a.cli('stato').testo.includes(path.basename(n)), n);
    assert.ok(a.cli('documento', f, '--prima-versione').ok); assert.doesNotMatch(a.cli('stato').testo, /non registrati/, n);
    a.hook('UserPromptSubmit', { prompt: frase }); assert.doesNotMatch(a.cli('stato').testo, /non registrati/, `${n} gia' noto`);
  }
  a.hook('UserPromptSubmit', { prompt: 'salvami la risposta in risposta.docx' }); assert.doesNotMatch(a.cli('stato').testo, /non registrati/);
  a.hook('UserPromptSubmit', { prompt: '[File: v2.txt.pdf; ref=1]' }); assert.match(a.cli('stato').testo, /v2\.txt\.pdf/); a.cli('documento', '--nessuno', 'prova del test');
  const nfd = crea('Contratto societa\u0300.txt'); a.hook('UserPromptSubmit', { prompt: 'ecco Contratto societ\u00e0.txt' }); assert.match(a.cli('stato').testo, /societ\u00e0/, 'nomi scomposti di Finder'); assert.ok(a.cli('documento', nfd, '--prima-versione').ok); assert.doesNotMatch(a.cli('stato').testo, /non registrati/);
  a.hook('UserPromptSubmit', { prompt: '[File: Verbale nuovo (1).pdf; ref=x]' }); assert.match(a.cli('stato').testo, /Verbale nuovo \(1\)\.pdf/);
  assert.ok(a.cli('documento', crea('convertito.txt'), '--prima-versione', '--da', 'Verbale nuovo (1).pdf').ok); assert.doesNotMatch(a.cli('stato').testo, /non registrati/);
});
caso('formati non leggibili: rifiutati subito, non un vicolo cieco', (a) => {
  const pdf = path.join(a.dir, 'c.pdf'); fs.writeFileSync(pdf, '%PDF'); const txt = path.join(a.dir, 'c.txt'); fs.writeFileSync(txt, 'Testo.');
  assert.match(a.cli('apri', 'documento-ricevuto', 'prova', '--documento', pdf, '--prima-versione').testo, /Converti/);
  assert.ok(a.cli('apri', 'documento-ricevuto', 'prova', '--documento', txt, '--prima-versione', '--da', pdf).ok); assert.ok(!a.cli('allegato', pdf).ok); assert.ok(a.cli('confronta').ok);
});
caso('allegato rimandato con lo stesso nome: nuovo confronto', (a) => {
  a.cli('apri', 'redazione', 'prova'); const f = path.join(a.dir, 'c.txt'); fs.writeFileSync(f, 'Testo convertito.');
  a.hook('UserPromptSubmit', { prompt: '[File: Contratto.pdf; ref=x]' }); a.cli('documento', f, '--prima-versione', '--da', 'Contratto.pdf'); assert.doesNotMatch(a.cli('stato').testo, /non registrati/);
  a.hook('UserPromptSubmit', { prompt: 'corretto [File: Contratto.pdf; ref=y]' }); assert.match(a.cli('stato').testo, /non registrati: Contratto\.pdf/);
  const g = path.join(a.dir, 'Accordo.txt'); fs.writeFileSync(g, 'Accordo quadro fra le parti, prima stesura.'); a.cli('documento', '--nessuno', 'prova del test'); a.cli('documento', g, '--prima-versione');
  fs.writeFileSync(path.join(a.dir, 'Accordo.pdf'), '%PDF'); a.hook('UserPromptSubmit', { prompt: '[File: Accordo.pdf; ref=1]' }); a.cli('documento', '--nessuno', 'prova');
  a.hook('UserPromptSubmit', { prompt: 'nuova [File: Accordo.pdf; ref=2]' }); assert.match(a.cli('stato').testo, /non registrati: Accordo\.pdf/, 'anche se il progetto ha un file con lo stesso nome');
});
caso('prima versione: se un file somiglia serve un motivo, e l\'utente lo legge', (a) => {
  const base = 'Il fornitore consegna la merce entro dieci giorni e risponde dei vizi della merce.'; const f = (n, x) => { const p = path.join(a.dir, n); fs.writeFileSync(p, x); return p; };
  f('contratto-v1.txt', `${base} Paga una penale.`); const v2 = f('contratto-v2.txt', base);
  const no = a.cli('apri', 'documento-ricevuto', 'prova', '--documento', v2, '--prima-versione'); assert.ok(!no.ok); assert.match(no.testo, /contratto-v1/);
  assert.ok(a.cli('apri', 'documento-ricevuto', 'prova', '--documento', v2, '--prima-versione', 'altro cliente').ok); a.cli('confronta'); a.bozza('Va bene.'); a.giudici();
  assert.match(a.cli('consegna').testo, /Riporta all'utente: .*altro cliente/); assert.match(a.hook('Stop').systemMessage, /altro cliente/); assert.equal(a.hook('Stop'), null);
});
caso('nessuna versione precedente: l\'utente lo viene a sapere', (a) => {
  const f = path.join(a.dir, 'contratto-v2.txt'); fs.writeFileSync(f, 'Il fornitore consegna la merce.'); fs.writeFileSync(path.join(a.dir, 'contratto-v1.pdf'), '%PDF');
  a.cli('apri', 'documento-ricevuto', 'prova', '--documento', f, '--prima-versione'); a.cli('confronta'); a.bozza('Va bene.'); a.giudici(); assert.match(a.cli('consegna').testo, /nessuna versione precedente/);
});
caso('due documenti diversi: il giudice li legge entrambi, il confronto resta sul proprio', (a) => {
  const base = 'Il fornitore consegna la merce entro dieci giorni e risponde dei vizi della merce.'; const f = (n, x) => { const p = path.join(a.dir, n); fs.writeFileSync(p, x); return p; };
  a.cli('apri', 'documento-ricevuto', 'prova', '--documento', f('c1.txt', base), '--prima-versione'); a.cli('documento', f('c2.txt', `${base} Paga una penale.`)); a.cli('documento', f('polizza.txt', 'Assicurazione contro incendio e furto del magazzino centrale.'), '--prima-versione'); a.cli('documento', f('c3.txt', base));
  assert.match(a.cli('confronta').testo, /Tolto: "Paga una penale/); a.bozza('Va bene.');
  const legge = (...n) => ({ legge: n.map((x) => ['Read', { file_path: `/x/${x}` }]) });
  assert.match(a.agente('italian-legal-adversary', 'ESITO: OK', legge('01-confronto.md', '05-bozza.md')).reason, /polizza/);
  assert.equal(a.agente('italian-legal-adversary', 'ESITO: OK', legge('01-confronto.md', '05-bozza.md', 'v03-polizza.txt.md')), null);
});
caso('norme abbreviate e falsi amici', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); const dice = (b) => { a.bozza(b); return a.agente('italian-citation-specialist', 'NORME CITATE: NESSUNA\nESITO: OK'); };
  for (const b of ['Art. 1341 cod. civ.', 'Vedi art. 36 Cost.', 'Il Reg. UE 2016/679.', 'Lo Statuto dei lavoratori.', 'Il d.lgs. 81/2015.', 'La legge n. 604 del 1966.']) assert.equal(dice(b)?.decision, 'block', b);
  for (const b of ['Codice fiscale da indicare.', 'Come si legge nel punto 3.', 'Una cassa di vino.', 'Foro del Tribunale competente.', 'Ho letto le tue osservazioni.']) assert.equal(dice(b), null, b);
});
caso('pratiche: chiudi, abbandona per nome, riprendi', (a) => {
  a.cli('apri', 'redazione', 'caso-a'); a.bozza('x'); a.cli('apri', 'redazione', 'caso-b'); a.redatta(); a.giudici(); a.cli('consegna');
  assert.match(a.cli('chiudi').testo, /non concluse: .*caso-a/); assert.equal(a.hook('Stop'), null); a.cli('riprendi', 'caso-b');
  a.hook('UserPromptSubmit', { prompt: '/bettercallclaude-italia:regia-abbandona caso-a' }); assert.doesNotMatch(a.cli('stato').testo, /non concluse/); assert.match(a.cli('stato').testo, /caso-b/);
  a.cli('riprendi', 'caso-a'); a.cli('riprendi', 'caso-b'); assert.match(a.cli('stato').testo, /non concluse: .*caso-a/);
});
caso('versione vecchia rimandata: si vede cosa manca rispetto all\'ultima', (a) => {
  const base = 'Il fornitore consegna la merce entro dieci giorni e risponde dei vizi.'; const f = (n, x) => { const p = path.join(a.dir, n); fs.writeFileSync(p, x); return p; };
  a.cli('apri', 'documento-ricevuto', 'prova', '--documento', f('v1.txt', base), '--prima-versione'); a.cli('documento', f('v2.txt', `${base} Paga una penale per il ritardo.`)); a.cli('documento', f('v3.txt', base));
  assert.match(a.cli('confronta').testo, /Tolto: "Paga una penale/);
});
caso('articoli del contratto non sono norme', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.bozza('Chiediamo di ripristinare gli artt. 21, 25 e 28.');
  assert.equal(a.agente('italian-citation-specialist', 'ESITO: OK').decision, 'block');
  a.agente('italian-citation-specialist', 'NORME CITATE: NESSUNA\nESITO: OK'); assert.match(a.cli('stato').testo, /citazioni: ok/);
  a.bozza('Vedi art. 1382 c.c.'); assert.equal(a.agente('italian-citation-specialist', 'NORME CITATE: NESSUNA\nESITO: OK').decision, 'block');
});
caso('una nuova pratica non cancella una bocciatura', (a) => {
  const v = path.join(a.dir, 'v.txt'); fs.writeFileSync(v, 'Pago 10 euro.');
  a.cli('apri', 'documento-ricevuto', 'caso-a', '--documento', v, '--prima-versione'); a.cli('confronta'); a.bozza('Va bene.'); a.agente('italian-legal-adversary', 'ESITO: KO');
  assert.ok(!a.cli('apri', 'documento-ricevuto', 'caso-b', '--documento', v, '--prima-versione').ok);
  assert.ok(a.cli('apri', 'redazione', 'altro-tema').ok); assert.match(a.cli('stato').testo, /caso-a/); assert.ok(a.cli('riprendi', 'caso-a').ok); assert.match(a.cli('stato').testo, /controparte: ko/);
});
caso('pratica consegnata: gli agenti generici tornano liberi', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.giudici(); a.cli('consegna');
  assert.equal(a.hook('PreToolUse', { tool_name: 'Agent', tool_input: { subagent_type: 'Explore' } }), null);
  assert.equal(a.lancia('italian-legal-researcher'), null, 'gli esperti restano consultabili');
  assert.ok(a.cli('chiudi').ok); assert.doesNotMatch(JSON.stringify(a.hook('UserPromptSubmit', { prompt: 'x' })), /Pratica /);
});
caso('Stop: una shell in sottofondo non vale come verifica in corso', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.hook('SubagentStart', { agent_id: 'z', agent_type: `${BCC}italian-legal-researcher` });
  assert.equal(a.hook('Stop', { background_tasks: [{ id: 'b1', type: 'shell' }] }).decision, 'block');
  a.redatta(); a.agente('italian-legal-adversary', 'ESITO: KO'); a.hook('SubagentStart', { agent_id: 'z', agent_type: `${BCC}italian-citation-specialist` });
  assert.match(a.hook('Stop', { background_tasks: [{ id: 'z', type: 'subagent' }] }).systemMessage, /controparte: ko/);
  assert.match(a.hook('Stop', { background_tasks: [{ id: 'z', type: 'subagent' }] }).systemMessage, /in corso/);
});
caso('un\'altra sessione non fa perdere una bocciatura', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta();
  a.agente('italian-legal-adversary', 'ESITO: KO', { mentre: () => a.hook('SessionStart', { source: 'startup', session_id: 'altra' }) });
  assert.match(a.cli('stato').testo, /controparte: ko/);
});
test('comando senza radice del progetto: errore, non una pratica fuori posto', () => {
  const r = spawnSync('node', [CLI, 'apri', 'redazione', 'x'], { cwd: os.tmpdir(), env: { ...process.env, CLAUDE_PROJECT_DIR: '' }, encoding: 'utf8' });
  assert.equal(r.status, 1); assert.match(r.stderr, /--progetto/);
});
caso('citazioni scritte per esteso', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.bozza('Ai sensi dell\'articolo 1455 del codice civile e del decreto legislativo 231 del 2001.');
  assert.equal(a.agente('italian-citation-specialist', 'ESITO: OK').decision, 'block');
});
test('confronto .docx: note, intestazioni, caselle, simboli, revisioni', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'regia-d-')); try {
    const w = (n, corpo, altre = {}) => { const p = path.join(dir, n); fs.writeFileSync(p, docxParti({ 'word/document.xml': `<w:document><w:body>${corpo}</w:body></w:document>`, ...altre })); return p; };
    const r = (t, pr = '') => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t>${t}</w:t></w:r>`;
    const cambia = (nome, a, b) => assert.ok(!C.confronta(a, b).uguali, nome);
    const nota = (x) => ({ 'word/footnotes.xml': `<w:footnotes><w:footnote><w:p>${r(x)}</w:p></w:footnote></w:footnotes>` });
    cambia('nota', w('a.docx', '<w:p/>', nota('penale 100')), w('b.docx', '<w:p/>', nota('penale 900')));
    const testa = (x) => ({ 'word/header1.xml': `<w:hdr><w:p>${r(x)}</w:p></w:hdr>` });
    cambia('intestazione', w('a.docx', '<w:p/>', testa('canone 100')), w('b.docx', '<w:p/>', testa('canone 900')));
    cambia('commento', w('a.docx', `<w:p>${r('x')}</w:p>`), w('b.docx', `<w:p>${r('x')}</w:p>`, { 'word/comments.xml': `<w:comments><w:comment><w:p>${r('da rivedere')}</w:p></w:comment></w:comments>` }));
    const cas = (x) => `<w:p><w:r><mc:AlternateContent><mc:Choice><w:txbxContent><w:p>${r('box')}</w:p></w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent><w:p>${r('box')}</w:p></w:txbxContent></mc:Fallback></mc:AlternateContent></w:r>${r(x)}</w:p>`;
    assert.deepEqual(C.leggi(w('c.docx', cas('canone 100'))).paragrafi, ['box', 'canone 100']); cambia('dopo casella', w('a.docx', cas('canone 100')), w('b.docx', cas('canone 900')));
    assert.deepEqual(C.leggi(w('d.docx', `<w:p><w:pPr><w:rPr><w:del w:id="1"/></w:rPr></w:pPr>${r('Il canone e 900 euro')}<w:del w:id="2"><w:r><w:delText>via</w:delText></w:r></w:del></w:p>`)).paragrafi, ['Il canone e 900 euro']);
    const sym = (c) => `<w:p><w:r><w:sym w:font="Wingdings" w:char="${c}"/></w:r>${r('accetto')}</w:p>`; cambia('casella', w('a.docx', sym('F0A8')), w('b.docx', sym('F0FE')));
    const mod = (v) => `<w:p><w:r><w:fldChar><w:ffData><w:checkBox><w:default w:val="0"/>${v ? '<w:checked/>' : ''}</w:checkBox></w:ffData></w:fldChar></w:r>${r('accetto')}</w:p>`; cambia('modulo', w('a.docx', mod(0)), w('b.docx', mod(1)));
    cambia('trattino', w('a.docx', '<w:p><w:r><w:t>art. 2</w:t><w:noBreakHyphen/><w:t>3</w:t></w:r></w:p>'), w('b.docx', `<w:p>${r('art. 23')}</w:p>`));
    const b1 = w('a.docx', `<w:p>${r('resta')}${r('clausola', '<w:strike/>')}</w:p>`); const b2 = w('b.docx', `<w:p>${r('resta')}</w:p>`); assert.match(C.rapporto('a', 'b', C.confronta(b1, b2)), /era barrato[\s\S]*clausola/);
    assert.deepEqual(C.leggi(w('e.docx', `<w:p>${r('vigente', '<w:rPrChange w:id="3"><w:rPr><w:strike/></w:rPr></w:rPrChange>')}${r('tolto', '<w:strike/>')}</w:p>`)), { paragrafi: ['vigente'], barrati: ['tolto'], avvisi: [] });
  } finally { fs.rmSync(dir, { recursive: true }); }
});
test('confronto: 100 pagine molto modificate in tempi e memoria ragionevoli', () => {
  let x = 3; const n = (k) => { x = (x * 48271) % 2147483647; return x % k; };
  const a = Array.from({ length: 900 }, () => Array.from({ length: 50 }, () => `p${n(800)}`).join(' '));
  const b = a.map((p) => p.split(' ').map((w) => (n(100) < 8 ? `q${n(800)}` : w)).join(' '));
  const t0 = Date.now(); const d = C.differenzeTesti(a, b); assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`); assert.ok(d.length > 1000);
});
test('confronto: revisioni, barrato, formati, ricostruzione', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'regia-c-')); try {
    const f = path.join(dir, 'a.docx');
    fs.writeFileSync(f, docx(['<w:r><w:t>uno &amp; due</w:t></w:r><w:del w:id="1"><w:r><w:delText>via</w:delText></w:r></w:del><w:ins w:id="2"><w:r><w:t> tre</w:t></w:r></w:ins>', '<w:r><w:rPr><w:strike/></w:rPr><w:t>barrato</w:t></w:r>']));
    assert.deepEqual(C.leggi(f), { paragrafi: ['uno & due tre'], barrati: ['barrato'], avvisi: [] });
    assert.throws(() => C.leggi(path.join(dir, 'x.pdf')), /non confrontabile/);
    const w = path.join(dir, 'w.txt'); fs.writeFileSync(w, Buffer.from([0x70, 0xe8])); assert.deepEqual(C.leggi(w).paragrafi, ['pè']);
  } finally { fs.rmSync(dir, { recursive: true }); }
  let seme = 7; const r = (n) => { seme = (seme * 1103515245 + 12345) % 2147483648; return seme % n; };
  for (let i = 0; i < 3000; i += 1) {
    const a = Array.from({ length: r(12) }, () => 'abcd'[r(4)]); const b = Array.from({ length: r(12) }, () => 'abcd'[r(4)]);
    const d = C.differenze(a, b); const conta = (l) => [...l].sort().join('');
    // togliere da a e aggiungere da b deve lasciare lo stesso resto
    assert.equal(conta([...a, ...d.flatMap((x) => x.aggiunto)]), conta([...b, ...d.flatMap((x) => x.tolto)]));
    assert.equal(d.length === 0, a.join() === b.join());
  }
});
for (const [t, g, atteso] of [['gentile', 'caro', false], ['Cordiali saluti', 'Un cordiale saluto', false], ['ciao.', 'Ciao!', false], ['', 'cortesemente', false], ['Vi spettano', 'Ci spettano', true], ['a Rossi', 'per Rossi', true], ['-100', '100', true], ['lavoro autonomo', 'autonomo', true], ['versò', 'verso', true], ['>', '<', true], ['contratti distinti', 'contratti', true], ['', 'Distinti saluti', false], ['pago', 'verso', true], ['deve', 'può', true], ['', 'non', true], ['Cliente', 'Fornitore', true], ['trenta giorni con preavviso', 'sessanta giorni senza preavviso', true], ['mensile', 'annuale', true], ['almeno', 'massimo', true], ['100', '1.000', true], ['1.000', '1,000', true]]) {
  test(`merito: "${t}" -> "${g}" = ${atteso}`, () => assert.equal(C.toccaMerito({ tolto: C.parole(t), aggiunto: C.parole(g) }), atteso));
}

caso('piu\' ricercatori in parallelo non si sovrascrivono', (a) => {
  a.cli('apri', 'parere', 'prova');
  const id = (n) => ({ agent_id: `r${n}`, agent_type: `${BCC}italian-legal-researcher` });
  for (const n of [1, 2]) { assert.equal(a.lancia('italian-legal-researcher'), null); a.hook('SubagentStart', id(n)); }
  for (const n of [1, 2]) a.hook('SubagentStop', { ...id(n), last_assistant_message: `Domanda ${n}` });
  assert.match(fs.readFileSync(path.join(a.pratica(), '02-ricerca.md'), 'utf8'), /Domanda 1/);
  assert.match(fs.readFileSync(path.join(a.pratica(), '02-ricerca-2.md'), 'utf8'), /Domanda 2/);
});
caso('un fascicolo si registra all\'apertura e raggiunge l\'esperto con le regole comuni', (a) => {
  const f = path.join(a.dir, 'atti.md'); fs.writeFileSync(f, 'Primo motivo di ricorso.');
  assert.ok(a.cli('apri', 'trattativa', 'prova', '--allegato', f).ok);
  const m = a.hook('SubagentStart', { agent_id: 'x', agent_type: `${BCC}italian-legal-researcher` }).hookSpecificOutput.additionalContext;
  assert.match(m, /allegato-01-atti\.md/); assert.match(m, /Cita solo fonti che hai aperto/); assert.match(m, /cassazione\.sh/); assert.match(m, /forma neutra/);
  assert.ok(!a.cli('apri', 'accusa', 'altra', '--allegato').ok);
});
test('playbook, percorsi, tabella e agenti restano allineati', () => {
  const radice = path.join(__dirname, '..'); const modo = path.join(radice, 'skills/modo-avvocato');
  const percorsi = require('../regia/percorsi.json');
  const playbook = fs.readdirSync(path.join(modo, 'playbooks')).map((f) => f.replace(/\.md$/, '')).sort();
  const skill = fs.readFileSync(path.join(modo, 'SKILL.md'), 'utf8');
  const tabella = [...skill.matchAll(/^\|[^|]+\| `([a-z-]+)` \|$/gm)].map((x) => x[1]).sort();
  assert.deepEqual(tabella, playbook);
  for (const p of Object.keys(percorsi)) assert.ok(playbook.includes(p), `percorso senza playbook: ${p}`);
  const agenti = new Set(fs.readdirSync(path.join(radice, 'agents')).map((f) => /^name: (.+)$/m.exec(fs.readFileSync(path.join(radice, 'agents', f), 'utf8'))[1].trim()));
  Object.values(percorsi).flatMap((p) => p.passi).flatMap((x) => x.agenti || []).forEach((x) => assert.ok(agenti.has(x), x));
  for (const p of playbook) {
    const t = fs.readFileSync(path.join(modo, 'playbooks', `${p}.md`), 'utf8');
    for (const [, x] of t.matchAll(/`apri ([a-z-]+) /g)) assert.equal(x, p);
    for (const [, x] of t.matchAll(/`((?:italian|corporate|fiscal|compliance|data-protection|real-estate|procedure|risk)-[a-z-]+)`/g)) assert.ok(agenti.has(x), `${p}: ${x}`);
  }
});

const ric = (a, n) => { assert.equal(a.lancia('italian-legal-researcher'), null); a.hook('SubagentStart', { agent_id: n, agent_type: `${BCC}italian-legal-researcher` }); };
const finisce = (a, n, testo) => a.hook('SubagentStop', { agent_id: n, agent_type: `${BCC}italian-legal-researcher`, last_assistant_message: testo });
caso('il gruppo di ricercatori finisce quando finiscono tutti e vale quanto il peggiore', (a) => {
  for (const ordine of [['Trovato.', 'ESITO: ND'], ['ESITO: ND', 'Trovato.']]) {
    const slug = `g${ordine[0].length}`; a.cli('apri', 'parere', slug); ric(a, `${slug}1`); ric(a, `${slug}2`);
    finisce(a, `${slug}1`, ordine[0]); assert.match(a.cli('stato').testo, /Attendi gli esperti/);
    a.bozza('Pago.'); a.giudici(); assert.ok(!a.cli('consegna').ok);
    finisce(a, `${slug}2`, ordine[1]); assert.match(a.cli('stato').testo, /ricerca: nd/);
  }
});
caso('un ricercatore sparito non blocca la pratica', (a) => {
  a.cli('apri', 'parere', 'prova'); ric(a, 'x'); assert.equal(a.hook('Stop').decision, 'block'); assert.match(a.cli('stato').testo, /ricerca \(agente/);
});
caso('una ricerca impossibile si accetta come riserva', (a) => {
  a.cli('apri', 'contenzioso', 'prova'); a.agente('procedure-specialist', 'ESITO: ND'); a.redatta(); a.giudici(); assert.ok(!a.cli('consegna').ok);
  a.cli('attendi', 'Accetti?'); a.hook('Stop'); a.hook('UserPromptSubmit', { prompt: '/bettercallclaude-italia:regia-accetta' }); assert.match(a.cli('consegna').testo, /RISERVA.*procedura/);
});
caso('un documento in trattativa aggiunge il confronto e conserva la ricerca', (a) => {
  const f = path.join(a.dir, 'perizia.md'); fs.writeFileSync(f, 'Il perito conclude per il vizio.');
  a.cli('apri', 'trattativa', 'prova'); assert.ok(a.cli('documento', f, '--prima-versione').ok); a.cli('confronta'); a.bozza('Regge.'); a.giudici();
  assert.ok(!a.cli('consegna').ok); assert.match(a.cli('stato').testo, /- ricerca: da fare/);
});
caso('nessun file viene ignorato in silenzio', (a) => {
  for (const n of ['a.md', 'b.md']) fs.writeFileSync(path.join(a.dir, n), `Testo ${n}.`);
  const [x, y] = ['a.md', 'b.md'].map((n) => path.join(a.dir, n));
  assert.ok(!a.cli('apri', 'accusa', 'uno', '--allegato', x, y).ok); assert.ok(!a.cli('apri', 'accusa', 'due', '--allegati', x).ok);
  assert.ok(!a.cli('apri', 'documento-ricevuto', 'tre', '--documento', x, '--documento', y, '--prima-versione').ok);
  assert.ok(a.cli('apri', 'accusa', 'quattro', '--allegato', x, '--da', 'orig.pdf', '--allegato', y).ok); assert.ok(!a.cli('allegato', x, y).ok);
  assert.match(fs.readFileSync(path.join(a.pratica(), '.regia/eventi.jsonl'), 'utf8'), /"da":"orig.pdf"/);
});
caso('chi finisce dopo un cambio di pratica consegna alla propria', (a) => {
  a.cli('apri', 'parere', 'uno'); ric(a, 'r'); a.cli('apri', 'parere', 'due'); finisce(a, 'r', 'Trovato.');
  assert.match(a.cli('stato').testo, /ricerca: da fare/); assert.match(a.cli('riprendi', `bcc-output/${path.basename(a.pratica()).replace('due', 'uno')}`).testo, /ricerca: ok/);
});
caso('si cambia playbook sulla stessa pratica e viene dichiarato', (a) => {
  a.cli('apri', 'parere', 'prova'); assert.ok(!a.cli('percorso', 'prima-della-firma').ok); assert.ok(!a.cli('percorso', 'ritocco').ok);
  assert.ok(a.cli('percorso', 'impugnazione').ok); a.redatta(); a.giudici(); assert.match(a.cli('consegna').testo, /playbook cambiato da parere a impugnazione/);
});
caso('i consulenti ricevono regole e file', (a) => {
  a.cli('apri', 'parere', 'prova'); assert.match(a.hook('SubagentStart', { agent_id: 'c', agent_type: `${BCC}corporate-law-agent` }).hookSpecificOutput.additionalContext, /termini giuridici generici/);
});
caso('una ricerca di Cassazione non vale come decisione letta', (a) => {
  a.cli('apri', 'parere', 'prova'); a.redatta(); a.bozza('Cass. n. 99999/2024.');
  const legge = (c) => [['Read', { file_path: path.join(a.pratica(), '05-bozza.md') }], ['Bash', { command: c }]];
  assert.equal(a.agente('italian-citation-specialist', 'ESITO: OK', { legge: legge('sh "/x/cassazione.sh" cerca danno --materia civile') }).decision, 'block');
  assert.equal(a.agente('italian-citation-specialist', 'ESITO: OK', { legge: legge('sh "/x/cassazione.sh" leggi 3734/2024 --materia penale') }), null);
});
caso('dopo un ritocco consegnato si puo\' tornare a quel testo', (a) => {
  a.cli('apri', 'redazione', 'prova'); a.redatta(); a.giudici(); a.cli('consegna'); a.cli('ritocco');
  a.bozza('Pago 100 euro ex art. 1218 c.c. Grazie.'); assert.ok(a.cli('consegna').ok);
  a.bozza('Pago 900 euro ex art. 1218 c.c.'); assert.ok(!a.cli('consegna').ok);
  a.bozza('Pago 100 euro ex art. 1218 c.c. Grazie.'); assert.ok(a.cli('ritocco').ok); assert.ok(a.cli('consegna').ok);
});
for (const [x, y] of [['100 euro la giornata', '100 euro'], ['Non, accettiamo', 'Non accettiamo']]) test(`merito: "${x}" -> "${y}"`, () => assert.ok(C.differenzeTesti([x], [y]).some(C.toccaMerito)));

caso('dal secondo giro il giudice riceve verdetto precedente e modifiche', (a) => {
  const mandato = (id) => a.hook('SubagentStart', { agent_id: id, agent_type: `${BCC}italian-legal-adversary` }).hookSpecificOutput.additionalContext;
  a.cli('apri', 'parere', 'prova'); a.redatta(); a.agente('italian-legal-adversary', 'Penale troppo alta.\nESITO: KO');
  a.bozza('Pago 80 euro ex art. 1218 c.c.'); const m = mandato('secondo');
  assert.match(m, /giro successivo/); assert.match(m, /tolto "100", aggiunto "80"/);
  a.cli('allegato', (() => { const f = path.join(a.dir, 'nuovo.md'); fs.writeFileSync(f, 'Fatto nuovo.'); return f; })());
  a.agente('italian-legal-researcher', 'Ricerca aggiornata.');
  assert.doesNotMatch(mandato('terzo'), /giro successivo/, 'con atti nuovi si riparte da capo');
});
caso('un ND non vale come giro precedente', (a) => {
  a.cli('apri', 'parere', 'prova'); a.redatta(); a.agente('italian-legal-adversary', 'ESITO: ND'); a.bozza('Pago 80 euro ex art. 1218 c.c.');
  assert.doesNotMatch(a.hook('SubagentStart', { agent_id: 'x', agent_type: `${BCC}italian-legal-adversary` }).hookSpecificOutput.additionalContext, /giro successivo/);
});

caso('dopo due bocciature si consegna con riserve dichiarate, mai prima', (a) => {
  a.cli('apri', 'impugnazione', 'prova'); const boccia = () => { a.agente('italian-legal-adversary', 'ESITO: OK'); a.agente('italian-citation-specialist', 'ESITO: KO'); };
  a.bozza('Uno ex art. 1218 c.c.'); assert.ok(!a.cli('consegna', '--con-riserve').ok, 'senza verifiche'); boccia();
  assert.ok(!a.cli('consegna', '--con-riserve').ok, 'una sola bocciatura');
  a.bozza('Due ex art. 1218 c.c.'); assert.ok(!a.cli('consegna', '--con-riserve').ok, 'versione non ancora giudicata'); boccia();
  assert.match(a.cli('stato').testo, /--con-riserve/); assert.ok(!a.cli('consegna').ok);
  const r = a.cli('consegna', '--con-riserve'); assert.ok(r.ok); assert.match(r.testo, /CON RISERVA su: citazioni \(06-citazioni\.md\)/); assert.doesNotMatch(r.testo, /Consegna valida/); assert.equal(a.hook('Stop'), null);
  a.bozza('Tre ex art. 1218 c.c.'); assert.equal(a.hook('Stop').decision, 'block', 'le riserve valgono solo per quella versione');
});
caso('le riserve non coprono un giudice che non ha risposto', (a) => {
  a.cli('apri', 'impugnazione', 'prova'); for (const x of ['Uno', 'Due']) { a.bozza(`${x} ex art. 1218 c.c.`); a.agente('italian-citation-specialist', 'ESITO: KO'); }
  assert.ok(!a.cli('consegna', '--con-riserve').ok);
});
