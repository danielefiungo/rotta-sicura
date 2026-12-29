/**
 * Compone e sintetizza tutta la musica e gli effetti di Rotta sicura, senza campioni esterni.
 * Uso: npm run audio   (serve ffmpeg con libmp3lame nel PATH; i file generati sono già inclusi)
 *      npm run audio -- tema     rigenera solo una voce: tema, ritmo o effetti
 *
 * I loop sono circolari: la coda delle ultime note rientra all'inizio. Il file contiene
 * ANTICIPO secondi in più prima e dopo, così il punto di ripetizione resta esatto anche se
 * la codifica MP3 aggiunge un piccolo ritardo.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANTICIPO, BATTUTE, BPM, DURATA_MUSICA, DURATA_PARTE, PARTI } from '../src/audio/suono.ts';

const F = 44100;
/** Un ottavo: ce ne sono sei per battuta, tre per movimento. */
const OTTAVO = 60 / BPM / 3;
const uscita = new URL('../public/audio/', import.meta.url).pathname;

let seme = 20260417;
const caso = (): number => {
  seme = (Math.imul(seme, 1664525) + 1013904223) >>> 0;
  return seme / 2 ** 32;
};
const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

type Traccia = { s: Float32Array; d: Float32Array };
const traccia = (sec: number): Traccia => ({ s: new Float32Array(Math.round(sec * F)), d: new Float32Array(Math.round(sec * F)) });

/** Somma una voce mono; `giro` la fa rientrare dall'inizio. */
function metti(t: Traccia, v: Float32Array, inizio: number, vol: number, pan = 0, giro = true): void {
  const o = Math.round(inizio * F);
  const n = t.s.length;
  const l = vol * Math.cos(((pan + 1) * Math.PI) / 4);
  const r = vol * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < v.length; i++) {
    let k = o + i;
    if (k >= n) {
      if (!giro) return;
      k %= n;
    }
    t.s[k]! += v[i]! * l;
    t.d[k]! += v[i]! * r;
  }
}

/* ------------------------------------------------------------- strumenti */

/** Corda pizzicata (Karplus-Strong) con attacco ammorbidito. */
function pizzicato(f: number, dur: number, brillantezza = 0.45): Float32Array {
  const n = Math.round(dur * F);
  const p = Math.max(2, Math.round(F / f));
  // La corda ha un periodo intero di campioni: si rilegge a passo frazionario per intonarla.
  const passo = (f * (p + 0.5)) / F;
  const corda = Float32Array.from({ length: p }, () => caso() * 2 - 1);
  for (let k = 0; k < 3; k++) for (let i = 0; i < p; i++) corda[i] = corda[i]! * brillantezza + corda[(i + 1) % p]! * (1 - brillantezza);
  const grezza = new Float32Array(Math.ceil(n * passo) + 2);
  let prima = 0;
  for (let i = 0; i < grezza.length; i++) {
    const v = corda[i % p]!;
    corda[i % p] = 0.4985 * (v + corda[(i + 1) % p]!) * (f > 200 ? 0.997 : 0.9995);
    prima += (v - prima) * 0.35;
    grezza[i] = prima;
  }
  return Float32Array.from({ length: n }, (_, i) => {
    const q = i * passo;
    const k = Math.floor(q);
    const v = grezza[k]! + (grezza[k + 1]! - grezza[k]!) * (q - k);
    return v * Math.min(1, i / 90) * Math.exp((-2.2 * i) / n) * Math.min(1, (n - i) / 800);
  });
}

/** Marimba morbida: fondamentale e due parziali che si spengono in fretta. */
function marimba(f: number, dur: number): Float32Array {
  const n = Math.round(dur * F);
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / F;
    const w = 2 * Math.PI * f * t;
    return (Math.sin(w) * Math.exp(-t * 4.2) + 0.22 * Math.sin(w * 3.93) * Math.exp(-t * 14) + 0.06 * Math.sin(w * 9.2) * Math.exp(-t * 40)) *
      Math.min(1, i / 110) * Math.min(1, (n - i) / 600);
  });
}

function campana(f: number, dur: number, decadimento = 3): Float32Array {
  const n = Math.round(dur * F);
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / F;
    return (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 4) + 0.12 * Math.sin(2 * Math.PI * f * 3.01 * t) * Math.exp(-t * 9)) *
      Math.exp(-t * decadimento) * Math.min(1, i / 160) * Math.min(1, (n - i) / 800);
  });
}

const TAVOLA = 2048;
const tavole = new Map<string, Float32Array>();
/** Un periodo d'onda con le armoniche volute, senza andare oltre ciò che il file può contenere. */
function tavola(nome: string, f: number, peso: (armonica: number, hz: number) => number): Float32Array {
  const chiave = `${nome}:${f.toFixed(2)}`;
  let t = tavole.get(chiave);
  if (!t) {
    t = new Float32Array(TAVOLA);
    let somma = 0;
    for (let k = 1; k * f < 9500 && k < 60; k++) {
      const p = peso(k, k * f);
      somma += p * p;
      for (let i = 0; i < TAVOLA; i++) t[i]! += p * Math.sin((2 * Math.PI * k * i) / TAVOLA + k * k * 0.7);
    }
    const g = 1 / Math.sqrt(somma);
    for (let i = 0; i < TAVOLA; i++) t[i]! *= g;
    tavole.set(chiave, t);
  }
  return t;
}
const leggi = (t: Float32Array, giri: number): number => {
  const q = (giri - Math.floor(giri)) * TAVOLA;
  const i = Math.floor(q);
  return t[i]! + (t[(i + 1) % TAVOLA]! - t[i]!) * (q - i);
};
const campanile = (hz: number, centro: number, largo: number): number => 1 / (1 + ((hz - centro) / largo) ** 2);

/** Fisarmonica: due ance appena scordate che battono fra loro, una terza all'ottava sotto, e il mantice. */
function fisarmonica(f: number, dur: number, corpo = 0.35): Float32Array {
  const n = Math.round(dur * F);
  const t = tavola('ancia', f, (k, h) => (1 / k ** 0.85) * (k % 2 ? 1 : 0.8) * (0.35 + campanile(h, 1500, 1300)) / (1 + (h / 5200) ** 4));
  const g = tavola('ancia', f / 2, (k, h) => (1 / k) / (1 + (h / 2600) ** 4));
  const fase = [caso(), caso(), caso()];
  return Float32Array.from({ length: n }, (_, i) => {
    const q = i / F;
    const mantice = Math.min(1, i / 700) * (0.78 + 0.22 * Math.exp(-q * 9)) * Math.min(1, (n - i) / 1500);
    return (0.5 * leggi(t, f * 1.0032 * q + fase[0]!) + 0.5 * leggi(t, f * 0.9972 * q + fase[1]!) + corpo * leggi(g, (f / 2) * q + fase[2]!)) * mantice;
  });
}

