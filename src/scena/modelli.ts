import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { NomeIcona } from '../grafica/icone.ts';
import { TINTE, TRATTI } from '../grafica/icone.ts';
import type { Colore } from '../nucleo/tipi.ts';
import type { Pianta, Tema } from './temi.ts';
import { caso } from './rumore.ts';

/** Raccoglie volumi semplici in una sola geometria colorata per vertice: un modello, una chiamata di disegno. */
export class Fusione {
  private readonly parti: THREE.BufferGeometry[] = [];

  /** `luce` schiarisce o scurisce ogni vertice, nelle coordinate del pezzo: ombre fra i rami, basi più scure. */
  metti(g: THREE.BufferGeometry, colore: string, x = 0, y = 0, z = 0, rot: [number, number, number] = [0, 0, 0], scala = 1, luce?: (x: number, y: number, z: number) => number): this {
    const h = g.index ? g.toNonIndexed() : g.clone();
    h.deleteAttribute('uv');
    const o = h.getAttribute('position');
    const n = o.count;
    const c = new THREE.Color(colore);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = luce ? luce(o.getX(i), o.getY(i), o.getZ(i)) : 1;
      col.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    h.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(scala, scala, scala),
    ));
    h.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parti.push(h);
    return this;
  }

  aggiungi(altra: THREE.BufferGeometry, m: THREE.Matrix4): this {
    this.parti.push(altra.clone().applyMatrix4(m));
    return this;
  }

  get vuota(): boolean { return !this.parti.length; }
  geometria(): THREE.BufferGeometry { return mergeGeometries(this.parti)!; }

  mesh(materiale = MATERIALE): THREE.Mesh {
    const m = new THREE.Mesh(this.geometria(), materiale);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

export const MATERIALE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
/** Plastica e vernice: boe e barca prendono un riflesso netto. */
const LUCIDO = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, envMapIntensity: 1.15 });

const cil = (r1: number, r2: number, h: number, n = 16): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r2, h, n);
const box = (x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z);
const sfera = (r: number, w = 16, h = 12): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h);
const scatola = (x: number, y: number, z: number, r: number): THREE.BufferGeometry => new RoundedBoxGeometry(x, y, z, 3, r);
/** Solido di rotazione da un profilo [raggio, altezza]. */
const tornio = (profilo: readonly (readonly [number, number])[], n = 32): THREE.BufferGeometry =>
  new THREE.LatheGeometry(profilo.map(([a, b]) => new THREE.Vector2(a, b)), n);
const scala = (hex: string, k: number): string => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

/* ------------------------------------------------------------ motoscafo */

