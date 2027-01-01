'use strict';
/** Lettura e scrittura della pratica su disco. Il registro e' in sola aggiunta: una riga per evento. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const nucleo = require('./nucleo');

const PERCORSI = require('../../regia/percorsi.json');
const ESCLUSI = /^\.|^~\$/;

function attiva(progetto) {
  const f = path.join(progetto, 'bcc-output', '.regia-attiva');
  if (!fs.existsSync(f)) return null;
  return cartellaDi(progetto, fs.readFileSync(f, 'utf8').trim());
}
function cartellaDi(progetto, nome) {
  const cartella = path.join(progetto, 'bcc-output', nome);
  return nome && path.basename(nome) === nome && fs.existsSync(path.join(cartella, '.regia')) ? cartella : null;
}
/** Tutte le pratiche del progetto, compresa quella attiva. */
function pratiche(progetto) {
  const d = path.join(progetto, 'bcc-output');
  return fs.existsSync(d) ? fs.readdirSync(d).map((n) => cartellaDi(progetto, n)).filter(Boolean) : [];
}
function imposta(progetto, nome) {
  const f = path.join(progetto, 'bcc-output', '.regia-attiva');
  if (nome) fs.writeFileSync(f, `${nome}\n`); else fs.rmSync(f, { force: true });
}

function impronta(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
}
function elenco(dir, filtro) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => !ESCLUSI.test(f) && filtro(f)).sort().map((f) => path.join(dir, f));
}
const bozze = (cartella) => elenco(cartella, (f) => /^05-bozza.*\.(md|txt|docx)$/i.test(f));
const documenti = (cartella) => elenco(path.join(cartella, 'documenti'), () => true);

function insieme(files) {
  if (!files.length) return null;
  const h = crypto.createHash('sha256');
  files.forEach((f) => h.update(`${path.basename(f)}\0${impronta(f)}\0`));
  return h.digest('hex').slice(0, 16);
}
function mondo(cartella) {
  return { documento: insieme(documenti(cartella)), bozza: insieme(bozze(cartella)) };
}

const fileEventi = (cartella) => path.join(cartella, '.regia', 'eventi.jsonl');
function scrivi(cartella, evento) {
  // una sola scrittura in aggiunta: gli hook di piu' agenti girano in parallelo
  fs.appendFileSync(fileEventi(cartella), `${JSON.stringify({ ora: new Date().toISOString(), ...evento })}\n`);
}
function eventi(cartella) {
  let illeggibili = 0;
  const lista = fs.readFileSync(fileEventi(cartella), 'utf8').split('\n').filter((x) => x.trim()).flatMap((x) => {
    try { return [JSON.parse(x)]; } catch { illeggibili += 1; return []; }
  });
  return { lista, illeggibili };
}
function leggiStato(cartella) {
  const { lista, illeggibili } = eventi(cartella);
  const s = lista.reduce(nucleo.applica, nucleo.iniziale());
  if (!PERCORSI[s.percorso]) throw new Error('registro della pratica senza un percorso valido');
  return { stato: s, illeggibili, abbandonata: (lista.filter((e) => /^(abbandonata|ripresa)$/.test(e.tipo)).pop() || {}).tipo === 'abbandonata', dichiarazioni: lista.filter((e) => e.dichiarazione).map((e) => e.dichiarazione) };
}

module.exports = { PERCORSI, attiva, cartellaDi, pratiche, eventi, imposta, mondo, bozze, documenti, scrivi, leggiStato, impronta };