/** Sezione d'archi: quattro arcate appena scordate. Corta e nervosa nel galoppo, larga e vibrata nel canto. */
function archi(f: number, dur: number, attacco = 0.03, coda = 0.05): Float32Array {
  const n = Math.round((dur + coda) * F);
  const t = tavola('arco', f, (k, h) => (1 / k) * (0.6 + 0.7 * campanile(h, 480, 260) + 0.5 * campanile(h, 1150, 500) + 0.5 * campanile(h, 2700, 900)) / (1 + (h / 5600) ** 4));
  const out = new Float32Array(n);
  for (const cent of [-10, -4, 3, 9]) {
    const [vib, quando] = [5 + caso() * 1.1, caso() * 0.012 * F];
    let giri = caso();
    for (let i = 0; i < n; i++) {
      const q = i / F;
      giri += (f * 2 ** (cent / 1200) * (1 + 0.0045 * Math.min(1, Math.max(0, q - 0.12) * 5) * Math.sin(2 * Math.PI * vib * q))) / F;
      out[i]! += 0.27 * leggi(t, giri) * Math.min(1, Math.max(0, i - quando) / (attacco * F));
    }
  }
  return out.map((v, i) => v * Math.min(1, (n - i) / ((coda + 0.03) * F)));
}

/** Corni: più si spinge, più il suono si apre e diventa di metallo. */
function corno(f: number, dur: number): Float32Array {
  const n = Math.round((dur + 0.08) * F);
  const scuro = tavola('corno scuro', f, (k) => 1 / k ** 1.8);
  const chiaro = tavola('corno chiaro', f, (k, h) => (1 / k ** 0.6) / (1 + (h / 2600) ** 3));
  const out = new Float32Array(n);
  for (const cent of [-6, 0, 7]) {
    let giri = caso();
    for (let i = 0; i < n; i++) {
      const q = i / F;
      giri += (f * 2 ** (cent / 1200) * (1 - 0.012 * Math.exp(-q * 30) + 0.0025 * Math.min(1, q * 2) * Math.sin(2 * Math.PI * 5.1 * q))) / F;
      const spinta = Math.min(1, q / 0.05) * (0.5 + 0.5 * Math.exp(-q * 5));
      out[i]! += 0.36 * (leggi(scuro, giri) * (1 - 0.6 * spinta) + leggi(chiaro, giri) * 0.75 * spinta);
    }
  }
  return out.map((v, i) => v * Math.min(1, i / 1500) * Math.min(1, (n - i) / 4200));
}

/** La ciurma: cinque voci d'uomo che tengono una «o», mai del tutto intonate né insieme. */
function ciurma(f: number, dur: number): Float32Array {
  const n = Math.round(dur * F);
  const t = tavola('voce', f, (k, h) => (1 / k ** 0.9) * (0.05 + 1.3 * campanile(h, 430, 110) + 0.8 * campanile(h, 830, 130) + 0.16 * campanile(h, 2500, 260)));
  const out = new Float32Array(n);
  for (const cent of [-13, -6, 1, 7, 14]) {
    const nota = f * 2 ** (cent / 1200);
    const via = Math.round(caso() * 0.028 * F);
    const [fase, vib, quanto] = [caso(), 4.6 + caso() * 1.2, 0.0025 + caso() * 0.002];
    let giri = fase;
    for (let i = via; i < n; i++) {
      const q = (i - via) / F;
      giri += (nota * (1 - 0.03 * Math.exp(-q * 28) + quanto * Math.min(1, q * 4) * Math.sin(2 * Math.PI * vib * q))) / F;
      out[i]! += 0.3 * leggi(t, giri) * Math.min(1, (i - via) / 1500) * Math.min(1, (n - i) / 2600);
    }
  }
  return out;
}

/** Grido di gabbiano: un salto in su e una planata, con le armoniche un po' rauche. */
function gabbiano(alto: number, dur: number): Float32Array {
  const n = Math.round(dur * F);
  let fase = 0;
  return Float32Array.from({ length: n }, (_, i) => {
    const x = i / n;
    fase += (2 * Math.PI * alto * (x < 0.18 ? 0.72 + 1.55 * x : 1 - 0.42 * ((x - 0.18) / 0.82) ** 1.3)) / F;
    return (Math.sin(fase) + 0.55 * Math.sin(2 * fase + 0.5) + 0.3 * Math.sin(3 * fase)) * (1 + 0.25 * Math.sin((2 * Math.PI * 38 * i) / F)) * Math.min(1, x / 0.08) * (1 - x) ** 1.2;
  });
}

/** Rumore filtrato. Con `giro` il filtro parte già a regime e il loop non ha gradini. */
function rumore(n: number, basso: number, alto: number, giro = false): Float32Array {
  const grezzo = Float32Array.from({ length: n }, () => caso() * 2 - 1);
  const a = 1 - Math.exp((-2 * Math.PI * alto) / F);
  const b = 1 - Math.exp((-2 * Math.PI * basso) / F);
  const out = new Float32Array(n);
  let l1 = 0, l2 = 0, h = 0;
  for (let k = giro ? -n : 0; k < n; k++) {
    l1 += (grezzo[(k + n) % n]! - l1) * a;
    l2 += (l1 - l2) * a;
    h += (l2 - h) * b;
    if (k >= 0) out[k] = l2 - h;
  }
  return out;
}

/** Riverbero da stiva grande. Fa due giri del brano: al secondo la coda della fine è già sotto l'inizio. */
function riverbero(t: Traccia, quanto: number): void {
  const n = t.s.length;
  const canale = (x: Float32Array, spinta: number): Float32Array => {
    const out = new Float32Array(n);
    const pettini = [1687, 1931, 2203, 2539].map((l) => ({ m: new Float32Array(l + spinta), i: 0, filtro: 0 }));
    const passa = [677, 241].map((l) => ({ m: new Float32Array(l + spinta), i: 0 }));
    for (let k = 0; k < 2 * n; k++) {
      const v = x[k % n]!;
      let y = 0;
      for (const p of pettini) {
        const u = p.m[p.i]!;
        p.filtro += (u - p.filtro) * 0.42;
        p.m[p.i] = v + p.filtro * 0.83;
        p.i = (p.i + 1) % p.m.length;
        y += u;
      }
      for (const p of passa) {
        const u = p.m[p.i]!;
        p.m[p.i] = y + u * 0.5;
        y = u - p.m[p.i]! * 0.5;
        p.i = (p.i + 1) % p.m.length;
      }
      if (k >= n) out[k - n] = y * 0.25;
    }
    return out;
  };
  const [s, d] = [canale(t.s, 0), canale(t.d, 37)];
  for (let i = 0; i < n; i++) {
    t.s[i]! += quanto * s[i]!;
    t.d[i]! += quanto * d[i]!;
  }
}

function normalizza(t: Traccia, picco: number): Traccia {
  let m = 0;
  for (let i = 0; i < t.s.length; i++) m = Math.max(m, Math.abs(t.s[i]!), Math.abs(t.d[i]!));
  for (let i = 0; i < t.s.length; i++) {
    t.s[i]! *= picco / m;
    t.d[i]! *= picco / m;
  }
  return t;
}

/* ----------------------------------------------------------- composizione */