/** Fianchi dello scafo per sezioni, da poppa (+z) a prua (−z): chiglia, ginocchio, fascia, bordo, coperta. */
function scafo(f: Fusione): void {
  const tagli = 22;
  const sezione = (u: number): readonly (readonly [number, number])[] => {
    const largo = 0.19 * (u < 0.42 ? 0.9 + 0.1 * (u / 0.42) : Math.max(0, 1 - ((u - 0.42) / 0.58) ** 2.1));
    const alza = u ** 2.2;
    const bordo = 0.155 + 0.065 * alza;
    return [
      [0, -0.07 + 0.1 * u ** 4], [largo * 0.78, -0.02 + 0.075 * alza], [largo * 0.97, bordo - 0.047],
      [largo * 1.0, bordo - 0.045], [largo * 1.03, bordo], [largo * 0.86, bordo + 0.006], [largo * 0.82, bordo - 0.014], [0, bordo - 0.008],
    ];
  };
  const z = (u: number): number => 0.42 - 0.94 * u;
  const colori = ['#ea6410', '#ff7f22', '#ffffff', '#ffffff', '#ffffff', '#e9e4da', '#d8b483'];
  for (let k = 0; k < colori.length; k++) for (const lato of [1, -1]) {
    const pos: number[] = [];
    const ind: number[] = [];
    for (let i = 0; i <= tagli; i++) {
      const s = sezione(i / tagli);
      for (const q of [s[k]!, s[k + 1]!]) pos.push(q[0] * lato, q[1], z(i / tagli));
      if (i === tagli) break;
      const o = i * 2;
      ind.push(...(lato > 0 ? [o, o + 2, o + 1, o + 1, o + 2, o + 3] : [o, o + 1, o + 2, o + 1, o + 3, o + 2]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(ind);
    g.computeVertexNormals();
    f.metti(g, colori[k]!);
  }
  // Specchio di poppa.
  const p = sezione(0);
  const s = new THREE.Shape([...p.slice(0, 6).map(([x, y]) => new THREE.Vector2(x, y)), ...p.slice(1, 6).reverse().map(([x, y]) => new THREE.Vector2(-x, y))]);
  f.metti(new THREE.ShapeGeometry(s), '#f2701a', 0, 0, z(0));
}

type Terna = readonly [number, number, number];
/** Cabina rastremata: base e tetto sono rettangoli [mezza larghezza, z a poppa, z a prua, quota]. */
function cabina(f: Fusione, base: readonly [number, number, number, number], tetto: readonly [number, number, number, number], bianco: string, vetro: string): void {
  const angoli = ([l, dietro, davanti, y]: readonly [number, number, number, number]): Terna[] => [[-l, y, dietro], [l, y, dietro], [l, y, davanti], [-l, y, davanti]];
  const b = angoli(base);
  const t = angoli(tetto);
  const misto = (p: Terna, q: Terna, k: number): Terna => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
  const faccia = (p: readonly Terna[], colore: string, fuori = 0): void => {
    const [a, c, d] = [p[0]!, p[1]!, p[2]!].map((x) => new THREE.Vector3(...x)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const n = c.clone().sub(a).cross(d.clone().sub(a)).normalize().multiplyScalar(fuori);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((k) => [p[k]![0] + n.x, p[k]![1] + n.y, p[k]![2] + n.z]), 3));
    g.computeVertexNormals();
    f.metti(g, colore);
  };
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const lati: readonly Terna[] = [b[i]!, b[j]!, t[j]!, t[i]!];
    faccia(lati, bianco);
    // Due vetri per fianco e due davanti, con i montanti bianchi in mezzo.
    const pezzi = i === 0 ? [[0.12, 0.88]] : [[0.07, 0.47], [0.53, 0.93]];
    for (const [da, a] of pezzi) {
      const giu = misto(lati[0]!, lati[3]!, 0.3);
      const giu2 = misto(lati[1]!, lati[2]!, 0.3);
      const su = misto(lati[0]!, lati[3]!, 0.93);
      const su2 = misto(lati[1]!, lati[2]!, 0.93);
      faccia([misto(giu, giu2, da!), misto(giu, giu2, a!), misto(su, su2, a!), misto(su, su2, da!)], vetro, 0.003);
    }
  }
}

export function creaMotoscafo(): THREE.Group {
  const f = new Fusione();
  scafo(f);
  // Doghe sul ponte di prua.
  for (const x of [-0.05, 0, 0.05]) f.metti(box(0.004, 0.004, 0.24 - Math.abs(x) * 1.4), '#a97f4d', x, 0.168, -0.21, [0.12, 0, 0]);
  f.metti(box(0.27, 0.02, 0.17), '#c99a63', 0, 0.148, 0.31); // pozzetto
  f.metti(scatola(0.24, 0.055, 0.06, 0.015), '#ffffff', 0, 0.175, 0.28); // panca
  // Cabina bassa e rastremata: dall'alto si vedono i vetri su ogni lato, il parabrezza più di tutti.
  cabina(f, [0.15, 0.225, -0.19, 0.145], [0.098, 0.18, 0.0, 0.262], '#f7f8f8', '#2f86d2');
  f.metti(scatola(0.215, 0.024, 0.2, 0.012), '#ffffff', 0, 0.27, 0.09);
  f.metti(cil(0.005, 0.005, 0.12, 6), '#5d6871', 0.07, 0.33, 0.16, [0.3, 0, 0]);
  // Motore fuoribordo.
  f.metti(scatola(0.12, 0.12, 0.13, 0.03), '#4a545c', 0, 0.215, 0.475).metti(scatola(0.125, 0.022, 0.135, 0.01), '#6d7880', 0, 0.242, 0.475);
  f.metti(box(0.045, 0.22, 0.05), '#39424a', 0, 0.07, 0.485);
  const g = new THREE.Group();
  const m = f.mesh(LUCIDO);
  m.scale.setScalar(1.06);
  g.add(m);
  return g;
}

/* ----------------------------------------------------------------- boe */

export function creaBoa(c: Colore): THREE.Mesh {
  const f = new Fusione();
  const t = TINTE[c];
  // Base comune: piatto bianco con il bordo arrotondato, scuro sotto.
  f.metti(tornio([[0, -0.05], [0.2, -0.05], [0.225, -0.01]]), '#7e898f').metti(tornio([[0.225, -0.01], [0.245, 0.015], [0.238, 0.045], [0.2, 0.055], [0, 0.055]]), '#f5f6f6');
  switch (c) {
    case 'blu':
      f.metti(tornio([[0.186, 0.05], [0.19, 0.07], [0.19, 0.215], [0.178, 0.24], [0.15, 0.251], [0.06, 0.257], [0, 0.257]]), t);
      f.metti(tornio([[0.044, 0.24], [0.044, 0.53], [0.034, 0.542], [0, 0.544]], 18), scala(t, 0.72));
      break;
    case 'gialla':
      f.metti(tornio([[0.2, 0.05], [0.202, 0.075], [0.19, 0.1], [0.032, 0.475], [0.016, 0.494], [0, 0.5]], 36), t);
      break;
    case 'verde':
      f.metti(sfera(0.2, 32, 24), t, 0, 0.215, 0);
      break;
    case 'rossa':
      f.metti(scatola(0.31, 0.31, 0.31, 0.035), t, 0, 0.205, 0, [0, 0.35, 0]);
      break;
    case 'viola':
      f.metti(new THREE.OctahedronGeometry(0.21).scale(1, 1.25, 1), t, 0, 0.3, 0);
      break;
  }
  return f.mesh(LUCIDO);
}

/** Salvagente alla base: segna le tappe obbligatorie. */
export function creaAnello(colore: string): THREE.Mesh {
  const f = new Fusione();
  const g = new THREE.TorusGeometry(0.31, 0.048, 12, 8, Math.PI / 4 - 0.01).rotateX(Math.PI / 2);
  for (let i = 0; i < 8; i++) f.metti(g, i % 2 ? '#ffffff' : colore, 0, 0.02, 0, [0, (i * Math.PI) / 4, 0]);
  return f.mesh(LUCIDO);
}

/* ----------------------------------------------------- molo, chiusa, sommergibile */

/** Asta del molo: base e altezza, per far salire la bandiera. */
export const ASTA = { x: -0.36, alta: 0.98 } as const;

export function creaPontile(): THREE.Mesh {
  const f = new Fusione();
  const legni = ['#b57a45', '#a66c39', '#c08850', '#ad733f'];
  for (let i = 0; i < 8; i++) f.metti(scatola(0.112, 0.04, 0.36, 0.008), legni[i % 4]!, -0.407 + i * 0.1163, 0.15, 0);
  for (const z of [-0.13, 0.13]) f.metti(box(0.94, 0.045, 0.05), '#7d4f2b', 0, 0.112, z);
  const cima = (a: number, b: number, z: number): void => {
    const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(a, 0.24, z), new THREE.Vector3((a + b) / 2, 0.13, z), new THREE.Vector3(b, 0.24, z));
    f.metti(new THREE.TubeGeometry(c, 8, 0.011, 6), '#d9c19a');
  };
  for (const z of [-0.185, 0.185]) {
    for (const x of [-0.43, 0, 0.43]) {
      f.metti(cil(0.042, 0.046, 0.42, 12), '#80512c', x, 0.09, z).metti(cil(0.045, 0.045, 0.03, 12), '#d8c4a2', x, 0.31, z);
      f.metti(new THREE.TorusGeometry(0.045, 0.01, 6, 14).rotateX(Math.PI / 2), '#d9c19a', x, 0.245, z);
    }
    cima(-0.43, 0, z);
    cima(0, 0.43, z);
  }
  f.metti(cil(0.02, 0.024, ASTA.alta, 12), '#f4f6f6', ASTA.x, 0.1 + ASTA.alta / 2, 0).metti(sfera(0.034, 14, 10), '#f4f6f6', ASTA.x, 0.11 + ASTA.alta, 0);
  return f.mesh();
}

