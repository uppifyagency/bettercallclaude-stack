'use strict';
/** Confronto deterministico fra versioni di un documento. Nessuna dipendenza, nessun modello. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/** Legge dallo ZIP le voci il cui nome supera il filtro, usando l'indice centrale. */
function vociZip(buf, filtro) {
  let fine = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 65557; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fine = i; break; }
  }
  if (fine < 0) throw new Error('il file non e\' un .docx valido');
  const voci = new Map();
  let p = buf.readUInt32LE(fine + 16);
  for (let n = buf.readUInt16LE(fine + 10); n > 0; n -= 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('indice del .docx danneggiato');
    const metodo = buf.readUInt16LE(p + 10);
    const lunNome = buf.readUInt16LE(p + 28);
    const locale = buf.readUInt32LE(p + 42);
    const nome = buf.toString('utf8', p + 46, p + 46 + lunNome);
    if (filtro(nome)) {
      const inizio = locale + 30 + buf.readUInt16LE(locale + 26) + buf.readUInt16LE(locale + 28);
      const dati = buf.subarray(inizio, inizio + buf.readUInt32LE(p + 20));
      if (metodo !== 0 && metodo !== 8) throw new Error(`compressione ${metodo} non supportata`);
      voci.set(nome, (metodo === 8 ? zlib.inflateRawSync(dati, { maxOutputLength: 200e6 }) : dati).toString('utf8'));
    }
    p += 46 + lunNome + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return voci;
}

