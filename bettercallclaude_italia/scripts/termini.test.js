'use strict';
const { test } = require('node:test'); const assert = require('node:assert'); const { calcola, pasqua } = require('./termini');
const casi = [
  ['penale, domenica prorogata', { da: '2026-05-15', durata: '30g', rito: 'penale' }, '2026-06-15'],
  ['penale, agosto non contato', { da: '2026-07-10', durata: '30g', rito: 'penale' }, '2026-09-09'],
  ['penale, 45 giorni a cavallo di agosto', { da: '2026-07-10', durata: '45g', rito: 'penale' }, '2026-09-24'],
  ['penale, agosto contato se la sospensione non opera', { da: '2026-07-10', durata: '30g', rito: 'penale', feriale: false }, '2026-08-10'],
  ['amministrativo, 60 giorni a cavallo di agosto', { da: '2026-07-10', durata: '60g', rito: 'amministrativo' }, '2026-10-09'],
  ['il sabato si proroga nel civile', { da: '2026-01-08', durata: '30g', rito: 'civile' }, '2026-02-09'],
  ['il sabato non si proroga nel penale', { da: '2026-01-08', durata: '30g', rito: 'penale' }, '2026-02-07'],
  ['decorrenza in agosto: il primo giorno e\' il 1 settembre', { da: '2026-08-10', durata: '10g', rito: 'civile' }, '2026-09-10'],
  ['sei mesi con agosto in mezzo', { da: '2026-03-20', durata: '6m', rito: 'civile' }, '2026-10-21'],
  ['sei mesi senza agosto, fine mese', { da: '2026-08-31', durata: '6m', rito: 'civile', feriale: false }, '2027-03-01'],
  ['a ritroso il sabato si anticipa nel civile', { da: '2026-03-20', durata: '20g', rito: 'civile', ritroso: true }, '2026-02-27'],
  ['a ritroso agosto non si conta', { da: '2026-09-10', durata: '20g', rito: 'civile', ritroso: true }, '2026-07-21'],
  ['lunedi\' dell\'Angelo', { da: '2026-03-07', durata: '30g', rito: 'penale' }, '2026-04-07'],
];
for (const [n, x, y] of casi) test(n, () => assert.equal(calcola(x).scadenza, y));
test('pasqua', () => assert.deepEqual([2024, 2025, 2026, 2027].map((a) => pasqua(a).toISOString().slice(0, 10)), ['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28']));
test('dati sbagliati fermano il calcolo', () => { for (const x of [{ da: '2026-02-30', durata: '30g', rito: 'civile' }, { da: '2026-02-01', durata: '30', rito: 'civile' }, { da: '2026-02-01', durata: '30g', rito: 'x' }]) assert.throws(() => calcola(x)); });
