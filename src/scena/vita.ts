import * as THREE from 'three';
import type { Mappa } from '../nucleo/tipi.ts';
import { Fusione, gozzo } from './modelli.ts';
import { caso } from './rumore.ts';

/**
 * Ciò che si muove da solo: gabbiani, vele, delfini. Sta tutto fuori dalle caselle o ben sopra, non
 * tocca le regole e dipende solo dal tempo: a tempo fermo la scena è una fotografia.
 */
export interface Vita {
  readonly gruppo: THREE.Group;
  muovi(tempo: number): void;
}

const GIRO = Math.PI * 2;

/** Ala in due pezzi: chiara vicino al corpo, grigia e con la punta nera in fondo. */
function ala(verso: 1 | -1): THREE.BufferGeometry {
  const f = new Fusione();
  const foglia = (punti: readonly (readonly [number, number, number])[], colore: string): void => {
    const g = new THREE.BufferGeometry();
    const pos: number[] = [];
    for (let i = 1; i < punti.length - 1; i++) for (const t of [[0, i, i + 1], [0, i + 1, i]]) for (const k of t) pos.push(punti[k]![0], punti[k]![1], punti[k]![2] * verso);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    f.metti(g, colore);
  };
  foglia([[0.045, 0, 0], [0.055, 0.022, 0.1], [0.012, 0.026, 0.2], [-0.035, 0.02, 0.19], [-0.03, 0.012, 0.09], [-0.035, 0, 0]], '#e6eef2');
  foglia([[0.012, 0.026, 0.2], [-0.02, 0.018, 0.265], [-0.05, 0.012, 0.29], [-0.035, 0.02, 0.19]], '#3c4a55');
  return f.geometria();
}

function creaGabbiano(): { corpo: THREE.BufferGeometry; ali: [THREE.BufferGeometry, THREE.BufferGeometry] } {
  const f = new Fusione();
  f.metti(new THREE.SphereGeometry(0.034, 12, 8).scale(2.3, 0.9, 0.95), '#ffffff', 0, 0, 0).metti(new THREE.SphereGeometry(0.024, 10, 8), '#ffffff', 0.082, 0.012, 0);
  f.metti(new THREE.ConeGeometry(0.009, 0.036, 6).rotateZ(-Math.PI / 2), '#f5a31c', 0.118, 0.008, 0);
  f.metti(new THREE.BoxGeometry(0.05, 0.006, 0.05), '#ffffff', -0.09, 0.004, 0);
  return { corpo: f.geometria(), ali: [ala(1), ala(-1)] };
}

/** Barca a vela: scafo, randa e fiocco gonfi di vento. */
function creaVela(k: number): THREE.BufferGeometry {
  const f = new Fusione();
  gozzo(f, 0, -0.02, 0, 1.5, 0, k, 0);
  f.metti(new THREE.CylinderGeometry(0.009, 0.011, 0.8, 8), '#a9784a', 0.03, 0.46, 0);
  const telo = (punti: readonly [number, number][], colore: string, x: number): void => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(punti.map(([a, b]) => new THREE.Vector2(a, b))), 1).toNonIndexed();
    // Più triangoli e una pancia verso sottovento.
    const pos: number[] = [];
    const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), i)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const n = 7;
    const punto = (i: number, j: number): THREE.Vector3 => {
      const [u, v] = [i / n, j / n];
      const w = 1 - u - v;
      return a.clone().multiplyScalar(w).addScaledVector(b, u).addScaledVector(c, v).setZ(27 * u * v * w * 0.07);
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      const t = [[punto(i, j), punto(i + 1, j), punto(i, j + 1)]];
      if (i + j < n - 1) t.push([punto(i + 1, j), punto(i + 1, j + 1), punto(i, j + 1)]);
      for (const [p, q, r] of t) for (const v of [p!, q!, r!, p!, r!, q!]) pos.push(v.x, v.y, v.z);
    }
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    s.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, q) => [-0.25, 0.45, 0.85][q % 3]!), 3));
    f.metti(s, colore, x, 0, 0);
  };
  telo([[0, 0.17], [-0.33, 0.17], [0, 0.84]], '#ffffff', 0.015);
  telo([[0, 0.13], [0, 0.74], [0.25, 0.13]], ['#ff8a4a', '#ffffff', '#ffd24a', '#8fd3ea'][k % 4]!, 0.05);
  return f.geometria();
}