/** Drappo ondulato con la sagoma di una barca. */
export function creaBandiera(colore: string): THREE.Mesh {
  const g = new THREE.PlaneGeometry(0.46, 0.28, 14, 1).translate(0.23, 0.14, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 11) * 0.03 * Math.min(1, p.getX(i) * 6));
  g.computeVertexNormals();
  const drappo = tela(`bandiera:${colore}`, 184, 112, (c) => {
    c.fillStyle = colore;
    c.fillRect(0, 0, 184, 112);
    c.fillStyle = '#ffffff';
    c.fill(new Path2D('M46 62h92l-14 22H60zM64 58V42h42l12 16zM76 38V28h10v10z'));
    c.fillStyle = colore;
    c.fillRect(74, 47, 9, 7);
    c.fillRect(90, 47, 9, 7);
  });
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: drappo, roughness: 0.8, side: THREE.DoubleSide }));
  m.castShadow = true;
  return m;
}

/** Due ante su cardini. L'apertura ruota le ante attorno ai pilastri. */
export function creaChiusa(): { gruppo: THREE.Group; ante: [THREE.Object3D, THREE.Object3D] } {
  const gruppo = new THREE.Group();
  const f = new Fusione();
  for (const x of [-0.44, 0.44]) f.metti(scatola(0.17, 0.46, 0.36, 0.025), '#9b948b', x, 0.06, 0).metti(scatola(0.21, 0.06, 0.4, 0.02), '#c9c3b9', x, 0.3, 0);
  gruppo.add(f.mesh());
  const anta = (verso: 1 | -1): THREE.Object3D => {
    const a = new Fusione();
    for (let i = 0; i < 3; i++) a.metti(scatola(0.12, 0.42, 0.09, 0.01), i % 2 ? '#a66c39' : '#b57a45', verso * (0.063 + i * 0.124), 0.14, 0);
    // La sbarra sta sopra i pilastri: si vede anche quando la chiusa è di taglio.
    for (let i = 0; i < 4; i++) a.metti(box(0.093, 0.1, 0.2), i % 2 ? '#ffffff' : '#d5362c', verso * (0.047 + i * 0.093), 0.42, 0);
    a.metti(box(0.37, 0.04, 0.11), '#5b6770', verso * 0.187, 0.08, 0);
    const perno = new THREE.Group();
    perno.position.x = -verso * 0.375;
    perno.add(a.mesh());
    gruppo.add(perno);
    return perno;
  };
  return { gruppo, ante: [anta(1), anta(-1)] };
}

