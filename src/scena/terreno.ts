import * as THREE from 'three';
import type { Cella, Mappa } from '../nucleo/tipi.ts';
import { chiave } from '../nucleo/tipi.ts';
import type { Masso } from './rocce.ts';
import { granuloso } from './rocce.ts';
import { caso, liscio, rumore } from './rumore.ts';
import type { Tema } from './temi.ts';

/** Campioni per cella e celle di margine attorno alla mappa. */
const N = 14;
export const MARGINE = 9;
const M = MARGINE;

/**
 * Campo delle terre: la mappa delle isole sfumata due volte. Lo stretto (R) disegna coste e
 * rilievi, il largo (G) i fondali. Rilievo, schiuma e fondale restano così sempre
 * allineati agli ostacoli logici.
 */
export interface Campo {
  readonly larghezza: number;
  readonly altezza: number;
  readonly costa: Float32Array;
  readonly largo: Float32Array;
  /** Quanto si abbassa il prato, da 0 a 1: davanti a una casella importante l'isola non deve coprirla. */
  readonly bassura: Float32Array;
  /** Dove la costa è spiaggia (1) e dove è scogliera (0). */
  readonly sabbia: Float32Array;
  readonly texture: THREE.DataTexture;
}

function sfuma(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 2.5);
  const nucleo = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const somma = nucleo.reduce((a, b) => a + b, 0);
  const passa = (inp: Float32Array, orizz: boolean): Float32Array => {
    const out = new Float32Array(inp.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = -r; k <= r; k++) {
        const xx = orizz ? Math.min(w - 1, Math.max(0, x + k)) : x;
        const yy = orizz ? y : Math.min(h - 1, Math.max(0, y + k));
        v += inp[yy * w + xx]! * nucleo[k + r]!;
      }
      out[y * w + x] = v / somma;
    }
    return out;
  };
  return passa(passa(src, true), false);
}

/** Isolotti fuori dal campo di gioco: almeno due caselle di mare libero li separano dalla mappa. */
export function isolotti(m: Mappa): Cella[] {
  const w = m.larghezza;
  const h = m.altezza;
  const v = Math.floor(caso(w * 7 + h, m.isole.length, 3) * 3) - 1;
  const alto = Math.max(1, Math.min(h - 2, Math.floor(h / 2) + v));
  const lista = [
    [-3, h], [-3, h - 1], [-4, h - 1], [-3, alto - 2], [w + 2, h + 1], [w + 3, h + 1], [w + 3, h], [w + 2, alto + 1], [w + 3, alto + 1], [w + 2, alto],
    [w + 2, -2], [w + 3, -2], [1, h + 2], [2, h + 2], [-2, -3], [-3, -3],
    // In lontananza, dove la prospettiva apre l'orizzonte.
    [-6, h + 4], [-5, h + 4], [-5, h + 5], [w - 1, h + 5], [w, h + 5], [w + 6, h + 4], [w + 6, h + 5], [w + 5, h + 5],
  ];
  return lista.map(([x, y]) => ({ x: x!, y: y! }));
}

export function creaCampo(m: Mappa, fuori: readonly Cella[], basse: ReadonlySet<string>, tema: Tema): Campo {
  const w = (m.larghezza + 2 * M) * N;
  const h = (m.altezza + 2 * M) * N;
  const isole = new Set([...m.isole, ...fuori].map(chiave));
  const maschera = new Float32Array(w * h);
  const giu = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const cella = `${Math.floor(i / N) - M},${Math.floor(j / N) - M}`;
    if (isole.has(cella)) maschera[j * w + i] = 1;
    if (basse.has(cella)) giu[j * w + i] = 1;
  }
  const costa = sfuma(maschera, w, h, 0.15 * N);
  const largo = sfuma(maschera, w, h, 0.5 * N);
  const dati = new Uint16Array(w * h * 4);
  const sabbia = new Float32Array(w * h);
  const seme = m.isole.length * 3.7 + m.larghezza;
  const soglia = 0.5 + (0.5 - tema.spiaggia) * 0.72;
  for (let i = 0; i < w * h; i++) {
    // Cale e scogliere si alternano lungo la stessa riva.
    sabbia[i] = liscio(soglia - 0.05, soglia + 0.05, rumore((i % w) / N * 0.62 + seme, Math.floor(i / w) / N * 0.62 + seme * 0.5));
    dati[i * 4] = THREE.DataUtils.toHalfFloat(costa[i]!);
    dati[i * 4 + 1] = THREE.DataUtils.toHalfFloat(largo[i]!);
    dati[i * 4 + 2] = THREE.DataUtils.toHalfFloat(sabbia[i]!);
  }
  const texture = new THREE.DataTexture(dati, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { larghezza: w, altezza: h, costa, largo, bassura: sfuma(giu, w, h, 0.2 * N), sabbia, texture };
}