// Musica da avventura di pirati, originale: 6/8 veloce in re minore. Gli archi bassi galoppano sotto a tutto;
// il tema lo portano violini e fisarmonica, poi i corni e la ciurma. In mezzo una strofa furtiva a chiamata e
// risposta, un canto largo dei corni e un agguato di soli tamburi e contrabbassi. Nel secondo movimento canta la
// ciurma, si balla una giga e parte la caccia; il terzo comincia di notte, sottovoce, e torna al tema un tono sopra.
// Accordi: fondamentale del basso (MIDI) e tre note per l'accompagnamento.
const ACCORDI = {
  Dm: [38, [62, 65, 69]], Bb: [34, [62, 65, 70]], C: [36, [60, 64, 67]], F: [41, [60, 65, 69]], Gm: [43, [62, 67, 70]], A: [33, [61, 64, 69]],
  Am: [33, [60, 64, 69]], Eb: [39, [63, 67, 70]],
} satisfies Record<string, [number, number[]]>;
type Accordo = keyof typeof ACCORDI;
/** Battuta della sezione, ottavo di partenza, nota MIDI, durata in ottavi. */
type Nota = readonly [number, number, number, number];

// Un salto in su e una discesa di corsa, poi lo stesso gesto un gradino sotto: si riconosce dalla prima battuta.
const TEMA: readonly Nota[] = [
  [0, 0, 74, 2], [0, 2, 81, 1], [0, 3, 79, 1], [0, 4, 77, 1], [0, 5, 76, 1],
  [1, 0, 77, 2], [1, 2, 74, 1], [1, 3, 69, 3],
  [2, 0, 70, 2], [2, 2, 77, 1], [2, 3, 76, 1], [2, 4, 74, 1], [2, 5, 72, 1],
  [3, 0, 76, 2], [3, 2, 72, 1], [3, 3, 67, 3],
  [4, 0, 74, 2], [4, 2, 81, 1], [4, 3, 79, 1], [4, 4, 77, 1], [4, 5, 76, 1],
  [5, 0, 79, 2], [5, 2, 81, 1], [5, 3, 82, 2], [5, 5, 79, 1],
  [6, 0, 81, 1], [6, 1, 79, 1], [6, 2, 77, 1], [6, 3, 76, 2], [6, 5, 73, 1],
  [7, 0, 74, 3], [7, 3, 74, 2],
];
// Strofa furtiva: passi in punta di piedi, con il semitono che scivola.
const CHIAMATA: readonly Nota[] = [
  [0, 0, 74, 1], [0, 1, 73, 1], [0, 2, 74, 1], [0, 3, 77, 2], [0, 5, 74, 1],
  [1, 0, 69, 1], [1, 1, 68, 1], [1, 2, 69, 1], [1, 3, 74, 3],
  [4, 0, 77, 1], [4, 1, 76, 1], [4, 2, 77, 1], [4, 3, 81, 2], [4, 5, 77, 1],
  [5, 0, 79, 1], [5, 1, 77, 1], [5, 2, 76, 1], [5, 3, 72, 3],
];
const RISPOSTA: readonly Nota[] = [
  [2, 0, 57, 2], [2, 2, 57, 1], [2, 3, 61, 2], [2, 5, 64, 1],
  [3, 0, 64, 2], [3, 2, 62, 1], [3, 3, 61, 2],
  [6, 0, 58, 2], [6, 2, 58, 1], [6, 3, 62, 2], [6, 5, 65, 1],
  [7, 0, 64, 3], [7, 3, 61, 1], [7, 4, 64, 1], [7, 5, 61, 1],
];
// Mare aperto: note lunghe dei corni sopra il galoppo.
const LARGO: readonly Nota[] = [
  [0, 0, 62, 3], [0, 3, 65, 3],
  [1, 0, 72, 5], [1, 5, 69, 1],
  [2, 0, 67, 3], [2, 3, 64, 2], [2, 5, 67, 1],
  [3, 0, 69, 6],
  [4, 0, 70, 3], [4, 3, 74, 3],
  [5, 0, 72, 4], [5, 4, 69, 1], [5, 5, 65, 1],
  [6, 0, 67, 3], [6, 3, 70, 2], [6, 5, 67, 1],
  [7, 0, 69, 3], [7, 3, 73, 3],
];
// Agguato: il gesto del tema nel registro dei contrabbassi, poi una corsa in salita che riporta su.
const AGGUATO: readonly Nota[] = [
  [0, 0, 50, 2], [0, 2, 57, 1], [0, 3, 55, 1], [0, 4, 53, 1], [0, 5, 52, 1], [1, 0, 53, 2], [1, 2, 50, 1], [1, 3, 45, 3],
  [2, 0, 46, 2], [2, 2, 53, 1], [2, 3, 52, 1], [2, 4, 50, 1], [2, 5, 48, 1], [3, 0, 50, 2], [3, 2, 46, 1], [3, 3, 41, 3],
  [4, 0, 48, 2], [4, 2, 55, 1], [4, 3, 53, 1], [4, 4, 52, 1], [4, 5, 50, 1], [5, 0, 52, 2], [5, 2, 48, 1], [5, 3, 52, 3],
  ...[57, 61, 64, 57, 61, 64].map((n, i): Nota => [6, i, n, 1]),
  ...[64, 65, 67, 69, 70, 73].map((n, i): Nota => [7, i, n, 1]),
];