export function creaSommergibile(): THREE.Mesh {
  const f = new Fusione();
  const scuro = '#33434d';
  f.metti(new THREE.TorusGeometry(0.17, 0.012, 6, 36).rotateX(Math.PI / 2).scale(2.05, 0.6, 1), '#d9f1f2', 0, 0.012, 0);
  f.metti(new THREE.CapsuleGeometry(0.118, 0.4, 10, 22).rotateZ(Math.PI / 2).scale(1, 0.82, 1), scuro, 0, 0.005, 0);
  f.metti(scatola(0.19, 0.13, 0.11, 0.035), '#3e505b', 0.02, 0.13, 0);
  f.metti(cil(0.017, 0.017, 0.2, 10), '#2a363e', 0.03, 0.27, 0).metti(cil(0.02, 0.02, 0.09, 10), '#2a363e', 0.058, 0.37, 0, [0, 0, Math.PI / 2]).metti(cil(0.016, 0.016, 0.012, 10), '#8fd0ea', 0.106, 0.37, 0, [0, 0, Math.PI / 2]);
  f.metti(box(0.05, 0.03, 0.3), scuro, -0.28, 0.03, 0).metti(box(0.06, 0.15, 0.024), scuro, -0.29, 0.07, 0);
  return f.mesh(LUCIDO);
}

export function creaSiluro(): THREE.Mesh {
  return new Fusione()
    .metti(new THREE.CapsuleGeometry(0.038, 0.16, 6, 12).rotateX(Math.PI / 2), '#46525e')
    .metti(sfera(0.039, 10, 8), '#e0428f', 0, 0, -0.085)
    .mesh();
}

/* ----------------------------------------------------------- decorazioni */

/** Foglia di palma: una striscia che sale, si apre e ricade, con il bordo a dente. Si vede da sopra e da sotto. */
function fronda(lungo: number, cade: number): THREE.BufferGeometry {
  const tagli = 12;
  const pos: number[] = [];
  const punto = (i: number, lato: number): Terna => {
    const t = i / tagli;
    const largo = 0.062 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.9)) * (i % 2 ? 0.62 : 1.12) * (lungo / 0.3);
    return [t * lungo * (1 - 0.18 * cade * t), 0.34 * lungo * Math.sin(t * 2.1) - cade * lungo * t * t - Math.abs(lato) * largo * 0.55, lato * largo];
  };
  for (let i = 0; i < tagli; i++) for (const lato of [1, -1]) {
    const [a, b, c, d] = [punto(i, 0), punto(i + 1, 0), punto(i, lato), punto(i + 1, lato)] as const;
    for (const t of [[a, b, c], [b, d, c], [a, c, b], [b, c, d]]) pos.push(...t.flat());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // Una luce sola per le due facce: le foglie in controluce non diventano nere.
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 0.94 : k % 3 === 2 ? 0.3 : -0.12)), 3));
  return g;
}