const leggi = (campo: Campo, dati: Float32Array, x: number, y: number): number => {
  const i = Math.min(campo.larghezza - 1, Math.max(0, Math.round((x + M) * N - 0.5)));
  const j = Math.min(campo.altezza - 1, Math.max(0, Math.round((y + M) * N - 0.5)));
  return dati[j * campo.larghezza + i]!;
};

/** La spiaggia guarda verso chi gioca e un poco a est: da quel lato il prato si ritira e lascia la sabbia. */
export const RIVA = { x: 0.13, y: -0.17 } as const;

export const spiaggia = (campo: Campo, x: number, y: number): number => leggi(campo, campo.sabbia, x, y);
export const costaIn = (campo: Campo, x: number, y: number): number => leggi(campo, campo.costa, x, y);

/** Quanto prato c'è in un punto della terra: 0 sabbia nuda, 1 erba piena. */
export function prato(campo: Campo, x: number, y: number): number {
  const costa = leggi(campo, campo.costa, x, y);
  const s = spiaggia(campo, x, y);
  if (s <= 0) return liscio(0.5, 0.8, costa);
  const arretrata = Math.min(costa, leggi(campo, campo.costa, x + RIVA.x, y + RIVA.y));
  return liscio(0.5, 0.8, costa) * (1 - s) + liscio(0.8, 0.95, arretrata + (rumore(x * 5, y * 5) - 0.5) * 0.08) * s;
}

/** Altezza del suolo in un punto della mappa: fondale, poi sponda ripida oppure spiaggia in dolce salita, infine il prato a cuscino. */
export function quota(campo: Campo, tema: Tema, x: number, y: number): number {
  const costa = leggi(campo, campo.costa, x, y);
  const s = spiaggia(campo, x, y);
  const largo = Math.min(1, leggi(campo, campo.largo, x, y) * 2);
  const fondale = -0.12 - 0.95 * (1 - largo ** 0.6);
  const cima = tema.altezza * (1 - 0.5 * leggi(campo, campo.bassura, x, y)) * (0.84 + 0.3 * rumore(x * 1.3, y * 1.3)) + 0.09 * liscio(0.8, 1, costa) * (1 - 0.5 * s);
  const scogliera = fondale + (cima - fondale) * liscio(0.44, 0.78, costa);
  if (s <= 0) return scogliera;
  // La riva passa per il pelo dell'acqua proprio sul bordo della cella.
  const arena = costa < 0.5 ? fondale * liscio(0.5, 0.2, costa) : 0.075 * liscio(0.46, 0.95, costa) + 0.004;
  return scogliera * (1 - s) + (arena + (cima - 0.06) * prato(campo, x, y)) * s;
}

/** Fili d'erba chiari e scuri, moltiplicati sul colore del prato. */
function texturaErba(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#e4e4e4';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const x = caso(i, 1) * 256;
    const y = caso(i, 2) * 256;
    c.strokeStyle = caso(i, 3) > 0.5 ? `rgba(255,255,255,${0.25 + caso(i, 4) * 0.4})` : `rgba(90,110,60,${0.08 + caso(i, 4) * 0.16})`;
    c.lineWidth = 1 + caso(i, 5);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (caso(i, 6) - 0.5) * 4, y - 3 - caso(i, 7) * 5);
    c.stroke();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
let erba: THREE.MeshStandardMaterial | null = null;