function creaDelfino(): THREE.BufferGeometry {
  const f = new Fusione();
  const g = new THREE.SphereGeometry(0.075, 18, 12).scale(2.6, 1, 0.9);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.195;
    const stretto = x < 0 ? 1 - 0.72 * x * x : 1 - 0.3 * x * x;
    // Il corpo segue l'arco del salto.
    p.setXYZ(i, p.getX(i), p.getY(i) * stretto - 0.055 * x * x, p.getZ(i) * stretto);
  }
  g.computeVertexNormals();
  f.metti(g, '#4f87a8', 0, 0, 0, [0, 0, 0], 1, (_, y) => (y < -0.012 ? 1.75 : 1));
  f.metti(new THREE.SphereGeometry(0.022, 10, 8).scale(2, 0.75, 1), '#5f97b6', 0.2, -0.06, 0);
  f.metti(new THREE.ConeGeometry(0.036, 0.085, 4).scale(1, 1, 0.3), '#3f7593', -0.02, 0.095, 0, [0, 0, 0.5]);
  for (const v of [1, -1]) {
    f.metti(new THREE.ConeGeometry(0.03, 0.1, 4).scale(1, 1, 0.3), '#3f7593', 0.07, -0.05, 0.075 * v, [1.9 * v, 0, 0.5]);
    f.metti(new THREE.ConeGeometry(0.034, 0.1, 4).scale(1, 1, 0.35), '#3f7593', -0.215, -0.066, 0.042 * v, [1.57 * v, 0, 0.5]);
  }
  return f.geometria();
}

const PIUMA = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.12 });
const LEGNO = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
const PELLE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 });
const SCHIUMA = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false });
const ANELLO = new THREE.RingGeometry(0.72, 1, 28).rotateX(-Math.PI / 2);
const SCIA = new THREE.PlaneGeometry(1, 0.05).rotateX(-Math.PI / 2);
const GABBIANO = creaGabbiano();
const VELE = [0, 1, 2].map(creaVela);
const DELFINO = creaDelfino();

export const GEOMETRIE_VITA: readonly THREE.BufferGeometry[] = [ANELLO, SCIA, GABBIANO.corpo, ...GABBIANO.ali, ...VELE, DELFINO];

const ombra = (m: THREE.Mesh): THREE.Mesh => {
  m.castShadow = true;
  return m;
};

