'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./ricorso/contratti');
const F = require('./ricorso/fonti');
const N = require('./regia/nucleo');
const R = require('./regia/registro');
const { contesto } = require('./ricorso/esegui');

function esempio() {
  const passo = 'La prova sintetica richiede una verifica dei documenti.';
  const parere = () => ({ motivi: [{ id: 1, riga: 1, esito: 'accolto' }] });
  const giudizio = () => ({ motivi: [{ id: 1, esito: 'ok', riga: 1, prova: 'F1 riga 1', rilievo: '' }], residui: [] });
  return {
    atti: C.indicizza('Fascicolo inventato.'),
    piano: { motivi: [{ numero: '1', riga: 1 }] },
    raccolta: { fonti: [{ tipo: 'Cassazione', chiave: 'F1', testo: passo }, { tipo: 'Normattiva', chiave: 'F2', testo: passo }] },
    viste: [parere(), parere(), parere()],
    finale: { motivi: [{ id: 1, riga: 1, esito: 'accolto', ragione: 'tesi', obiezione: 'risposta',
      provaContraria: 1, limite: '', fonte: 'F1', passo }], azione: 'Rileggere' },
    giudizi: { controparte: giudizio(), citazioni: giudizio() },
  };
}

test('la consegna richiede tutte le prove dello stesso motivo', () => {
  assert.deepEqual(C.decidi(esempio()), []);
  for (const cambia of [
    x => { x.giudizi.citazioni.motivi[0].prova = 'F11'; }, x => x.raccolta.fonti.pop(),
    x => x.viste.pop(), x => x.viste[1].motivi.pop(), x => x.finale.motivi.pop(),
    x => { x.finale.motivi[0].riga = 8; }, x => { x.finale.motivi[0].limite = 'dato assente'; },
    x => { x.finale.motivi[0].fonte = 'F2'; }, x => { x.finale.motivi[0].passo = 'La fonte inesistente fornisce ragione alla parte'; },
    x => { x.finale.motivi[0].provaContraria = 0; }, x => { x.finale.motivi[0].ragione = 'Cass. 999/2000'; },
    x => x.giudizi.citazioni.residui.push('incerto'), x => { x.giudizi.controparte.motivi[0].esito = 'ko'; },
    x => { x.giudizi.citazioni.motivi[0].esito = 'nd'; }, x => { delete x.giudizi.citazioni; },
  ]) {
    const pratica = esempio();
    cambia(pratica);
    assert.ok(C.decidi(pratica).length, String(cambia));
  }
});

test('la lettura cieca esclude le conclusioni, il cambio esige un riesame nuovo concorde', () => {
  const x = esempio();
  assert.deepEqual(Object.keys(contesto('richiesta', x.atti, x.piano, x.raccolta)), ['richiesta','atti','motivi','fonti','data']);
  x.finale.motivi[0].esito = 'rigettato';
  assert.ok(C.decidi(x).length);
  x.riesame = structuredClone(x.viste[0]);
  assert.ok(C.decidi(x).length);
  x.riesame.motivi[0].esito = 'rigettato';
  assert.deepEqual(C.decidi(x), []);
});

test('la regia respinge riserve, accettazione e modifica della bozza dopo il controllo', () => {
  const mondo = { documento: 'atti', bozza: 'prima' };
  let s = N.applica(N.iniziale(), { tipo: 'apri', percorso: 'impugnazione' });
  s = N.applica(s, { tipo: 'istruttoria' });
  for (const passo of R.PERCORSI.impugnazione.passi) {
    s = N.applica(s, { tipo: 'motore', passo: passo.id, chiave: N.chiave(passo, mondo), esito: 'ok' });
  }
  assert.equal(N.decidiConsegna(s, R.PERCORSI, mondo).ok, false);
  assert.equal(N.riservabile(s, R.PERCORSI, mondo), false);
  s = N.applica(s, { tipo: 'verifica-ricorso', versione: N.versione(mondo), ok: true });
  assert.equal(N.decidiConsegna(s, R.PERCORSI, mondo).ok, true);
  assert.equal(N.decidiConsegna(s, R.PERCORSI, { ...mondo, bozza: 'seconda' }).ok, false);
  s = N.applica(s, { tipo: 'verifica-ricorso', versione: N.versione(mondo), ok: false });
  s = N.applica(s, { tipo: 'accetta' });
  assert.equal(N.decidiConsegna(s, R.PERCORSI, mondo).ok, false);
});

test('ricerca con lessico chiuso, data valida e articolo richiesto', () => {
  assert.deepEqual(F.termini('mutuo Alfa 500 segreto@example.invalid ipoteca'), ['mutuo','ipoteca']);
  assert.throws(() => F.dataValida('2026-02-31'));
  const html = '<div class="bodyTesto"><div>Art. 12.</div> Testo interamente inventato per testare la lettura.</div>Menu';
  assert.throws(() => F.articolo(html, '1'));
  assert.ok(!F.articolo(html, '12').includes('Menu'));
  assert.throws(() => F.articolo(html.slice(0, -10), '12'));
});

test('il suffisso non si perde nel passaggio tra URN e titolo su Normattiva', () => {
  const frase = '<div class="bodyTesto"><div>Art. 16-bis.</div> Testo inventato per un controllo del selettore.</div>';
  assert.ok(F.urlNorma({ codice: 'cp', numero: '16-bis' }, '2026-11-29').endsWith('~art16bis!vig=2026-11-29'));
  assert.ok(F.articolo(frase, '16-bis').includes('inventato'));
  assert.throws(() => F.articolo(frase, '16'));
  assert.throws(() => F.articolo(frase.replace('-bis', ''), '16-bis'));
});