/** Fili d'erba solo dove il colore è verde; la sabbia resta liscia, e scura dove l'acqua la bagna. */
function suolo(): THREE.MeshStandardMaterial {
  const mat = granuloso(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: texturaErba() }), 5, 0.22);
  const grana = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (s, r) => {
    grana(s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
float erboso = smoothstep(-0.02, 0.10, vColor.g - vColor.r);
diffuseColor.rgb *= mix(vec3(1.0), texture2D(map, vMapUv).rgb, erboso);
diffuseColor.rgb *= mix(vec3(0.74, 0.66, 0.56), vec3(1.0), max(erboso, smoothstep(0.006, 0.030, vGrana.y + 0.008 * sin(vGrana.x * 19.0 + vGrana.z * 13.0))));`);
  };
  mat.customProgramCacheKey = () => 'suolo';
  return mat;
}
const CIUFFI = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });

/** Qualcosa che poggia sul prato e lo scurisce attorno a sé. Coordinate della mappa. */
export interface Impronta { readonly x: number; readonly y: number; readonly r: number }

/** Prati, sponde e fondali di tutte le isole in un'unica superficie. */
export function creaTerra(m: Mappa, campo: Campo, tema: Tema, impronte: readonly Impronta[]): THREE.Mesh {
  const passi = 14;
  const w = (m.larghezza + 2 * M) * passi;
  const h = (m.altezza + 2 * M) * passi;
  const quanti = (w + 1) * (h + 1);
  const pos = new Float32Array(quanti * 3);
  const col = new Float32Array(quanti * 3);
  const uv = new Float32Array(quanti * 2);
  const ombra = new Float32Array(quanti).fill(1);
  for (const o of impronte) {
    const raggio = Math.ceil(o.r * 2 * passi);
    const ci = Math.round((o.x + M) * passi);
    const cj = Math.round((o.y + M) * passi);
    for (let j = Math.max(0, cj - raggio); j <= Math.min(h, cj + raggio); j++) for (let i = Math.max(0, ci - raggio); i <= Math.min(w, ci + raggio); i++) {
      const d = Math.hypot(i / passi - M - o.x, j / passi - M - o.y) / o.r;
      ombra[j * (w + 1) + i]! *= 1 - 0.5 * Math.exp(-d * d * 1.4);
    }
  }
  const verde = new THREE.Color(tema.prato);
  const orlo = new THREE.Color(tema.orlo);
  const terra = new THREE.Color('#7d6a45');
  const sabbia = new THREE.Color(tema.sabbia);
  const c = new THREE.Color();
  const d = new THREE.Color();
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    const x = i / passi - M;
    const y = j / passi - M;
    const n = j * (w + 1) + i;
    const alta = quota(campo, tema, x, y);
    pos[n * 3] = x - m.larghezza / 2;
    pos[n * 3 + 1] = alta;
    pos[n * 3 + 2] = -(y - m.altezza / 2);
    uv[n * 2] = x * 0.9;
    uv[n * 2 + 1] = y * 0.9;
    if (alta < -1.0) continue;
    const costa = leggi(campo, campo.costa, x, y);
    const macchia = rumore(x * 2.1 + 9, y * 2.1) - 0.5;
    const s = spiaggia(campo, x, y);
    if (costa > 0.5) c.copy(terra).lerp(orlo, liscio(0.52, 0.62, costa)).lerp(verde, liscio(0.64, 0.92, costa)).offsetHSL(macchia * 0.025, 0, macchia * 0.08);
    else c.copy(terra).lerp(sabbia, liscio(0.5, 0.3, costa)).offsetHSL(0, 0, macchia * 0.12);
    if (s > 0) {
      const erba = prato(campo, x, y);
      d.copy(sabbia).offsetHSL(0, 0, macchia * 0.05).lerp(orlo, liscio(0.25, 0.6, erba)).lerp(verde, liscio(0.6, 1, erba));
      c.lerp(d, s);
    }
    c.multiplyScalar(ombra[n]!);
    col[n * 3] = c.r;
    col[n * 3 + 1] = c.g;
    col[n * 3 + 2] = c.b;
  }
  // Solo i quadretti che si vedono attraverso l'acqua: più in là il mare è pieno.
  const indici: number[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = j * (w + 1) + i;
    const v = [a, a + 1, a + w + 1, a + w + 2] as const;
    if (v.every((q) => pos[q * 3 + 1]! < -0.97)) continue;
    indici.push(v[0], v[1], v[2], v[1], v[3], v[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(indici);
  g.computeVertexNormals();
  erba ??= suolo();
  const mesh = new THREE.Mesh(g, erba);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Fili d'erba veri, fitti sull'orlo dove il prato scende fra i massi. */
export function creaCiuffi(m: Mappa, campo: Campo, tema: Tema, celle: readonly Cella[]): THREE.Mesh {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const verde = new THREE.Color(tema.prato);
  const orlo = new THREE.Color(tema.orlo);
  const base = new THREE.Color();
  const punta = new THREE.Color();
  celle.forEach((c, k) => {
    for (let i = 0; i < 130; i++) {
      const s = k * 151 + i;
      const x = c.x + caso(s, 1, 5);
      const y = c.y + caso(s, 2, 5);
      const costa = leggi(campo, campo.costa, x, y);
      if (costa < 0.6 || (costa > 0.86 && i % 3) || (spiaggia(campo, x, y) > 0.2 && prato(campo, x, y) < 0.75)) continue;
      const alta = quota(campo, tema, x, y) - 0.012;
      const a = caso(s, 3, 5) * 6.283;
      const l = 0.045 + caso(s, 4, 5) * 0.05;
      const mezza = 0.011 + caso(s, 5, 5) * 0.007;
      const [px, pz] = [x - m.larghezza / 2, -(y - m.altezza / 2)];
      const piega = 0.03 + caso(s, 6, 5) * 0.03;
      const sinistra = [px - Math.cos(a) * mezza, alta, pz - Math.sin(a) * mezza];
      const destra = [px + Math.cos(a) * mezza, alta, pz + Math.sin(a) * mezza];
      const cima = [px + Math.sin(a) * piega, alta + l, pz + Math.cos(a) * piega];
      // Due facce con la stessa luce: un filo visto da dietro non diventa scuro.
      pos.push(...sinistra, ...destra, ...cima, ...destra, ...sinistra, ...cima);
      base.copy(orlo).lerp(verde, 0.45);
      punta.copy(verde).offsetHSL(0.01, 0.02, 0.05 + caso(s, 7, 5) * 0.12);
      for (const q of [base, base, punta, base, base, punta]) {
        nor.push(-0.1, 0.96, 0.25);
        col.push(q.r, q.g, q.b);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(g, CIUFFI);
  mesh.receiveShadow = true;
  return mesh;
}

/** Corona di massi lungo le scogliere, dentro la cella dell'isola: l'ingombro visivo è quello vero. */
export function sponde(m: Mappa, campo: Campo, fuori: readonly Cella[], tema: Tema, basse: ReadonlySet<string>): Masso[] {
  const terra = new Set([...m.isole, ...fuori].map(chiave));
  const e = (x: number, y: number): boolean => terra.has(`${x},${y}`);
  const lista: Masso[] = [];
  const metti = (c: Cella, dx: number, dy: number, r: number, alto: number, seme: number): void => {
    // Sulla spiaggia non ci sono scogli: solo qualche sasso ai lati della cala.
    const s = spiaggia(campo, c.x + 0.5 + dx, c.y + 0.5 + dy);
    if (s > 0.45) return;
    lista.push({ x: c.x + dx - (m.larghezza - 1) / 2, z: -(c.y + dy - (m.altezza - 1) / 2), y: 0, r, alto: alto * tema.altezza * (basse.has(chiave(c)) ? 0.62 : 1), seme });
  };
  for (const c of [...m.isole, ...fuori]) {
    const seme = (c.x + 11) * 131 + (c.y + 17) * 977 + m.isole.length;
    const lati = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
    lati.forEach(([vx, vy], d) => {
      if (e(c.x + vx, c.y + vy)) return;
      // Verso chi guarda i massi sono grandi e alti quanto il prato; a nord restano bassi e non coprono il mare.
      const [grande, su] = d === 2 ? [0.225, 1.6] : d === 0 ? [0.14, 0.6] : [0.185, 1.25];
      const posti = d === 0 ? [-0.27, 0, 0.27] : caso(seme, d, 15) > 0.4 ? [-0.2, 0.2] : [-0.27, 0.04, 0.31];
      posti.forEach((o, i) => {
        const s = seme + d * 37 + i * 7;
        const stretto = posti.length === 3 && d !== 0 ? 0.84 : 1;
        const r = grande * stretto * (0.88 + caso(s, 11) * 0.26);
        const fondo = 0.5 - r * 0.72;
        const scarto = (caso(s, 13) - 0.5) * 0.08;
        metti(c, vx * fondo + (vx ? 0 : o + scarto), vy * fondo + (vy ? 0 : o + scarto), r, su * (0.72 + caso(s, 12) * 0.5), s);
        // Un sasso piccolo ai piedi di quello grande, ogni tanto.
        if (d !== 0 && caso(s, 16) > 0.62) metti(c, vx * 0.47 + (vx ? 0 : o + 0.2), vy * 0.47 + (vy ? 0 : o + 0.2), 0.085, 0.42, s + 3);
      });
      // Dove la riva prosegue sulla cella accanto un masso copre la giunzione.
      const [px, py] = d % 2 ? [0, 1] : [1, 0];
      if (e(c.x + px, c.y + py) && !e(c.x + px + vx, c.y + py + vy)) metti(c, vx * 0.36 + px * 0.5, vy * 0.36 + py * 0.5, grande * 0.9, su * 0.95, seme + d * 53 + 5);
    });
    for (const [vx, vy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      if (!e(c.x + vx, c.y) && !e(c.x, c.y + vy)) metti(c, vx * 0.33, vy * 0.33, vy < 0 ? 0.19 : 0.14, vy < 0 ? 1.15 : 0.75, seme + (vx + 2) * 71 + (vy + 2) * 19);
    }
  }
  return lista;
}