/** Palma da cocco: fusto ricurvo ad anelli e una corona di foglie che ricadono. */
function palma(f: Fusione, tema: Tema, x: number, y: number, z: number, s: number, giro: number): void {
  const piega = 0.17 * s;
  const alta = 0.6 * s;
  const [vx, vz] = [Math.cos(giro), Math.sin(giro) * 0.6];
  const fusto = (t: number): Terna => [x + vx * piega * t * t, y - 0.02 + alta * t, z + vz * piega * t * t];
  const nodi = 9;
  for (let i = 0; i < nodi; i++) {
    const a = new THREE.Vector3(...fusto(i / nodi));
    const b = new THREE.Vector3(...fusto((i + 1) / nodi));
    const r = (0.036 - 0.016 * (i / nodi)) * s * (i ? 1 : 1.25);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    const m = a.clone().lerp(b, 0.5);
    f.metti(cil(r * 1.12, r * 0.86, a.distanceTo(b) * 1.1, 9), i % 2 ? '#a07850' : '#8f6740', m.x, m.y, m.z, [e.x, e.y, e.z], 1, (_, q) => 0.92 + (q / (alta / nodi)) * 0.3);
  }
  const [cx, cy, cz] = fusto(1);
  for (let i = 0; i < 3; i++) f.metti(sfera(0.03 * s, 10, 8), '#6b4526', cx + Math.cos(i * 2.1 + giro) * 0.035 * s, cy - 0.02 * s, cz + Math.sin(i * 2.1 + giro) * 0.035 * s);
  for (let i = 0; i < 10; i++) {
    const giu = i % 2;
    const lungo = (giu ? 0.31 : 0.33) * s;
    f.metti(fronda(lungo, giu ? 0.92 : 0.46), scala(tema.palma, giu ? 0.82 : 1.06), cx, cy + (giu ? 0 : 0.012 * s), cz, [0, giro + (i * Math.PI) / 5 + giu * 0.12, 0], 1, (px) => 0.66 + 0.56 * (px / lungo));
  }
}

/** Pino marittimo: fusto nudo e chioma a ombrello, tutta in alto. */
function pino(f: Fusione, tema: Tema, x: number, y: number, z: number, s: number, giro: number): void {
  const piega = 0.05 * s;
  const cima: Terna = [x + Math.cos(giro) * piega, y + 0.4 * s, z + Math.sin(giro) * piega];
  const tronco = (a: Terna, b: Terna, r1: number, r2: number): void => {
    const [va, vb] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
    const m = va.clone().lerp(vb, 0.5);
    f.metti(cil(r2 * s, r1 * s, va.distanceTo(vb) * 1.06, 9), '#8d5b3c', m.x, m.y, m.z, [e.x, e.y, e.z]);
  };
  tronco([x, y - 0.03, z], cima, 0.034, 0.02);
  for (let i = 0; i < 3; i++) {
    const a = giro + 0.6 + i * 2.1;
    tronco([cima[0], cima[1] - 0.05 * s, cima[2]], [cima[0] + Math.cos(a) * 0.12 * s, cima[1] + 0.07 * s, cima[2] + Math.sin(a) * 0.12 * s], 0.014, 0.01);
  }
  for (let i = 0; i < 19; i++) {
    const a = i * 2.4 + giro;
    const q = Math.sqrt(i / 19);
    const su = (1 - q * q) * 0.1;
    const r = (0.092 - 0.02 * q) * s;
    f.metti(new THREE.IcosahedronGeometry(r, 1).scale(1.15, 0.72, 1.15), scala(tema.pino, 0.78 + su * 3.6 + (i % 3) * 0.05), cima[0] + Math.cos(a) * q * 0.2 * s, cima[1] + (0.09 + su) * s, cima[2] + Math.sin(a) * q * 0.2 * s, [0, a, 0], 1, (_, py) => 0.78 + 0.42 * (py / r));
  }
}

/** Casa di pescatori: muro color pastello, tetto di coppi, porta e persiane. */
function casa(f: Fusione, x: number, y: number, z: number, s: number, giro: number, k: number): void {
  const muro = ['#fff4df', '#ffd9b8', '#f7e08f', '#cfeaf2', '#ffc9bd'][k % 5]!;
  const persiane = ['#2a7fb8', '#2e8f6a', '#c2502f'][k % 3]!;
  const pezzo = (g: THREE.BufferGeometry, colore: string, dx: number, dy: number, dz: number, rx = 0): void => {
    const [c, q] = [Math.cos(giro), Math.sin(giro)];
    f.metti(g, colore, x + (dx * c + dz * q) * s, y + dy * s, z + (-dx * q + dz * c) * s, [rx, giro, 0], s);
  };
  pezzo(box(0.24, 0.22, 0.2), muro, 0, 0.08, 0);
  const tetto = new THREE.Shape([[-0.15, 0], [0.15, 0], [0, 0.105]].map(([a, b]) => new THREE.Vector2(a, b)));
  pezzo(new THREE.ExtrudeGeometry(tetto, { depth: 0.24, bevelEnabled: false }).translate(0, 0, -0.12), '#d9693f', 0, 0.185, 0);
  pezzo(box(0.034, 0.09, 0.034), '#fff4df', 0.07, 0.27, -0.04);
  pezzo(box(0.05, 0.1, 0.012), persiane, 0, 0.035, 0.102);
  for (const d of [-0.075, 0.075]) pezzo(box(0.045, 0.05, 0.012), persiane, d, 0.12, 0.102);
  pezzo(box(0.012, 0.05, 0.05), persiane, 0.122, 0.11, 0);
}