// Canto della ciurma, in fa: passo lungo e corto, come chi tira una cima.
const CANTO: readonly Nota[] = [
  [0, 0, 72, 2], [0, 2, 72, 1], [0, 3, 69, 2], [0, 5, 72, 1],
  [1, 0, 74, 2], [1, 2, 70, 1], [1, 3, 74, 3],
  [2, 0, 72, 2], [2, 2, 69, 1], [2, 3, 65, 2], [2, 5, 69, 1],
  [3, 0, 67, 3],
  [4, 0, 69, 2], [4, 2, 69, 1], [4, 3, 74, 2], [4, 5, 76, 1],
  [5, 0, 77, 2], [5, 2, 74, 1], [5, 3, 70, 3],
  [6, 0, 72, 2], [6, 2, 70, 1], [6, 3, 67, 2], [6, 5, 64, 1],
  [7, 0, 65, 3],
];
// Giga: ottavi di corsa, un giro di ballo sul ponte.
const GIGA: readonly Nota[] = [
  ...[74, 77, 81, 79, 77, 76].map((n, i): Nota => [0, i, n, 1]),
  ...[76, 72, 67, 72, 74, 76].map((n, i): Nota => [1, i, n, 1]),
  ...[77, 74, 69, 74, 76, 77].map((n, i): Nota => [2, i, n, 1]),
  [3, 0, 76, 1], [3, 1, 73, 1], [3, 2, 69, 1], [3, 3, 76, 3],
  [4, 0, 82, 1], [4, 1, 81, 1], [4, 2, 82, 1], [4, 3, 77, 2], [4, 5, 74, 1],
  [5, 0, 79, 1], [5, 1, 77, 1], [5, 2, 79, 1], [5, 3, 76, 2], [5, 5, 72, 1],
  ...[76, 77, 76, 73, 74, 76].map((n, i): Nota => [6, i, n, 1]),
  [7, 0, 74, 2], [7, 2, 69, 1], [7, 3, 74, 3],
];
// Caccia: lo stesso scatto di tre note che sale di gradino in gradino.
const CACCIA: readonly Nota[] = [
  [0, 0, 67, 1], [0, 1, 67, 1], [0, 2, 70, 1], [0, 3, 74, 3], [1, 0, 72, 1], [1, 1, 70, 1], [1, 2, 69, 1], [1, 3, 67, 3],
  [2, 0, 65, 1], [2, 1, 65, 1], [2, 2, 69, 1], [2, 3, 74, 3], [3, 0, 77, 1], [3, 1, 76, 1], [3, 2, 74, 1], [3, 3, 69, 3],
  [4, 0, 67, 1], [4, 1, 67, 1], [4, 2, 70, 1], [4, 3, 75, 3], [5, 0, 75, 1], [5, 1, 74, 1], [5, 2, 75, 1], [5, 3, 79, 3],
  [6, 0, 81, 2], [6, 2, 79, 1], [6, 3, 76, 3], [7, 0, 73, 1], [7, 1, 76, 1], [7, 2, 79, 1], [7, 3, 81, 3],
];
// Notte in coperta: la melodia si allunga, sotto resta il passo degli arpeggi.
const NOTTE: readonly Nota[] = [
  [0, 0, 69, 3], [0, 3, 74, 2], [0, 5, 76, 1],
  [1, 0, 76, 4], [1, 4, 72, 1], [1, 5, 69, 1],
  [2, 0, 70, 3], [2, 3, 74, 2], [2, 5, 76, 1],
  [3, 0, 77, 3], [3, 3, 72, 3],
  [4, 0, 70, 3], [4, 3, 74, 2], [4, 5, 79, 1],
  [5, 0, 77, 4], [5, 4, 76, 1], [5, 5, 74, 1],
  [6, 0, 75, 3], [6, 3, 79, 2], [6, 5, 77, 1],
  [7, 0, 76, 5],
];
// Ultima salita: si ferma sull'accordo di la, che riporta alla prima battuta.
const SALITA: readonly Nota[] = [
  [0, 0, 70, 2], [0, 2, 74, 1], [0, 3, 79, 3], [1, 0, 79, 1], [1, 1, 77, 1], [1, 2, 76, 1], [1, 3, 74, 3],
  [2, 0, 69, 2], [2, 2, 73, 1], [2, 3, 76, 3], [3, 0, 79, 1], [3, 1, 77, 1], [3, 2, 76, 1], [3, 3, 73, 3],
  [4, 0, 74, 2], [4, 2, 77, 1], [4, 3, 82, 3], [5, 0, 76, 2], [5, 2, 79, 1], [5, 3, 84, 3],
  [6, 0, 81, 6], ...[69, 73, 76, 79, 76, 73].map((n, i): Nota => [7, i, n, 1]),
];