export function creaVita(m: Mappa, riflesso: <T extends THREE.Object3D>(o: T) => T): Vita {
  const gruppo = new THREE.Group();
  const [l, h] = [m.larghezza / 2, m.altezza / 2];

  // Due stormi: uno gira sull'isola del faro, l'altro passa al largo verso ovest.
  const gabbiani = Array.from({ length: 6 }, (_, i) => {
    const g = new THREE.Group();
    const a = new THREE.Mesh(GABBIANO.ali[0], PIUMA);
    const b = new THREE.Mesh(GABBIANO.ali[1], PIUMA);
    g.add(ombra(new THREE.Mesh(GABBIANO.corpo, PIUMA)), ombra(a), ombra(b));
    g.scale.setScalar(1.05 + caso(i, 61) * 0.35);
    gruppo.add(riflesso(g));
    const primo = i < 4;
    return {
      g, a, b, cx: primo ? l + 1.6 : -l - 1.4, cz: primo ? -h - 0.6 : -h - 2.4, r: (primo ? 1.5 : 1.9) + caso(i, 62) * 1.3,
      alto: 1.25 + caso(i, 63) * 0.75, fase: caso(i, 64) * GIRO, passo: (0.2 + caso(i, 65) * 0.1) * (primo ? 1 : -1),
    };
  });

  // Le vele bordeggiano nel corridoio libero fra gli isolotti a nord.
  const vele = [{ z: -h - 3.55, v: 0.1, s: 1.05, da: 0.2 }, { z: -h - 7.3, v: -0.075, s: 1.3, da: 0.66 }, { z: -h - 3.45, v: 0.1, s: 0.8, da: 0.78 }].map((q, i) => {
    const g = new THREE.Group();
    const scafo = ombra(new THREE.Mesh(VELE[i]!, LEGNO));
    const scia = new THREE.Mesh(SCIA, SCHIUMA);
    scia.position.set(-0.42, 0.012, 0);
    g.add(riflesso(scafo), scia);
    g.scale.setScalar(q.s);
    if (q.v < 0) g.rotation.y = Math.PI;
    gruppo.add(g);
    return { ...q, g, scafo };
  });

  // Coppie di delfini: saltano e spariscono, poi qualche secondo di quiete.
  const delfini = [0, 1].map(() => {
    const d = ombra(new THREE.Mesh(DELFINO, PELLE));
    const su = new THREE.Mesh(ANELLO, SCHIUMA.clone());
    const giu = new THREE.Mesh(ANELLO, SCHIUMA.clone());
    gruppo.add(riflesso(d), su, giu);
    return { d, su, giu };
  });

  return {
    gruppo,
    muovi(tempo) {
      for (const q of gabbiani) {
        const a = q.fase + tempo * q.passo;
        q.g.position.set(q.cx + Math.cos(a) * q.r, q.alto + Math.sin(tempo * 0.7 + q.fase) * 0.12, q.cz + Math.sin(a) * q.r * 0.7);
        const verso = Math.sign(q.passo);
        q.g.rotation.set(0, -Math.atan2(Math.cos(a) * 0.7 * verso, -Math.sin(a) * verso), 0);
        q.g.rotateX(0.28 * verso);
        // Battono le ali a tratti, poi planano.
        const batte = Math.max(0, Math.sin(tempo * 0.55 + q.fase * 3)) ** 0.5;
        const su = 0.16 + Math.sin(tempo * 9 + q.fase) * 0.5 * batte;
        q.a.rotation.x = -su;
        q.b.rotation.x = su;
      }
      for (const [i, q] of vele.entries()) {
        const largo = 2 * l + 18;
        const s = ((((q.da * largo + tempo * q.v) % largo) + largo) % largo) - largo / 2;
        q.g.position.set(s, Math.sin(tempo * 1.1 + i * 2) * 0.015, q.z);
        q.scafo.rotation.set(0.07 + Math.sin(tempo * 0.9 + i) * 0.035, 0, Math.sin(tempo * 1.3 + i) * 0.02);
      }
      const PERIODO = 11;
      const quale = Math.floor(tempo / PERIODO);
      const t = tempo - quale * PERIODO;
      const sud = quale % 2 === 1;
      delfini.forEach(({ d, su, giu }, i) => {
        const k = (t - 3 - i * 0.55) / 1.5;
        const da = sud ? l * 0.1 + i * 0.35 : l * 0.32 + i * 0.4;
        const z = sud ? h + 1.95 + i * 0.28 : -h - 1.55 - i * 0.25;
        const lungo = 1.25;
        d.visible = tempo > 0 && k > -0.05 && k < 1.05;
        d.position.set(da - k * lungo, 0.52 * 4 * k * (1 - k) - 0.12, z);
        // Il muso punta sempre lungo la traiettoria.
        d.rotation.set(0, Math.PI, Math.atan2(0.52 * 4 * (1 - 2 * k), lungo), 'YXZ');
        for (const [anello, quando, x] of [[su, 0.06, da - 0.06 * lungo], [giu, 0.94, da - 0.94 * lungo]] as const) {
          const e = (k - quando) / 0.9;
          anello.visible = tempo > 0 && e > 0 && e < 1;
          anello.position.set(x, 0.014, z);
          anello.scale.setScalar(0.06 + e * 0.3);
          anello.material.opacity = 0.8 * (1 - e);
        }
      });
    },
  };
}