/** Ombrellone a spicchi con l'asciugamano. */
function ombrellone(f: Fusione, x: number, y: number, z: number, s: number, giro: number, k: number): void {
  const [uno, due] = ([['#ff8a4a', '#ffffff'], ['#1fa7c4', '#ffffff'], ['#ffcf3a', '#ff7d57']] as const)[k % 3]!;
  const inclina = 0.2;
  f.metti(cil(0.007, 0.007, 0.34, 8), '#f4f1ea', x + 0.02 * s, y + 0.15 * s, z, [0, 0, inclina], s);
  const spicchio = new THREE.ConeGeometry(0.17, 0.085, 3, 1, true, 0, Math.PI / 4);
  for (let i = 0; i < 8; i++) f.metti(spicchio, i % 2 ? due : uno, x - 0.018 * s, y + 0.325 * s, z, [0, (i * Math.PI) / 4, inclina], s);
  f.metti(sfera(0.012, 8, 6), due, x - 0.027 * s, y + 0.375 * s, z, [0, 0, 0], s);
  f.metti(scatola(0.1, 0.012, 0.2, 0.005), uno, x + 0.13 * s, y + 0.016, z + 0.03 * s, [0, giro, 0], s).metti(box(0.101, 0.013, 0.03), due, x + 0.13 * s, y + 0.017, z + 0.03 * s, [0, giro, 0], s);
}

/** Barca da pesca in legno: a riva poggia sulla sabbia, al largo galleggia. */
export function gozzo(f: Fusione, x: number, y: number, z: number, s: number, giro: number, k: number, sbanda = 0.16): void {
  const [fascia, fianco] = ([['#2a86c9', '#ffffff'], ['#e2573a', '#fff3da'], ['#1c9a86', '#ffffff'], ['#f2b632', '#2d6f9f']] as const)[k % 4]!;
  const guscio = (r: number, alto: number, colore: string, su: number): void => {
    const g = new THREE.SphereGeometry(r, 18, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, alto / r, 0.44);
    const p = g.getAttribute('position');
    // Prua e poppa si alzano e si stringono.
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.05 * (p.getX(i) / r) ** 4 * (1 + p.getY(i) / alto));
    g.computeVertexNormals();
    f.metti(g, colore, x, y + su * s, z, [sbanda, giro, 0], s);
  };
  guscio(0.2, 0.1, fianco, 0.085);
  const bordo = new THREE.TorusGeometry(0.197, 0.012, 6, 28).rotateX(Math.PI / 2).scale(1, 1, 0.46);
  const p = bordo.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.05 * (p.getX(i) / 0.2) ** 4);
  f.metti(bordo, fascia, x, y + 0.085 * s, z, [sbanda, giro, 0], s);
  f.metti(new THREE.CircleGeometry(0.185, 24).rotateX(-Math.PI / 2).scale(1, 1, 0.42), '#b98450', x, y + 0.062 * s, z, [sbanda, giro, 0], s);
  for (const d of [-0.07, 0.06]) f.metti(box(0.035, 0.014, 0.155), '#dcae74', x + Math.cos(giro) * d * s, y + 0.082 * s, z - Math.sin(giro) * d * s, [sbanda, giro, 0], s);
}

/** Stella marina: cinque braccia tozze. */
function stella(f: Fusione, x: number, y: number, z: number, s: number, giro: number, colore: string): void {
  for (let i = 0; i < 5; i++) {
    const a = giro + i * 1.2566;
    f.metti(sfera(0.02, 8, 6).scale(1.5, 0.5, 0.72), colore, x + Math.cos(a) * 0.022 * s, y + 0.008, z - Math.sin(a) * 0.022 * s, [0, a, 0], s);
  }
}