type Parte = 'tema' | 'strofa' | 'largo' | 'agguato' | 'canto' | 'giga' | 'caccia' | 'notte' | 'salita';
/** `pieno`: entrano anche corni e ciurma. `su`: semitoni di trasporto. */
interface Sezione { parte: Parte; accordi: readonly Accordo[]; pieno: boolean; su?: number }
const GIRO: readonly Accordo[] = ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Gm', 'A', 'Dm'];
const APERTO: readonly Accordo[] = ['Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'Gm', 'A'];
const FURTIVO: readonly Accordo[] = ['Dm', 'Dm', 'A', 'A', 'Dm', 'C', 'Bb', 'A'];
const CUPO: readonly Accordo[] = ['Dm', 'Dm', 'Bb', 'Bb', 'C', 'C', 'A', 'A'];
const CORALE: readonly Accordo[] = ['F', 'Bb', 'F', 'C', 'Dm', 'Bb', 'C', 'F'];
const BALLO: readonly Accordo[] = ['Dm', 'C', 'Dm', 'A', 'Bb', 'C', 'A', 'Dm'];
const FUGA: readonly Accordo[] = ['Gm', 'Gm', 'Dm', 'Dm', 'Eb', 'Eb', 'A', 'A'];
const LUNA: readonly Accordo[] = ['Dm', 'Am', 'Bb', 'F', 'Gm', 'Dm', 'Eb', 'A'];
const SEZIONI: readonly Sezione[] = [
  // Primo movimento: si salpa.
  { parte: 'tema', accordi: GIRO, pieno: false },
  { parte: 'tema', accordi: GIRO, pieno: true },
  { parte: 'strofa', accordi: FURTIVO, pieno: false },
  { parte: 'tema', accordi: GIRO, pieno: true },
  { parte: 'largo', accordi: APERTO, pieno: false },
  { parte: 'largo', accordi: APERTO, pieno: true },
  { parte: 'agguato', accordi: CUPO, pieno: false },
  { parte: 'tema', accordi: GIRO, pieno: false },
  { parte: 'tema', accordi: GIRO, pieno: true },
  // Secondo: la ciurma canta e balla, poi si dà la caccia.
  { parte: 'canto', accordi: CORALE, pieno: false },
  { parte: 'canto', accordi: CORALE, pieno: true },
  { parte: 'giga', accordi: BALLO, pieno: false },
  { parte: 'giga', accordi: BALLO, pieno: true },
  { parte: 'canto', accordi: CORALE, pieno: true },
  { parte: 'caccia', accordi: FUGA, pieno: false },
  { parte: 'caccia', accordi: FUGA, pieno: true },
  { parte: 'giga', accordi: BALLO, pieno: true },
  { parte: 'tema', accordi: GIRO, pieno: true },
  // Terzo: notte, tempesta, ritorno.
  { parte: 'notte', accordi: LUNA, pieno: false },
  { parte: 'notte', accordi: LUNA, pieno: true },
  { parte: 'caccia', accordi: FUGA, pieno: false },
  { parte: 'agguato', accordi: CUPO, pieno: false },
  { parte: 'largo', accordi: APERTO, pieno: true },
  { parte: 'giga', accordi: BALLO, pieno: false },
  { parte: 'tema', accordi: GIRO, pieno: true, su: 2 },
  { parte: 'largo', accordi: APERTO, pieno: true, su: 2 },
  { parte: 'salita', accordi: ['Gm', 'Gm', 'A', 'A', 'Bb', 'C', 'A', 'A'], pieno: true },
];
if (SEZIONI.length * 8 !== BATTUTE) throw new Error('Le sezioni non riempiono il brano');

const SCALA = [0, 2, 4, 5, 7, 9, 10];
/** Due gradi sotto nella scala di re minore; il do diesis resta quello dell'accordo di la. */
function terzaSotto(nota: number): number {
  if (nota % 12 === 1) return nota - 4;
  const k = SCALA.findIndex((g) => (nota - g) % 12 === 0);
  if (k < 0) throw new Error(`Nota fuori scala: ${nota}`);
  const giu = SCALA[(k + 5) % 7]!;
  return nota - ((((nota - giu) % 12) + 12) % 12);
}

const colpo = (n: number, f: (i: number) => number): Float32Array => Float32Array.from({ length: n }, (_, i) => f(i) * Math.min(1, i / 40) * Math.min(1, (n - i) / 300));
/** Passo pesante sulle assi del ponte: un tonfo e un po' di legno. */
const piede = colpo(10000, (i) => Math.sin(2 * Math.PI * (56 * (i / F) + 2.6 * (1 - Math.exp(-i / 600)))) * Math.exp(-i / 2100) + 0.22 * Math.sin((2 * Math.PI * 236 * i) / F) * Math.exp(-i / 420));
/** Tamburo a cornice suonato col battente: colpo pieno o di punta. */
const tamburo = (f: number, coda: number): Float32Array => colpo(12000, (i) => (Math.sin(2 * Math.PI * (f * (i / F) + 0.7 * (1 - Math.exp(-i / 420)))) + 0.4 * Math.sin((2 * Math.PI * f * 1.59 * i) / F) * Math.exp(-i / 700)) * Math.exp(-i / coda));
/** Tamburo grande da ponte: un tuono intonato, con lo schiocco della pelle. */
const tuono = (f: number, coda: number): Float32Array => {
  const pelle = rumore(30000, 120, 1500);
  return colpo(30000, (i) => (Math.sin(2 * Math.PI * (f * (i / F) + 1.5 * (1 - Math.exp(-i / 520)))) + 0.35 * Math.sin((2 * Math.PI * f * 1.5 * i) / F) * Math.exp(-i / 2600)) * Math.exp(-i / coda) + 1.5 * pelle[i]! * Math.exp(-i / 650));
};
/** Tamburo militare: corde che frusciano sotto la pelle. */
const rullante = (coda: number): Float32Array => {
  const corde = rumore(7000, 1300, 6500);
  return corde.map((v, i) => (1.5 * v * Math.exp(-i / coda) + 0.35 * Math.sin((2 * Math.PI * 196 * i) / F) * Math.exp(-i / 620)) * Math.min(1, i / 30) * Math.min(1, (7000 - i) / 600));
};
/** Due cucchiai di legno battuti sul ginocchio. */
const cucchiai = colpo(3000, (i) => (Math.sin((2 * Math.PI * 1720 * i) / F) + 0.6 * Math.sin((2 * Math.PI * 2610 * i) / F)) * Math.exp(-i / 210));
/** Battimani: quattro mani quasi insieme. */
const mani = (): Float32Array => {
  const v = rumore(6000, 900, 3400);
  return v.map((x, i) => x * [0, 420, 900, 1300].reduce((s, q, k) => s + (i >= q ? Math.exp(-(i - q) / (k === 3 ? 1100 : 170)) : 0), 0) * Math.min(1, i / 30) * Math.min(1, (6000 - i) / 600));
};
/** Campana di bordo: parziali un po' storte, come nel bronzo vero. */
const bronzo = (f: number): Float32Array => colpo(Math.round(2.6 * F), (i) => {
  const t = i / F;
  return ([[1, 1, 1.7], [2.01, 0.6, 2.4], [2.77, 0.35, 3.6], [5.18, 0.18, 7]] as const).reduce((s, [m, a, d]) => s + a * Math.sin(2 * Math.PI * f * m * t) * Math.exp(-t * d), 0);
});

/** Percorre le battute dell'intero brano. */
const perBattuta = (f: (b: number, fondo: number, note: readonly number[], s: Sezione, k: number) => void): void =>
  SEZIONI.forEach((s, n) => s.accordi.forEach((a, k) => {
    const su = s.su ?? 0;
    f(n * 8 + k, ACCORDI[a][0] + su, ACCORDI[a][1].map((x) => x + su), s, k);
  }));

/** Gli ottavi in mezzo arrivano un soffio dopo: il galoppo resta teso ma non suona come una macchina. */
const dondolo = (ottavo: number): number => [0, 0.03, 0.02][((ottavo % 3) + 3) % 3]! * OTTAVO;
const istante = (battuta: number, ottavo: number): number => (battuta * 6 + ottavo) * OTTAVO + dondolo(ottavo);

/** Tema: si regge da solo, con un suo passo, anche mentre si programma. */
function tema(): Traccia {
  const t = traccia(DURATA_MUSICA);
  const umano = (): number => caso() * 0.006;
  const grande = tuono(55, 6500);
  const medio = tuono(82, 4200);
  const punta = tamburo(176, 1100);
  perBattuta((b, fondo, note, s, k) => {
    const furtiva = s.parte === 'strofa';
    const notturna = s.parte === 'notte';
    const quieta = furtiva || notturna;
    const risponde = furtiva && k % 4 > 1;
    const basso = fondo < 36 ? fondo + 12 : fondo;
    // Il galoppo: violoncelli su fondamentale, quinta e ottava, viole sulle note dell'accordo.
    const passi = [0, 0, 7, 0, 0, 12];
    if (!quieta) passi.forEach((su, q) => metti(t, archi(hz(basso + su), OTTAVO * 0.5, 0.008, 0.03), istante(b, q) + umano(), q % 3 ? 0.13 : 0.21, -0.35));
    if (s.parte !== 'agguato' && !quieta) for (const q of [1, 2, 4, 5]) metti(t, archi(hz(note[(q + k) % 3]!), OTTAVO * 0.42, 0.008, 0.03), istante(b, q) + umano(), 0.075, 0.4);
    // Contrabbassi: tengono la nota, tranne nella strofa dove camminano in punta di piedi.
    if (furtiva) {
      for (const [q, su, vol] of [[0, 0, 0.6], [2, 7, 0.3], [3, 12, 0.5], [5, 7, 0.3]] as const) metti(t, pizzicato(hz(basso + su), 0.5, 0.42), istante(b, q), vol, -0.1);
      for (const q of [2, 5]) note.forEach((n) => metti(t, fisarmonica(hz(n), OTTAVO * 0.5, 0), istante(b, q) + umano(), 0.04, -0.4));
    } else {
      metti(t, archi(hz(fondo), OTTAVO * 5.4, 0.03, 0.08), istante(b, 0), 0.12, 0);
      metti(t, pizzicato(hz(basso), 0.5, 0.42), istante(b, 0), 0.34, 0);
    }
    if (notturna) {
      // Arpeggio pizzicato che sale e scende sull'accordo: la notte è quieta ma la barca va.
      [basso + 12, note[0]!, note[1]!, note[2]!, note[1]!, note[0]!].forEach((n, q) => metti(t, pizzicato(hz(n), 0.6, 0.55), istante(b, q) + umano(), q % 3 ? 0.17 : 0.24, q % 2 ? 0.4 : -0.4));
      note.forEach((n, i) => metti(t, archi(hz(n), OTTAVO * 5.7, 0.16, 0.12), istante(b, 0), 0.05, [-0.5, 0.1, 0.5][i]!));
    }
    // Tamburi grandi: due colpi a battuta e una rincorsa ogni quattro.
    metti(t, grande, istante(b, 0), quieta ? 0.16 : 0.29, 0);
    if (!quieta) metti(t, medio, istante(b, 3), 0.2, 0.1);
    if (!quieta && k % 2) metti(t, medio, istante(b, 5), 0.15, -0.15);
    if (k % 4 === 3) for (const q of [3, 4, 5]) metti(t, medio, istante(b, q), 0.14 + (q - 3) * 0.05, 0.25 - q * 0.05);
    if (quieta) for (const q of [2, 5]) metti(t, punta, istante(b, q), 0.1, 0.3);
    if (risponde || s.parte === 'agguato') for (const q of [0, 3]) metti(t, piede, istante(b, q), 0.32);
    if (risponde) metti(t, mani(), istante(b, 3), 0.28, 0.2);
    // Ballo e canto: battimani sul secondo movimento, cucchiai in levare e l'«oh!» della ciurma a fine frase.
    if (s.parte === 'canto' || s.parte === 'giga') {
      if (s.pieno) metti(t, mani(), istante(b, 3), 0.22, 0.2);
      for (const q of [2, 5]) metti(t, cucchiai, istante(b, q), 0.07, -0.5);
    }
    if (s.parte === 'canto' && k % 4 === 3) for (const q of [3, 4]) note.forEach((n, i) => metti(t, ciurma(hz(n - 12), OTTAVO * (q === 3 ? 0.8 : 1.9)), istante(b, q), 0.11, [-0.4, 0, 0.4][i]!));
    if (s.parte === 'caccia') for (const q of [0, 1, 2]) metti(t, punta, istante(b, q), 0.12, -0.3);
    // Coro a bocca chiusa sull'accordo, dove la musica si apre.
    if (s.pieno && (s.parte === 'largo' || s.parte === 'salita')) note.forEach((n, i) => metti(t, ciurma(hz(n - 12), OTTAVO * 5.8), istante(b, 0), 0.075, [-0.4, 0, 0.4][i]!));
  });
  SEZIONI.forEach((s, n) => {
    const canta = (note: readonly Nota[], suona: (nota: number, sec: number, quando: number, accento: number) => void): void => {
      for (const [b, q, nota, dur] of note) suona(nota + (s.su ?? 0), dur * OTTAVO, istante(n * 8 + b, q) + umano(), q % 3 === 0 ? 1 : 0.86);
    };
    if (s.parte === 'tema') canta(TEMA, (nota, sec, quando, a) => {
      metti(t, archi(hz(nota), sec * 0.86, 0.01), quando, (s.pieno ? 0.27 : 0.22) * a, 0.15);
      metti(t, fisarmonica(hz(nota), sec * 0.9, 0.3), quando, 0.13 * a, 0.05);
      metti(t, pizzicato(hz(nota), 0.2 + sec, 0.62), quando, 0.16 * a, 0.2);
      if (!s.pieno) return;
      metti(t, archi(hz(terzaSotto(nota - (s.su ?? 0)) + (s.su ?? 0)), sec * 0.86, 0.014), quando, 0.05 * a, 0.45);
      metti(t, corno(hz(nota - 12), sec * 0.9), quando, 0.15 * a, -0.2);
      metti(t, ciurma(hz(nota - 12), sec * 0.98), quando, 0.09 * a, -0.05);
    });
    if (s.parte === 'strofa') {
      canta(CHIAMATA, (nota, sec, quando, a) => {
        metti(t, archi(hz(nota), sec * 0.7, 0.012), quando, 0.15 * a, 0.2);
        metti(t, fisarmonica(hz(nota), sec * 0.75, 0.25), quando, 0.15 * a, 0.05);
        metti(t, pizzicato(hz(nota), 0.3 + sec, 0.6), quando, 0.16 * a, -0.2);
      });
      canta(RISPOSTA, (nota, sec, quando, a) => {
        metti(t, ciurma(hz(nota), sec * 0.98), quando, 0.27 * a, -0.15);
        metti(t, corno(hz(nota), sec * 0.85), quando, 0.09 * a, 0.25);
        metti(t, fisarmonica(hz(nota + 12), sec * 0.9), quando, 0.08 * a, 0.12);
      });
    }
    if (s.parte === 'largo') canta(LARGO, (nota, sec, quando, a) => {
      metti(t, corno(hz(nota), sec * 0.98), quando, 0.27 * a, -0.15);
      metti(t, corno(hz(nota - 12), sec * 0.98), quando, 0.1 * a, 0.2);
      if (s.pieno) metti(t, archi(hz(nota + 12), sec * 0.98, 0.05, 0.1), quando, 0.18 * a, 0.25);
    });
    if (s.parte === 'agguato') canta(AGGUATO, (nota, sec, quando, a) => {
      metti(t, archi(hz(nota), sec * 0.7, 0.01), quando, 0.24 * a, -0.1);
      metti(t, corno(hz(nota), sec * 0.7), quando, 0.1 * a, 0.2);
      metti(t, pizzicato(hz(nota + 12), 0.3 + sec, 0.5), quando, 0.16 * a, 0.3);
    });
  });
  SEZIONI.forEach((s, n) => {
    const canta = (note: readonly Nota[], suona: (nota: number, sec: number, quando: number, accento: number) => void): void => {
      for (const [b, q, nota, dur] of note) suona(nota + (s.su ?? 0), dur * OTTAVO, istante(n * 8 + b, q) + umano(), q % 3 === 0 ? 1 : 0.86);
    };
    // Il canto comincia da una fisarmonica sola; poi lo riprende tutta la ciurma, con i corni sotto.
    if (s.parte === 'canto') canta(CANTO, (nota, sec, quando, a) => {
      metti(t, fisarmonica(hz(nota), sec * 0.9, 0.35), quando, (s.pieno ? 0.13 : 0.2) * a, 0.1);
      metti(t, pizzicato(hz(nota), 0.2 + sec, 0.6), quando, 0.16 * a, -0.25);
      metti(t, ciurma(hz(nota - 12), sec * 0.97), quando, (s.pieno ? 0.22 : 0.08) * a, -0.05);
      if (!s.pieno) return;
      metti(t, archi(hz(nota), sec * 0.88, 0.012), quando, 0.16 * a, 0.25);
      metti(t, corno(hz(nota - 12), sec * 0.9), quando, 0.12 * a, -0.25);
    });
    if (s.parte === 'giga') canta(GIGA, (nota, sec, quando, a) => {
      metti(t, archi(hz(nota), sec * 0.74, 0.008, 0.04), quando, 0.22 * a, 0.2);
      metti(t, fisarmonica(hz(nota), sec * 0.8, 0.25), quando, 0.15 * a, -0.1);
      metti(t, pizzicato(hz(nota), 0.2 + sec, 0.65), quando, 0.15 * a, -0.3);
      if (s.pieno) metti(t, archi(hz(nota - 12), sec * 0.74, 0.01, 0.04), quando, 0.13 * a, -0.35);
    });
    if (s.parte === 'caccia') canta(CACCIA, (nota, sec, quando, a) => {
      metti(t, corno(hz(nota - 12), sec * 0.9), quando, 0.22 * a, -0.2);
      metti(t, archi(hz(nota), sec * 0.8, 0.008), quando, (s.pieno ? 0.24 : 0.17) * a, 0.2);
      if (!s.pieno) return;
      metti(t, corno(hz(nota), sec * 0.9), quando, 0.1 * a, 0.3);
      metti(t, ciurma(hz(nota - 12), sec * 0.95), quando, 0.1 * a, 0);
    });
    if (s.parte === 'notte') canta(NOTTE, (nota, sec, quando, a) => {
      metti(t, fisarmonica(hz(nota), sec * 0.96, 0.3), quando, 0.2 * a, 0.1);
      if (s.pieno) metti(t, archi(hz(nota), sec * 0.98, 0.07, 0.1), quando, 0.17 * a, 0.3);
      if (s.pieno) metti(t, corno(hz(nota - 12), sec * 0.96), quando, 0.13 * a, -0.3);
    });
    if (s.parte === 'salita') canta(SALITA, (nota, sec, quando, a) => {
      metti(t, archi(hz(nota), sec * 0.9, 0.012), quando, 0.25 * a, 0.2);
      metti(t, corno(hz(nota - 12), sec * 0.94), quando, 0.2 * a, -0.2);
      metti(t, ciurma(hz(nota - 12), sec * 0.97), quando, 0.1 * a, 0);
    });
  });
  // Campana di bordo quando si salpa e all'agguato; qualche gabbiano dove la musica respira.
  for (const b of [0, 48, 72, 144, 168]) for (const [q, vol] of [[0, 0.075], [2, 0.05]] as const) metti(t, bronzo(hz(86)), istante(b, q), vol, 0.5);
  for (const [b, q, alto, dur, pan] of [[17, 3, 1500, 0.4, -0.7], [18, 0, 1380, 0.34, -0.6], [49, 0, 1620, 0.38, 0.7], [49, 3, 1450, 0.34, 0.6], [51, 3, 1420, 0.4, -0.8],
    [145, 3, 1480, 0.4, 0.7], [146, 0, 1360, 0.36, 0.6], [153, 3, 1560, 0.38, -0.7]] as const) {
    metti(t, gabbiano(alto, dur), istante(b, q), 0.032, pan);
  }
  // Un'onda di piatti monta prima delle sezioni piene e si rompe sul primo colpo.
  for (const b of [8, 24, 32, 40, 56, 64, 80, 96, 104, 120, 136, 160, 176, 192, 200, 208]) {
    const n = Math.round(3.4 * F);
    const cresta = Math.round(1.9 * F);
    const piatti = rumore(n, 2600, 9500).map((v, i) => v * (i < cresta ? (i / cresta) ** 3 : Math.exp(-(i - cresta) / 16000)) * Math.min(1, (n - i) / 3000));
    metti(t, piatti, istante(b, 0) - 1.9, 0.2, b % 16 ? 0.3 : -0.3);
  }
  riverbero(t, 0.2);
  // La risacca: un'onda ogni quattro battute, che monta in fretta, si rompe e scivola via da una parte all'altra.
  const n = t.s.length;
  const sx = rumore(n, 180, 1300, true);
  const dx = rumore(n, 180, 1300, true);
  const schiuma = rumore(n, 1600, 6000, true);
  const onda = (x: number): number => { const q = x - Math.floor(x); return q < 0.3 ? (q / 0.3) ** 2 : ((1 - q) / 0.7) ** 1.7; };
  for (let i = 0; i < n; i++) {
    const giro = (i / n) * (BATTUTE / 4);
    const [a, b] = [onda(giro), onda(giro - 0.09)];
    t.s[i]! += sx[i]! * (0.02 + 0.13 * a) + schiuma[i]! * 0.05 * a ** 2;
    t.d[i]! += dx[i]! * (0.02 + 0.13 * b) + schiuma[(i + 7000) % n]! * 0.05 * b ** 2;
  }
  return normalizza(t, 0.6);
}

/** Livello ritmico della traversata: stessa durata, stesso tempo, si somma al tema. */
function ritmo(): Traccia {
  const t = traccia(DURATA_MUSICA);
  const grande = tuono(58, 5200);
  const medio = tuono(87, 3400);
  const forte = rullante(1500);
  const piano = rullante(650);
  perBattuta((b, fondo, note, s, k) => {
    const in_ = (q: number): number => istante(b, Math.floor(q)) + (q % 1) * OTTAVO;
    // Il tamburo militare non si ferma mai: forte in terra, piano in mezzo. È la carica.
    [0.3, 0.1, 0.16, 0.26, 0.1, 0.2].forEach((vol, q) => metti(t, q % 3 ? piano : forte, in_(q), vol, 0.15));
    if (k % 2) metti(t, piano, in_(4.5), 0.1, 0.15);
    metti(t, grande, in_(0), 0.42);
    metti(t, medio, in_(2), 0.16, -0.3);
    metti(t, medio, in_(3), 0.32, 0.2);
    metti(t, medio, in_(5), 0.2, -0.2);
    metti(t, piede, in_(3), 0.3);
    if ((s.pieno && s.parte !== 'notte') || s.parte === 'strofa') metti(t, mani(), in_(3), 0.26, 0.2);
    if (b % 2) metti(t, cucchiai, in_(5), 0.12, 0.5);
    // Violini in ottavi stretti, in alto: rincorrono la melodia senza coprirla.
    [0, 1, 2, 3, 4, 5].forEach((q) => metti(t, archi(hz(note[[0, 1, 2, 1, 2, 1][(q + k) % 6]!]! + 12), OTTAVO * 0.4, 0.006, 0.025), in_(q), q % 3 ? 0.075 : 0.11, -0.45));
    metti(t, archi(hz(fondo < 36 ? fondo + 12 : fondo), OTTAVO * 0.6, 0.008, 0.03), in_(5), 0.14, 0.05);
    // Rullata che porta alla sezione dopo.
    if (k === 7) for (let i = 0; i < 6; i++) metti(t, i < 4 ? forte : medio, in_(3 + i / 2), 0.14 + i * 0.045, -0.4 + i * 0.15);
  });
  riverbero(t, 0.12);
  return normalizza(t, 0.52);
}

function motore(): Traccia {
  const t = traccia(4);
  const n = t.s.length;
  const acqua = rumore(n, 350, 1700, true);
  for (let i = 0; i < n; i++) {
    const q = i / F;
    const colpo = 0.55 + 0.45 * Math.max(0, Math.sin(2 * Math.PI * 11 * q)) ** 2;
    const voce = Math.sin(2 * Math.PI * 66 * q) + 0.5 * Math.sin(2 * Math.PI * 132 * q + 0.6) + 0.22 * Math.sin(2 * Math.PI * 198 * q);
    const onda = 0.8 + 0.2 * Math.sin(2 * Math.PI * 0.5 * q);
    t.s[i] = voce * colpo * 0.3 + acqua[i]! * 0.5 * onda;
    t.d[i] = voce * colpo * 0.3 + acqua[(i + 9000) % n]! * 0.5 * onda;
  }
  return normalizza(t, 0.34);
}

/* ---------------------------------------------------------------- effetti */

const effetto = (sec: number, picco: number, f: (t: Traccia) => void): Traccia => {
  const t = traccia(sec);
  f(t);
  return normalizza(t, picco);
};
const una = (t: Traccia, v: Float32Array, q = 0, vol = 1, pan = 0): void => metti(t, v, q, vol, pan, false);
const scivolo = (sec: number, da: number, a: number, decad: number): Float32Array => {
  let fase = 0;
  const n = Math.round(sec * F);
  return Float32Array.from({ length: n }, (_, i) => {
    fase += (2 * Math.PI * (da + (a - da) * (i / n))) / F;
    return Math.sin(fase) * Math.exp((-decad * i) / n) * Math.min(1, i / 300) * Math.min(1, (n - i) / 900);
  });
};

const EFFETTI: Record<string, Traccia> = {
  incastro: effetto(0.16, 0.3, (t) => {
    una(t, marimba(620, 0.12), 0, 0.9);
    una(t, rumore(1100, 900, 4200).map((v, i) => v * Math.exp(-i / 160)), 0.004, 1.3);
  }),
  boa: effetto(0.9, 0.4, (t) => {
    una(t, campana(hz(74), 0.5, 7), 0, 0.7);
    una(t, campana(hz(81), 0.8, 5), 0.11, 1);
  }),
  errore: effetto(0.95, 0.36, (t) => {
    una(t, marimba(hz(62), 0.5), 0, 1);
    una(t, marimba(hz(57), 0.7), 0.24, 1);
    una(t, pizzicato(hz(45), 0.7, 0.3), 0.24, 0.5);
  }),
  porto: effetto(1.9, 0.44, (t) => [65, 69, 72, 77, 81].forEach((n, i) => una(t, campana(hz(n), 1.7 - i * 0.07, 2.6), i * 0.07, 0.7, i * 0.2 - 0.4))),
  sonar: effetto(1.5, 0.34, (t) => {
    una(t, campana(980, 0.9, 5), 0, 1);
    una(t, campana(980, 0.9, 6), 0.42, 0.3, 0.5);
    una(t, campana(980, 0.6, 7), 0.84, 0.1, -0.5);
  }),
  scudo: effetto(1.2, 0.36, (t) => [69, 73, 76].forEach((n, i) => una(t, campana(hz(n), 1, 4), i * 0.09, 0.6))),
  allarme: effetto(1, 0.32, (t) => [0, 0.32].forEach((q) => {
    una(t, scivolo(0.16, 520, 700, 0.4), q, 0.7);
    una(t, scivolo(0.16, 700, 520, 0.6), q + 0.15, 0.7);
  })),
  chiusa: effetto(1.3, 0.36, (t) => {
    una(t, rumore(Math.round(1.1 * F), 90, 620).map((v, i, a) => v * Math.sin((Math.PI * i) / a.length) * (0.7 + 0.3 * Math.sin(i / 900))), 0, 2.2);
    una(t, marimba(hz(50), 0.6), 0.85, 0.35);
  }),
  corrente: effetto(0.9, 0.3, (t) => una(t, rumore(Math.round(0.85 * F), 300, 1900).map((v, i, a) => v * Math.sin((Math.PI * i) / a.length) ** 2), 0, 1)),
  siluro: effetto(1.2, 0.34, (t) => {
    una(t, scivolo(1.1, 190, 340, 0.8), 0, 0.35);
    una(t, rumore(Math.round(1.1 * F), 400, 2200).map((v, i, a) => v * (i / a.length) ** 0.7 * Math.min(1, (a.length - i) / 3000)), 0, 1);
  }),
  spruzzo: effetto(1.5, 0.44, (t) => {
    una(t, rumore(Math.round(1.4 * F), 200, 3200).map((v, i) => v * Math.exp(-i / 11000) * Math.min(1, i / 500)), 0, 1.4);
    una(t, scivolo(0.35, 130, 55, 3), 0, 0.5);
    for (let i = 0; i < 7; i++) una(t, scivolo(0.07, 500 + caso() * 500, 900 + caso() * 700, 2), 0.35 + caso() * 0.8, 0.07, caso() * 1.6 - 0.8);
  }),
  vittoria: effetto(3, 0.46, (t) => {
    ([[65, 0], [69, 0.16], [72, 0.32], [77, 0.48], [74, 0.8], [77, 0.96], [81, 1.12]] as const).forEach(([n, q], i) => {
      una(t, marimba(hz(n), 1), q, 0.7, i * 0.12 - 0.3);
      una(t, pizzicato(hz(n + 12), 0.8, 0.5), q, 0.25, 0.3);
    });
    [53, 65, 72, 77, 81, 84].forEach((n, i) => una(t, campana(hz(n), 1.7, 2.2), 1.28 + i * 0.02, 0.4, i * 0.2 - 0.5));
  }),
};

/* ----------------------------------------------------------------- scrittura */

/** Un tratto della traccia con il suo anticipo prima e dopo; oltre i bordi il brano ricomincia. */
function wav(t: Traccia, anticipo: number, da = 0, n = t.s.length): Buffer {
  const giro = t.s.length;
  const a = Math.round(anticipo * F);
  const tot = n + 2 * a;
  const b = Buffer.alloc(44 + tot * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + tot * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(F, 24);
  b.writeUInt32LE(F * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(tot * 4, 40);
  for (let i = 0; i < tot; i++) {
    const k = (((da + i - a) % giro) + giro) % giro;
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, t.s[k]!)) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, t.d[k]!)) * 32767), 46 + i * 4);
  }
  return b;
}

