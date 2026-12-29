import * as THREE from 'three';
import type { Tema } from './temi.ts';
import { caso, liscio } from './rumore.ts';

interface Forma { readonly pos: THREE.Vector3[]; readonly nor: THREE.Vector3[]; readonly indici: number[] }

/**
 * Un masso scolpito da piani: facce ampie, spigoli smussati. Gli smussi sfumano fra le normali delle
 * facce vicine e prendono la luce come pietra consumata dal mare.
 */
function scolpisci(k: number): Forma {
  const r = (i: number): number => caso(k * 3.7 + 1, i, 9);
  const piani: { n: THREE.Vector3; d: number }[] = [
    { n: new THREE.Vector3((r(1) - 0.5) * 0.4, 1, (r(2) - 0.5) * 0.4 + 0.08).normalize(), d: 0.74 + r(3) * 0.2 },
    { n: new THREE.Vector3(0, -1, 0), d: 0.9 },
  ];
  const lati = 5 + Math.floor(r(4) * 3);
  for (let i = 0; i < lati; i++) {
    const a = ((i + (r(i + 10) - 0.5) * 0.55) / lati) * Math.PI * 2;
    piani.push({ n: new THREE.Vector3(Math.cos(a), 0.1 + r(i + 20) * 0.26, Math.sin(a)).normalize(), d: 0.84 + r(i + 30) * 0.18 });
  }
  for (let i = 0; i < 4; i++) {
    const a = ((i + r(i + 40)) / 4) * Math.PI * 2;
    piani.push({ n: new THREE.Vector3(Math.cos(a) * 0.72, 0.62 + r(i + 50) * 0.35, Math.sin(a) * 0.72).normalize(), d: 0.9 + r(i + 60) * 0.12 });
  }
  // Vertici: incontri di tre piani che stanno dentro tutti gli altri.
  const vertici: { p: THREE.Vector3; di: [number, number, number] }[] = [];
  const m = new THREE.Matrix3();
  for (let a = 0; a < piani.length; a++) for (let b = a + 1; b < piani.length; b++) for (let c = b + 1; c < piani.length; c++) {
    const [A, B, C] = [piani[a]!, piani[b]!, piani[c]!];
    m.set(A.n.x, A.n.y, A.n.z, B.n.x, B.n.y, B.n.z, C.n.x, C.n.y, C.n.z);
    if (Math.abs(m.determinant()) < 1e-4) continue;
    const p = new THREE.Vector3(A.d, B.d, C.d).applyMatrix3(m.invert());
    if (piani.every((q) => q.n.dot(p) <= q.d + 1e-6)) vertici.push({ p, di: [a, b, c] });
  }
  const pos: THREE.Vector3[] = [];
  const nor: THREE.Vector3[] = [];
  const indici: number[] = [];
  // Le facce vicine condividono i vertici uguali: la scheda grafica ne lavora circa un quinto.
  const noti = new Map<string, number>();
  const vertice = (p: THREE.Vector3, n: THREE.Vector3): number => {
    const k = [...p.toArray(), ...n.toArray()].map((x) => x.toFixed(6)).join();
    let i = noti.get(k);
    if (i === undefined) {
      noti.set(k, i = pos.push(p) - 1);
      nor.push(n);
    }
    return i;
  };
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const triangolo = (p: readonly THREE.Vector3[], n: readonly THREE.Vector3[]): void => {
    const verso = ab.subVectors(p[1]!, p[0]!).cross(ac.subVectors(p[2]!, p[0]!)).dot(n[0]!.clone().add(n[1]!).add(n[2]!));
    for (const i of verso >= 0 ? [0, 1, 2] : [0, 2, 1]) indici.push(vertice(p[i]!, n[i]!));
  };
  const centri = piani.map((_, f) => {
    const suoi = vertici.filter((v) => v.di.includes(f));
    return suoi.reduce((s, v) => s.add(v.p), new THREE.Vector3()).divideScalar(Math.max(1, suoi.length));
  });
  const SMUSSO = 0.12;
  const dentro = (f: number, v: { p: THREE.Vector3 }): THREE.Vector3 => {
    const l = centri[f]!.distanceTo(v.p);
    return v.p.clone().lerp(centri[f]!, Math.min(0.45, SMUSSO / Math.max(l, 1e-3)));
  };
  piani.forEach(({ n }, f) => {
    const suoi = vertici.filter((v) => v.di.includes(f));
    if (suoi.length < 3) return;
    const u = suoi[0]!.p.clone().sub(centri[f]!).normalize();
    const w = n.clone().cross(u);
    const giro = suoi.map((v) => {
      const d = v.p.clone().sub(centri[f]!);
      return { a: Math.atan2(d.dot(w), d.dot(u)), q: dentro(f, v) };
    }).sort((x, y) => x.a - y.a).map((x) => x.q);
    for (let i = 0; i < giro.length; i++) triangolo([centri[f]!, giro[i]!, giro[(i + 1) % giro.length]!], [n, n, n]);
  });
  const normale = (f: number): THREE.Vector3 => piani[f]!.n;
  for (let i = 0; i < vertici.length; i++) {
    const v = vertici[i]!;
    const [a, b, c] = v.di;
    triangolo([dentro(a, v), dentro(b, v), dentro(c, v)], [normale(a), normale(b), normale(c)]);
    for (let j = i + 1; j < vertici.length; j++) {
      const q = vertici[j]!;
      const comuni = v.di.filter((x) => q.di.includes(x));
      if (comuni.length !== 2) continue;
      const [f, g] = comuni as [number, number];
      triangolo([dentro(f, v), dentro(f, q), dentro(g, q)], [normale(f), normale(f), normale(g)]);
      triangolo([dentro(f, v), dentro(g, q), dentro(g, v)], [normale(f), normale(g), normale(g)]);
    }
  }
  return { pos, nor, indici };
}
const FORME = Array.from({ length: 12 }, (_, k) => scolpisci(k));