export function decora(f: Fusione, p: Pianta, tema: Tema, x: number, y: number, z: number, seme: number, taglia = 1): void {
  const r = (k: number): number => caso(seme, k);
  const giro = r(1) * 6.28;
  switch (p) {
    case 'palma':
      palma(f, tema, x, y, z, (0.98 + r(2) * 0.2) * taglia, giro);
      break;
    case 'palme':
      palma(f, tema, x - 0.09 * taglia, y, z + 0.05, (1.02 + r(2) * 0.16) * taglia, Math.PI + (r(3) - 0.5) * 1.6);
      palma(f, tema, x + 0.09 * taglia, y, z - 0.03, (0.76 + r(4) * 0.14) * taglia, (r(5) - 0.5) * 1.6);
      break;
    case 'pino':
      pino(f, tema, x, y, z, (1.08 + r(2) * 0.2) * taglia, giro);
      break;
    case 'pini':
      pino(f, tema, x - 0.1 * taglia, y, z + 0.05, (1.16 + r(2) * 0.16) * taglia, giro);
      pino(f, tema, x + 0.15 * taglia, y, z - 0.05, (0.84 + r(3) * 0.12) * taglia, giro + 2);
      break;
    case 'casa':
      casa(f, x, y, z, (0.98 + r(2) * 0.16) * taglia, (r(3) - 0.5) * 0.9, Math.floor(r(4) * 15));
      break;
    case 'ombrellone':
      ombrellone(f, x, y, z, taglia, (r(2) - 0.5) * 1.4, Math.floor(r(3) * 3));
      break;
    case 'gozzo':
      gozzo(f, x, y - 0.008, z, taglia, (r(2) - 0.5) * 1.5, Math.floor(r(3) * 4));
      break;
    case 'conchiglie':
      stella(f, x, y, z, 1.25 * taglia, giro, r(2) > 0.4 ? '#f2683c' : '#e8506a');
      for (let i = 0; i < 3; i++) f.metti(sfera(0.017, 10, 6).scale(1, 0.55, 0.8), ['#fff6ea', '#ffd3c2', '#f6e3ff'][i]!, x + (r(i + 5) - 0.5) * 0.26, y + 0.006, z + (r(i + 8) - 0.5) * 0.1, [0, r(i + 11) * 6, 0], taglia);
      break;
    case 'cespuglio':
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4 + giro;
        const q = Math.sqrt(i / 26);
        const su = (1 - q * q) * 0.115;
        f.metti(new THREE.IcosahedronGeometry((0.04 + r(i + 3) * 0.016) * taglia, 1), scala(tema.cespuglio, 0.62 + su * 4.2 + r(i + 20) * 0.16), x + Math.cos(a) * q * 0.135 * taglia, y + (0.03 + su) * taglia, z + Math.sin(a) * q * 0.115 * taglia, [0, 0, 0], 1, (_, py) => 0.86 + py * 5);
      }
      break;
    case 'fiori':
      for (let i = 0; i < 4; i++) {
        const fx = x + (r(i + 6) - 0.5) * 0.3;
        const fz = z + (r(i + 9) - 0.5) * 0.24;
        for (let k = 0; k < 5; k++) f.metti(sfera(0.02, 8, 5).scale(1, 0.45, 1), '#ffffff', fx + Math.cos(k * 1.257 + i) * 0.026, y + 0.045, fz + Math.sin(k * 1.257 + i) * 0.026);
        f.metti(sfera(0.015, 8, 6), '#f6c21c', fx, y + 0.055, fz);
      }
      break;
    case 'masso':
      f.metti(new THREE.DodecahedronGeometry(0.11 + r(3) * 0.03).scale(1.1, 0.9, 1), scala(tema.roccia, 1.05), x - 0.05, y + 0.05, z, [r(8), giro, 0]);
      f.metti(new THREE.DodecahedronGeometry(0.06 + r(4) * 0.02), scala(tema.roccia, 0.95), x + 0.11, y + 0.03, z + 0.06, [giro, r(8), 0]);
      break;
    case 'faro':
      f.metti(cil(0.11, 0.14, 0.07, 18), '#a39a90', x, y + 0.02, z, [0, 0, 0], taglia);
      for (let i = 0; i < 5; i++) f.metti(cil(0.075 - i * 0.006, 0.081 - i * 0.006, 0.11, 24), i % 2 ? '#ffffff' : '#e0452f', x, y + (0.105 + i * 0.11) * taglia, z, [0, 0, 0], taglia);
      f.metti(cil(0.078, 0.066, 0.024, 20), '#2f4558', x, y + 0.612 * taglia, z, [0, 0, 0], taglia).metti(cil(0.04, 0.04, 0.085, 14), '#ffe9a0', x, y + 0.665 * taglia, z, [0, 0, 0], taglia);
      f.metti(tornio([[0.062, 0], [0.05, 0.03], [0.02, 0.06], [0.008, 0.085], [0, 0.09]], 18), '#e0452f', x, y + 0.705 * taglia, z, [0, 0, 0], taglia);
      f.metti(box(0.034, 0.06, 0.02), '#2f4558', x, y + 0.075 * taglia, z + 0.08 * taglia, [0, 0, 0], taglia);
      break;
    case 'vulcano':
      f.metti(tornio([[0.35, -0.06], [0.24, 0.1], [0.15, 0.27], [0.11, 0.34], [0.085, 0.335], [0.07, 0.3]], 11), '#6b5a50', x, y, z).metti(cil(0.086, 0.086, 0.02, 11), '#ff7a2e', x, y + 0.315, z);
      for (let i = 0; i < 3; i++) f.metti(sfera(0.05 + i * 0.022, 12, 9), '#f4f3f0', x + i * 0.05, y + 0.42 + i * 0.09, z);
      break;
    case 'antenna':
      for (let i = 0; i < 3; i++) f.metti(cil(0.009, 0.009, 0.44, 6), '#66727b', x + Math.sin(i * 2.09) * 0.045, y + 0.2, z + Math.cos(i * 2.09) * 0.045, [Math.cos(i * 2.09) * -0.1, 0, Math.sin(i * 2.09) * 0.1]);
      f.metti(sfera(0.085, 18, 10).scale(1, 1, 0.4), '#f4f6f6', x, y + 0.38, z + 0.05, [-0.5, giro * 0.1, 0]).metti(sfera(0.02, 8, 6), '#f2701a', x, y + 0.47, z);
      break;
    case 'cupola':
      f.metti(cil(0.18, 0.19, 0.1, 24), '#f1f3f3', x, y + 0.04, z).metti(new THREE.SphereGeometry(0.17, 24, 12, 0, 6.283, 0, 1.571), '#5fa9d8', x, y + 0.09, z);
      f.metti(box(0.05, 0.02, 0.19), '#f1f3f3', x, y + 0.255, z).metti(scatola(0.1, 0.1, 0.08, 0.01), '#dbe0e2', x + 0.19, y + 0.04, z + 0.05);
      break;
  }
}