function decodifica(t) {
  return t.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

const PARTI_TESTO = /^word\/(document|footnotes|endnotes|comments|header\d*|footer\d*)\.xml$/;
const SALTA = new Set(['w:del', 'w:moveFrom', 'w:rPrChange', 'w:pPrChange', 'w:tblPrChange', 'w:sectPrChange', 'mc:Fallback', 'w:instrText', 'w:delText']);

/** Testo di un .docx come lo legge chi accetta le revisioni; il testo barrato e' separato. */
function paragrafiDocx(buf) {
  const voci = vociZip(buf, (n) => PARTI_TESTO.test(n) || /^word\/media\//.test(n));
  if (!voci.has('word/document.xml')) throw new Error('"word/document.xml" manca nel .docx');
  const esito = { paragrafi: [], barrati: [], avvisi: [] };
  const nomi = [...voci.keys()].filter((n) => PARTI_TESTO.test(n)).sort((a, b) => (b === 'word/document.xml') - (a === 'word/document.xml') || a.localeCompare(b));
  nomi.forEach((n) => leggiParte(voci.get(n), esito));
  const immagini = [...voci.keys()].filter((n) => n.startsWith('word/media/')).length;
  if (immagini) esito.avvisi.push(`${immagini} immagini non lette: vanno guardate a occhio`);
  return esito;
}
/** Scorre i tag con una pila: i paragrafi possono contenere caselle con altri paragrafi. */
function leggiParte(xml, esito) {
  const pila = []; // paragrafi aperti
  let salta = 0; let barrato = false; let inTesto = false; let casella = false;
  const scrivi = (t) => { const p = pila[pila.length - 1]; if (p) p[barrato ? 'barrato' : 'testo'] += t; };
  for (const m of xml.matchAll(/<(\/?)([\w:]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    const [, chiude, tag, attributi, solo, testo] = m;
    if (testo !== undefined) { if (inTesto && !salta) scrivi(decodifica(testo)); continue; }
    if (SALTA.has(tag)) { if (!solo) salta += chiude ? -1 : 1; continue; }
    if (salta) continue;
    if (tag === 'w:p') {
      if (solo) continue;
      if (!chiude) { pila.push({ testo: '', barrato: '' }); continue; }
      const p = pila.pop();
      if (p && p.testo.trim()) esito.paragrafi.push(p.testo);
      if (p && p.barrato.trim()) esito.barrati.push(p.barrato.trim());
    } else if (tag === 'w:r') barrato = false;
    else if (tag === 'w:strike' || tag === 'w:dstrike') barrato = !/w:val="(?:0|false|off)"/.test(attributi);
    else if (tag === 'w:t' || tag === 'm:t') inTesto = !chiude && !solo;
    else if (/^w:(tab|br|cr)$/.test(tag) && !chiude) scrivi(' ');
    else if (tag === 'w:sym') scrivi(` [simbolo ${(attributi.match(/w:char="([^"]+)"/) || [])[1]}] `);
    else if (tag === 'w:noBreakHyphen') scrivi('-');
    else if (tag === 'w14:checked') scrivi(/val="(?:1|true)"/.test(attributi) ? ' [x] ' : ' [ ] ');
    else if (tag === 'w:checkBox') { if (chiude) scrivi(casella ? ' [x] ' : ' [ ] '); casella = false; }
    else if (tag === 'w:checked' || tag === 'w:default') casella = !/w:val="(?:0|false|off)"/.test(attributi);
  }
}

function testoSemplice(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
function leggi(file) {
  const est = path.extname(file).toLowerCase();
  if (est === '.docx') return paragrafiDocx(fs.readFileSync(file));
  if (['.md', '.txt', ''].includes(est)) {
    return { paragrafi: testoSemplice(fs.readFileSync(file)).split(/\r?\n/).filter((r) => r.trim()), barrati: [], avvisi: [] };
  }
  throw new Error(`formato ${est} non confrontabile: converti in .docx, .md o .txt e registra il file convertito`);
}

function parole(testo) {
  return testo.normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d\u00ab\u00bb]/g, '"')
    .split(/\s+/).filter(Boolean);
}

/** Differenze di Myers fra due elenchi: restituisce blocchi { tolto, aggiunto, prima }. */
function differenze(a, b) {
  let i0 = 0;
  while (i0 < a.length && i0 < b.length && a[i0] === b[i0]) i0 += 1;
  let ea = a.length; let eb = b.length;
  while (ea > i0 && eb > i0 && a[ea - 1] === b[eb - 1]) { ea -= 1; eb -= 1; }
  const A = a.slice(i0, ea); const B = b.slice(i0, eb);
  const max = A.length + B.length;
  const LIMITE = 1500; // oltre, il blocco viene mostrato intero: tutto tolto, tutto aggiunto
  const tracce = [];
  let v = new Map([[1, 0]]);
  let trovato = max === 0;
  for (let d = 0; d <= Math.min(max, LIMITE) && !trovato; d += 1) {
    tracce.push(new Map(v));
    for (let k = -d; k <= d; k += 2) {
      let x = (k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1))) ? v.get(k + 1) : v.get(k - 1) + 1;
      let y = x - k;
      while (x < A.length && y < B.length && A[x] === B[y]) { x += 1; y += 1; }
      v.set(k, x);
      if (x >= A.length && y >= B.length) { trovato = true; break; }
    }
  }
  if (!trovato) return [{ tolto: A, aggiunto: B, prima: a.slice(Math.max(0, i0 - 8), i0) }];
  const ops = [];
  let x = A.length; let y = B.length;
  for (let d = tracce.length - 1; d >= 0 && (x > 0 || y > 0); d -= 1) {
    const t = tracce[d]; const k = x - y;
    const kp = (k === -d || (k !== d && (t.get(k - 1) ?? -1) < (t.get(k + 1) ?? -1))) ? k + 1 : k - 1;
    const xp = d === 0 ? 0 : t.get(kp); const yp = d === 0 ? 0 : xp - kp;
    while (x > xp && y > yp && x > 0 && y > 0) { x -= 1; y -= 1; ops.push([' ', x, y]); }
    if (d === 0) break;
    if (x === xp) { y -= 1; ops.push(['+', x, y]); } else { x -= 1; ops.push(['-', x, y]); }
  }
  ops.reverse();
  const blocchi = []; let c = null;
  for (const [op, ia, ib] of ops) {
    if (op === ' ') { c = null; continue; }
    if (!c) { c = { tolto: [], aggiunto: [], prima: a.slice(Math.max(0, i0 + ia - 8), i0 + ia) }; blocchi.push(c); }
    if (op === '-') c.tolto.push(A[ia]); else c.aggiunto.push(B[ib]);
  }
  return blocchi;
}

/** Prima i paragrafi, poi le parole dentro quelli cambiati: regge documenti lunghi molto modificati. */
function differenzeTesti(prima, dopo) {
  const uniti = (l) => l.map((p) => parole(p).join(' '));
  return differenze(uniti(prima), uniti(dopo)).flatMap((b) => {
    const coppie = b.tolto.length === b.aggiunto.length ? b.tolto.map((t, i) => [t, b.aggiunto[i]]) : [[b.tolto.join(' '), b.aggiunto.join(' ')]];
    return coppie.flatMap(([t, g]) => differenze(parole(t), parole(g)).map((d) => ({ ...d, prima: d.prima.length ? d.prima : (b.prima[b.prima.length - 1] || '').split(' ').slice(-8) })));
  });
}

/** Le sole parole che un ritocco puo' cambiare. Tutto il resto riapre le verifiche. */
const CORTESIA = new Set(`un una il lo la i gli le e ed buongiorno buonasera caro cara cari gentile gentili gentilissimo gentilissima
 gentilmente egregio egregi spettabile cortese cortesi cortesia cortesemente piacere grazie ringrazio ringraziamo ringraziandovi ringraziarvi molto davvero saluto saluti salutiamo
 cordiale cordiali cordialmente cordialità lieto lieti lieta`.split(/\s+/));

/** Nel dubbio risponde si': il costo e' una verifica in piu', non una scadenza cambiata in silenzio. */
function toccaMerito(blocco) {
  // si toglie solo la punteggiatura: accenti, segni e simboli possono cambiare il senso ("verso"/"versò", ">"/"<")
  const contano = (l) => l.join(' ').toLowerCase().normalize('NFC').replace(/\b(?:distinti saluti|buona (?:giornata|serata))\b/g, ' ').split(/\s+/)
    .map((w) => (/^[«"(]*(?:non|no)[.,;:!?]/.test(w) ? w : w.replace(/^[.,;:!?"'()«»“”‘’…*_#]+|[.,;:!?"'()«»“”‘’…*_]+$/g, ''))).filter((w) => w && !CORTESIA.has(w)).join(' ');
  return contano(blocco.tolto) !== contano(blocco.aggiunto);
}