/** Grana minuta nel colore, uguale per tutti gli oggetti dello stesso materiale: toglie l'aspetto di plastica. */
export function granuloso(mat: THREE.MeshStandardMaterial, scala: number, forza: number): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrana;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGrana = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
varying vec3 vGrana;
float grano(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float grana(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(grano(i), grano(i + vec3(1,0,0)), f.x), mix(grano(i + vec3(0,1,0)), grano(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(grano(i + vec3(0,0,1)), grano(i + vec3(1,0,1)), f.x), mix(grano(i + vec3(0,1,1)), grano(i + vec3(1,1,1)), f.x), f.y), f.z);
}`).replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= 1.0 + ${forza.toFixed(3)} * (grana(vGrana * ${scala.toFixed(1)}) * 0.6 + grana(vGrana * ${(scala * 3.1).toFixed(1)}) * 0.4 - 0.5);`);
  };
  mat.customProgramCacheKey = () => `grana:${scala}:${forza}`;
  return mat;
}
const PIETRA = granuloso(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 9, 0.42);

export interface Masso { readonly x: number; readonly z: number; readonly y: number; readonly r: number; readonly alto: number; readonly seme: number }

/** Tutti i massi in una sola geometria: chiari in alto, bagnati alla base, sommersi sotto il pelo dell'acqua. */
export function creaMassi(massi: readonly Masso[], tema: Tema): THREE.Mesh | null {
  if (!massi.length) return null;
  const base = new THREE.Color(tema.roccia);
  const caldo = base.clone().lerp(new THREE.Color('#c9a98a'), 0.35);
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const mat = new THREE.Matrix4();
  const matN = new THREE.Matrix3();
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const indici: number[] = [];
  for (const s of massi) {
    const forma = FORME[Math.floor(caso(s.seme, 1) * FORME.length)]!;
    mat.compose(
      new THREE.Vector3(s.x, s.y, s.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler((caso(s.seme, 2) - 0.5) * 0.3, caso(s.seme, 3) * 6.28, (caso(s.seme, 4) - 0.5) * 0.3)),
      new THREE.Vector3(s.r * (0.95 + caso(s.seme, 5) * 0.2), s.alto, s.r),
    );
    matN.getNormalMatrix(mat);
    const tono = 0.86 + caso(s.seme, 6) * 0.24;
    const tinta = caso(s.seme, 7) * 0.8;
    const da = pos.length / 3;
    for (const i of forma.indici) indici.push(da + i);
    forma.pos.forEach((p, i) => {
      v.copy(p).applyMatrix4(mat);
      n.copy(forma.nor[i]!).applyMatrix3(matN).normalize();
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      const asciutto = liscio(0.015, 0.075, v.y);
      const luce = tono * (0.5 + 0.5 * asciutto) * (0.74 + 0.26 * liscio(0, s.alto * 0.9, v.y)) * (0.94 + 0.14 * Math.max(0, n.y));
      c.copy(base).lerp(caldo, tinta).multiplyScalar(luce);
      col.push(c.r, c.g, c.b);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(indici);
  const mesh = new THREE.Mesh(g, PIETRA);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