/** Penombra morbida sul mare, sotto ciò che galleggia. */
const PENOMBRA = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
export function creaPenombra(lx: number, lz: number, forza = 0.5): THREE.Mesh {
  const t = tela('penombra', 64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,38,50,1)');
    g.addColorStop(0.55, 'rgba(0,38,50,.62)');
    g.addColorStop(1, 'rgba(0,38,50,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  const m = new THREE.Mesh(PENOMBRA, new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: forza, depthWrite: false }));
  m.scale.set(lx, 1, lz);
  m.position.y = 0.006;
  m.renderOrder = -1;
  return m;
}
export const GEOMETRIE_FISSE: readonly THREE.BufferGeometry[] = [PENOMBRA];

/* --------------------------------------------------- targhette e texture */

const cache = new Map<string, THREE.CanvasTexture>();

export function tela(chiave: string, w: number, h: number, disegna: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  let t = cache.get(chiave);
  if (!t) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    disegna(canvas.getContext('2d')!);
    t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    cache.set(chiave, t);
  }
  return t;
}

/** Targhetta tonda con un'icona ed eventuale numero, sempre rivolta verso chi guarda. */
export function texturaTarga(icona: NomeIcona, fondo: string, segno = '#ffffff', numero?: number): THREE.CanvasTexture {
  return tela(`targa:${icona}:${fondo}:${segno}:${numero ?? ''}`, 128, 128, (c) => {
    c.beginPath();
    c.arc(64, 64, 56, 0, 7);
    c.fillStyle = '#ffffff';
    c.fill();
    c.beginPath();
    c.arc(64, 64, 48, 0, 7);
    const luce = c.createLinearGradient(0, 16, 0, 112);
    luce.addColorStop(0, scala(fondo, 1.25));
    luce.addColorStop(0.5, fondo);
    c.fillStyle = luce;
    c.fill();
    c.lineWidth = 2.6;
    c.strokeStyle = segno;
    c.lineCap = c.lineJoin = 'round';
    c.save();
    c.translate(numero === undefined ? 24 : 16, 24);
    c.scale(numero === undefined ? 3.33 : 2.6, 3.33);
    for (const d of TRATTI[icona]) c.stroke(new Path2D(d));
    c.restore();
    if (numero !== undefined) {
      c.fillStyle = segno;
      c.font = '700 58px Andika, sans-serif';
      c.textAlign = 'center';
      c.fillText(String(numero), 92, 86);
    }
  });
}

export function creaTarga(t: THREE.Texture, lato = 0.42): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
  s.scale.setScalar(lato);
  s.renderOrder = 20;
  return s;
}