function scrivi(nome: string, t: Traccia, anticipo: number, kbps: number, da?: number, n?: number): void {
  const tmp = join(tmpdir(), `rotta-sicura-${process.pid}-${nome}.wav`);
  writeFileSync(tmp, wav(t, anticipo, da, n));
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', `${kbps}k`, join(uscita, `${nome}.mp3`)], { stdio: 'inherit' });
  rmSync(tmp);
  if (r.status !== 0) throw new Error(`ffmpeg non ha convertito ${nome}`);
}

function scriviParti(nome: string, t: Traccia, kbps: number): void {
  const n = Math.round(DURATA_PARTE * F);
  for (let k = 0; k < PARTI; k++) scrivi(`${nome}-${k + 1}`, t, ANTICIPO, kbps, k * n, n);
}

const VOCI: Record<string, () => void> = {
  tema: () => scriviParti('tema', tema(), 112),
  ritmo: () => scriviParti('ritmo', ritmo(), 96),
  effetti: () => {
    scrivi('motore', motore(), ANTICIPO, 80);
    for (const [nome, t] of Object.entries(EFFETTI)) scrivi(nome, t, 0, 80);
  },
};

mkdirSync(uscita, { recursive: true });
const scelte = process.argv.slice(2);
for (const v of scelte) if (!VOCI[v]) throw new Error(`Voce sconosciuta: ${v}. Sono ${Object.keys(VOCI).join(', ')}.`);
if (scelte.length === 1) VOCI[scelte[0]!]!();
else {
  // Una voce per processo: insieme ci mettono quanto la più lunga.
  const esiti = await Promise.all((scelte.length ? scelte : Object.keys(VOCI)).map((v) => new Promise<number | null>((fatto) => {
    spawn(process.execPath, [import.meta.filename, v], { stdio: 'inherit' }).on('exit', fatto);
  })));
  if (esiti.some((e) => e !== 0)) process.exit(1);
  console.log(`Musica: ${DURATA_MUSICA.toFixed(1)} s in ${PARTI} parti, 6/8 a ${BPM} movimenti al minuto. ${Object.keys(EFFETTI).length} effetti.`);
}
