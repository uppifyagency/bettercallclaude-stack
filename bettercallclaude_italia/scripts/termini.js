#!/usr/bin/env node
'use strict';
/**
 * Calcolo locale dei termini processuali, con ogni passaggio stampato.
 *   termini.js --da 2026-07-10 --durata 30g --rito penale [--a-ritroso] [--senza-feriale] [--liberi]
 * durata: 30g, 6m, 1a. rito: civile, penale, amministrativo.
 * Non decide se la sospensione feriale si applica alla materia: lo decide chi legge la norma.
 */
const G = 86400000;
const data = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); const d = m && new Date(`${s}T00:00:00Z`);
  if (!d || Number.isNaN(+d) || iso(d) !== s) throw new Error(`data non valida: ${s}. Formato AAAA-MM-GG`);
  return d;
};
function iso(d) { return d.toISOString().slice(0, 10); }
const piu = (d, n) => new Date(+d + n * G);
const agosto = (d) => d.getUTCMonth() === 7;
const GIORNI = ['domenica', 'lunedi\'', 'martedi\'', 'mercoledi\'', 'giovedi\'', 'venerdi\'', 'sabato'];
const mostra = (d) => `${GIORNI[d.getUTCDay()]} ${iso(d).split('-').reverse().join('/')}`;

function pasqua(a) {
  const c = a % 19; const s = Math.floor(a / 100); const n = Math.floor((s - 17) / 25);
  let i = (s - Math.floor(s / 4) - Math.floor((s - n) / 3) + 19 * c + 15) % 30;
  i -= Math.floor(i / 28) * (1 - Math.floor(i / 28) * Math.floor(29 / (i + 1)) * Math.floor((21 - c) / 11));
  const j = (a + Math.floor(a / 4) + i + 2 - s + Math.floor(s / 4)) % 7; const l = i - j;
  const mese = 3 + Math.floor((l + 40) / 44); return new Date(Date.UTC(a, mese - 1, l + 28 - 31 * Math.floor(mese / 4)));
}
const FISSI = ['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '11-01', '12-08', '12-25', '12-26'];
function festivo(d) {
  const a = d.getUTCFullYear(); const g = iso(d).slice(5);
  return d.getUTCDay() === 0 || FISSI.includes(g) || (g === '10-04' && a >= 2026) || iso(d) === iso(piu(pasqua(a), 1));
}
function aggiungiMesi(d, n) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const ultimo = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d.getUTCDate(), ultimo)));
}
function calcola({ da, durata, rito, ritroso = false, feriale = true, liberi = false }) {
  if (!['civile', 'penale', 'amministrativo'].includes(rito)) throw new Error('rito: civile, penale o amministrativo');
  const m = /^(\d+)([gma])$/.exec(durata || ''); if (!m || !+m[1]) throw new Error('durata: 30g, 6m oppure 1a');
  const passi = []; const verso = ritroso ? -1 : 1; let d = data(da); const n = +m[1] + (liberi && m[2] === 'g' ? 1 : 0);
  passi.push(`parte da ${mostra(d)}, giorno non contato${liberi ? '; giorni liberi: non si conta nemmeno l\'ultimo' : ''}`);
  if (m[2] === 'g') {
    let sospesi = 0;
    for (let k = 0; k < n;) { d = piu(d, verso); if (feriale && agosto(d)) sospesi += 1; else k += 1; }
    if (sospesi) passi.push(`${sospesi} giorni di agosto non contati`);
  } else {
    if (feriale && agosto(d)) { d = new Date(Date.UTC(d.getUTCFullYear(), 7, ritroso ? 1 : 31)); passi.push(`decorrenza in agosto spostata a ${mostra(d)}: verifica questo punto sulla giurisprudenza`); }
    const inizio = d; d = aggiungiMesi(d, verso * n * (m[2] === 'a' ? 12 : 1)); passi.push(`stesso giorno del mese di arrivo: ${mostra(d)}`);
    if (feriale) {
      for (let a = Math.min(inizio.getUTCFullYear(), d.getUTCFullYear()); a <= Math.max(inizio.getUTCFullYear(), d.getUTCFullYear()) + 1; a += 1) {
        const [x, y] = [new Date(Date.UTC(a, 7, 1)), new Date(Date.UTC(a, 7, 31))];
        if (ritroso ? (d <= y && inizio > y) : (d >= x && inizio < x)) { d = piu(d, 31 * verso); passi.push(`agosto ${a}: 31 giorni in piu', ${mostra(d)}`); }
      }
    }
  }
  const slitta = (x) => festivo(x) || (x.getUTCDay() === 6 && rito !== 'penale');
  const prima = d; while (slitta(d)) d = piu(d, verso);
  if (+prima !== +d) passi.push(`${mostra(prima)} e' festivo${rito === 'penale' ? '' : ' o sabato'}: ${ritroso ? 'si anticipa' : 'si proroga'} a ${mostra(d)}`);
  return { scadenza: iso(d), testo: mostra(d), passi };
}
module.exports = { calcola, festivo, pasqua };
if (require.main === module) {
  try {
    const a = process.argv.slice(2); const o = {}; const nomi = { '--da': 'da', '--durata': 'durata', '--rito': 'rito' };
    for (let i = 0; i < a.length; i += 1) {
      if (nomi[a[i]]) { o[nomi[a[i]]] = a[i + 1]; i += 1; } else if (a[i] === '--a-ritroso') o.ritroso = true; else if (a[i] === '--senza-feriale') o.feriale = false; else if (a[i] === '--liberi') o.liberi = true; else throw new Error(`argomento non riconosciuto: ${a[i]}`);
    }
    const r = calcola(o);
    process.stdout.write(`Scadenza: ${r.testo}\n${r.passi.map((x) => `- ${x}`).join('\n')}\nNon considera patroni, rinvii eccezionali o discipline speciali.\n`);
  } catch (err) { process.stderr.write(`${err.message}\n`); process.exitCode = 1; }
}