function confronta(prima, dopo) {
  const a = leggi(prima); const b = leggi(dopo);
  const blocchi = differenzeTesti(a.paragrafi, b.paragrafi);
  return { blocchi, barrati: b.barrati, spariti: a.barrati.filter((x) => !b.barrati.includes(x)), avvisi: b.avvisi, uguali: blocchi.length === 0 && a.barrati.join('\n') === b.barrati.join('\n') };
}

function rapporto(prima, dopo, esito) { // prima e dopo sono i nomi da mostrare
  const righe = [`# Confronto: ${dopo}`, '', `- Versione precedente: ${prima}`, `- Differenze: ${esito.blocchi.length}`,
    ...esito.avvisi.map((x) => `- Attenzione: ${x}`), ''];
  esito.blocchi.forEach((x, i) => {
    righe.push(`## ${i + 1}. Dopo le parole: "${x.prima.join(' ')}"`, '');
    if (x.tolto.length) righe.push(`- Tolto: "${x.tolto.join(' ')}"`);
    if (x.aggiunto.length) righe.push(`- Aggiunto: "${x.aggiunto.join(' ')}"`);
    righe.push('');
  });
  if (esito.barrati.length) righe.push('## Testo ancora barrato nella nuova versione', '', ...esito.barrati.map((x) => `- "${x}"`), '');
  if (esito.spariti.length) righe.push('## Testo che era barrato e ora non c\'e\' piu\'', '', ...esito.spariti.map((x) => `- "${x}"`), '');
  return righe.join('\n');
}

module.exports = { leggi, confronta, differenze, differenzeTesti, toccaMerito, rapporto, parole };
