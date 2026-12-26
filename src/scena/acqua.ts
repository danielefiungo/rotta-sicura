import * as THREE from 'three';
import type { Mappa } from '../nucleo/tipi.ts';
import type { Tema } from './temi.ts';
import type { Campo } from './terreno.ts';
import { MARGINE } from './terreno.ts';
import { caso } from './rumore.ts';

/** Il mare prosegue ben oltre la mappa: riempie lo schermo con qualsiasi finestra. */
const LARGO = 420;
/** Gli oggetti su questo livello si specchiano nell'acqua. */
export const RIFLESSI = 1;

/**
 * Pendenze e altezza di un mare che si ripete senza giunte: somma di onde con periodo intero.
 * Calcolata una volta sola; lo shader ne fa scorrere tre copie a scale diverse.
 */
function creaOnde(): THREE.DataTexture {
  const n = 256;
  const onde = Array.from({ length: 34 }, (_, i) => {
    const kx = Math.round((caso(i, 1) - 0.5) * 12);
    const ky = Math.round(2 + caso(i, 2) * 12);
    return { kx, ky, f: caso(i, 3) * 6.283, a: 1 / Math.hypot(kx, ky) ** 1.15 };
  });
  const v = new Float32Array(n * n * 3);
  const giro = (Math.PI * 2) / n;
  let maxG = 0;
  let maxH = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let dx = 0;
    let dy = 0;
    let h = 0;
    for (const o of onde) {
      const t = (o.kx * x + o.ky * y) * giro + o.f;
      const c = Math.cos(t) * o.a;
      dx += c * o.kx;
      dy += c * o.ky;
      h += Math.sin(t) * o.a;
    }
    v.set([dx, dy, h], (y * n + x) * 3);
    maxG = Math.max(maxG, Math.abs(dx), Math.abs(dy));
    maxH = Math.max(maxH, Math.abs(h));
  }
  const dati = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    dati.set([127.5 + (v[i * 3]! / maxG) * 127, 127.5 + (v[i * 3 + 1]! / maxG) * 127, 127.5 + (v[i * 3 + 2]! / maxH) * 127, 255], i * 4);
  }
  const t = new THREE.DataTexture(dati, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
let onde: THREE.DataTexture | null = null;

const VERTICE = /* glsl */ `
varying vec2 vCella; varying vec2 vUv; varying vec3 vMondo;
uniform vec2 dim;
void main() {
  vCella = vec2(position.x, -position.z) + dim * 0.5;
  vUv = (vCella + ${MARGINE.toFixed(1)}) / (dim + ${(2 * MARGINE).toFixed(1)});
  vec4 m = modelMatrix * vec4(position, 1.0);
  vMondo = m.xyz;
  gl_Position = projectionMatrix * viewMatrix * m;
}`;

const FRAMMENTO = /* glsl */ `
precision highp float;
varying vec2 vCella; varying vec2 vUv; varying vec3 vMondo;
uniform sampler2D campo; uniform sampler2D onde; uniform sampler2D specchio;
uniform float tempo; uniform float griglia; uniform float riflessi; uniform vec2 dim; uniform vec2 schermo; uniform vec2 foschia;
uniform vec3 fondo; uniform vec3 medio; uniform vec3 basso; uniform vec3 nebbia;
float caso(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rumore(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(caso(i), caso(i + vec2(1, 0)), f.x), mix(caso(i + vec2(0, 1)), caso(i + vec2(1, 1)), f.x), f.y);
}
// Un trattino bianco incurvato per ogni riquadro: la cresta di un'onda che nasce e si spegne.
float cresta(vec2 p, float k) {
  vec2 i = floor(p), f = fract(p) - 0.5;
  float a = caso(i + k), b = caso(i + k + 17.0);
  f -= (vec2(a, b) - 0.5) * 0.5;
  float x = f.x / (0.09 + 0.07 * b);
  float y = f.y + 0.034 * (1.0 - x * x);
  float vita = max(0.0, sin(tempo * 0.45 + a * 40.0)) * step(0.52, caso(i + k + 5.0));
  return (1.0 - smoothstep(0.35, 1.0, abs(x))) * (1.0 - smoothstep(0.008, 0.026, abs(y))) * vita;
}
void main() {
  vec3 c = texture2D(campo, vUv).rgb;
  // Tre mari sovrapposti: onda lunga, onda corta, increspatura.
  vec3 o1 = texture2D(onde, vCella * vec2(0.085, 0.125) + tempo * vec2(0.006, 0.012)).rgb * 2.0 - 1.0;
  vec3 o2 = texture2D(onde, vCella * vec2(0.21, 0.27) - tempo * vec2(0.013, 0.010) + 0.37).rgb * 2.0 - 1.0;
  vec3 o3 = texture2D(onde, vCella * vec2(0.55, 0.62) + tempo * vec2(0.021, -0.026) + 0.71).rgb * 2.0 - 1.0;
  float lontano = distance(cameraPosition, vMondo);
  vec2 pend = o1.xy * 0.20 + o2.xy * 0.13 + o3.xy * 0.08;
  float alt = o1.z * 0.55 + o2.z * 0.3 + o3.z * 0.15;
  vec3 N = normalize(vec3(-pend.x, 1.0, pend.y));
  vec3 V = normalize(cameraPosition - vMondo);

  // Il fondale scende allontanandosi dalla riva: è la stessa curva del terreno.
  float prof = 0.12 + 0.95 * (1.0 - min(1.0, pow(c.g * 2.0, 0.6)));
  float macchie = rumore(vCella * 0.28 + 3.0) - 0.5;
  float p = prof + macchie * 0.22;
  vec3 corpo = mix(basso, medio, smoothstep(0.12, 0.62, p));
  corpo = mix(corpo, fondo, smoothstep(0.62, 1.2, p));
  corpo *= 1.0 + 1.5 * dot(N.xz, vec2(-0.62, -0.5));
  corpo += basso * 0.20 * smoothstep(0.15, 0.75, alt);
  float opaco = mix(0.36, 1.0, min(1.0, (1.0 - exp(-prof * 2.7)) / (1.0 - exp(-0.92 * 2.7))));
  // Reti di luce sul fondo basso.
  float rete = 1.0 - abs(o2.z + o3.z * 0.8);
  corpo += vec3(0.75, 0.95, 0.8) * pow(max(rete, 0.0), 7.0) * (1.0 - smoothstep(0.2, 0.75, prof)) * 0.22;
  // Penombra dove l'acqua tocca i massi.
  corpo *= 1.0 - 0.30 * smoothstep(0.16, 0.46, c.r) * (1.0 - c.b);

  // Cielo e oggetti specchiati, piegati dalle onde.
  float nv = max(0.0, dot(N, V));
  float fres = 0.03 + 0.54 * pow(1.0 - nv, 3.4);
  vec3 R = reflect(-V, N);
  vec3 cielo = mix(vec3(0.64, 0.90, 0.97), vec3(0.24, 0.64, 0.86), smoothstep(0.15, 0.95, R.y));
  vec2 s = gl_FragCoord.xy / schermo;
  s = vec2(1.0 - s.x, s.y) + vec2(pend.x * 0.040, pend.y * 0.085) * min(1.0, 18.0 / lontano);
  vec4 oggetti = texture2D(specchio, s) * riflessi;
  vec3 riflesso = oggetti.rgb + cielo * (1.0 - oggetti.a);
  float forza = mix(fres, max(fres, 0.42), oggetti.a);
  float pieno = opaco + forza - opaco * forza;
  vec3 col = (corpo * opaco * (1.0 - forza) + riflesso * forza) / pieno;

  // Scintille di un sole basso all'orizzonte.
  vec3 H = normalize(V + normalize(vec3(-0.42, 0.62, -0.66)));
  vec2 fine = o2.xy * 0.10 + o3.xy * 0.24;
  float luccica = pow(max(dot(normalize(vec3(-fine.x, 1.0, fine.y)), H), 0.0), 900.0);
  // Solo qualche cresta brilla: mai una distesa bianca.
  col += vec3(1.0, 0.98, 0.9) * min(1.0, luccica * 1.5) * 0.5 * smoothstep(0.35, 0.8, o1.z * 0.5 + o2.z * 0.7);
  float linee = min(1.0, cresta(vCella / vec2(1.9, 1.35), 0.0) + cresta(vCella / vec2(1.9, 1.35) + vec2(0.37, 0.61), 9.0));
  col = mix(col, vec3(1.0), linee * 0.8 * smoothstep(70.0, 30.0, lontano));

  // Schiuma: densa contro i massi, poi un anello che respira.
  float onda = sin(tempo * 0.9 + rumore(vCella * 1.6) * 6.28) * 0.03;
  float grano = rumore(vCella * 7.0 + tempo * 0.15) * 0.65 + rumore(vCella * 17.0 - tempo * 0.2) * 0.35;
  float bordo = c.r + onda + (grano - 0.5) * 0.20;
  float schiuma = smoothstep(0.36, 0.47, bordo) * 0.95 * (1.0 - c.b);
  schiuma = max(schiuma, (smoothstep(0.135, 0.165, bordo) - smoothstep(0.18, 0.225, bordo)) * 0.62 * (1.0 - c.b));
  // Risacca: davanti alle spiagge tre file di onde nascono al largo, corrono a riva, si stendono sulla sabbia e si spengono.
  float riva = c.r * 0.72 + c.g * 0.56 + (grano - 0.5) * 0.05 + (rumore(vCella * 1.3) - 0.5) * 0.10;
  for (int i = 0; i < 3; i++) {
    float v = fract(tempo * 0.075 + float(i) / 3.0);
    float dove = mix(0.10, 0.66, pow(v, 0.8));
    float d = riva - dove;
    float cresta = smoothstep(0.022 + 0.010 * v, 0.0, abs(d));
    // Dietro la cresta resta una trina che si dirada.
    float trina = smoothstep(-0.16, -0.01, d) * step(d, 0.0) * smoothstep(0.50, 0.80, grano + 0.25 * v) * 0.75;
    schiuma = max(schiuma, max(cresta, trina) * smoothstep(0.0, 0.22, v) * smoothstep(1.0, 0.82, v) * c.b);
  }
  schiuma = max(schiuma, smoothstep(0.465, 0.515, c.r + onda * 0.8 + (grano - 0.5) * 0.08) * 0.8 * c.b);
  col = mix(col, vec3(0.97, 1.0, 1.0), schiuma);
  pieno = max(pieno, schiuma);

  // La griglia si ferma dove finiscono le caselle: è l'unico segno del limite.
  vec2 dentro = min(vCella, dim - vCella);
  float gioco = smoothstep(-0.02, 0.0, min(dentro.x, dentro.y));
  vec2 g = abs(fract(vCella) - 0.5); vec2 d = fwidth(vCella);
  float riga = max(smoothstep(0.5 - d.x * 1.4, 0.5 - d.x * 0.3, g.x), smoothstep(0.5 - d.y * 1.4, 0.5 - d.y * 0.3, g.y));
  col = mix(col, vec3(0.94, 1.0, 1.0), riga * griglia * gioco * 0.42);

  col = mix(col, nebbia, smoothstep(foschia.x, foschia.y, lontano) * 0.75);
  gl_FragColor = vec4(col, pieno);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function creaAcqua(m: Mappa, campo: Campo, tema: Tema): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const g = new THREE.PlaneGeometry(m.larghezza + LARGO, m.altezza + LARGO);
  g.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERTICE,
    fragmentShader: FRAMMENTO,
    transparent: true,
    uniforms: {
      campo: { value: campo.texture }, onde: { value: (onde ??= creaOnde()) }, specchio: { value: null },
      tempo: { value: 0 }, griglia: { value: 1 }, riflessi: { value: 1 },
      dim: { value: new THREE.Vector2(m.larghezza, m.altezza) }, schermo: { value: new THREE.Vector2(1, 1) }, foschia: { value: new THREE.Vector2(30, 60) },
      fondo: { value: new THREE.Color(tema.fondo) }, medio: { value: new THREE.Color(tema.medio) }, basso: { value: new THREE.Color(tema.basso) }, nebbia: { value: new THREE.Color(tema.nebbia) },
    },
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = -2;
  return mesh;
}

const CAPOVOLTO = new THREE.Matrix4().makeScale(1, -1, 1);

/** Ridisegna la scena vista da sotto il pelo dell'acqua: è ciò che il mare specchia. */
export class Specchio {
  readonly bersaglio = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly piano = new THREE.Plane();
  private readonly taglio = new THREE.Vector4();
  private readonly q = new THREE.Vector4();

  constructor() {
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
    this.camera.layers.set(RIFLESSI);
  }

  misura(w: number, h: number): void { this.bersaglio.setSize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); }

  disegna(renderer: THREE.WebGLRenderer, scena: THREE.Scene, vera: THREE.PerspectiveCamera): void {
    const c = this.camera;
    c.matrixWorld.multiplyMatrices(CAPOVOLTO, vera.matrixWorld);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    // Il piano vicino coincide con il mare: ciò che è sommerso non si specchia.
    const p = c.projectionMatrix.copy(vera.projectionMatrix).elements;
    this.piano.setComponents(0, 1, 0, 0).applyMatrix4(c.matrixWorldInverse);
    const { taglio, q } = this;
    taglio.set(this.piano.normal.x, this.piano.normal.y, this.piano.normal.z, this.piano.constant);
    q.set((Math.sign(taglio.x) + p[8]!) / p[0]!, (Math.sign(taglio.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!);
    taglio.multiplyScalar(2 / taglio.dot(q));
    p[2] = taglio.x;
    p[6] = taglio.y;
    p[10] = taglio.z + 1;
    p[14] = taglio.w;
    // Un secondo ribaltamento, orizzontale, rimette le facce nel verso giusto; lo shader lo annulla.
    for (const i of [0, 4, 8, 12]) p[i] = -p[i]!;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const ombre = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.bersaglio);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(scena, c);
    renderer.setRenderTarget(null);
    renderer.setClearAlpha(1);
    renderer.shadowMap.autoUpdate = ombre;
  }
}

/** Cielo chiaro, mare sotto e un sole morbido: dà volume e riflessi a tutti i materiali. */
export function creaCielo(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  const g = new THREE.SphereGeometry(10, 32, 24);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const alto = new THREE.Color('#9fd3f2');
  const orizzonte = new THREE.Color('#f4fbff');
  const mare = new THREE.Color('#2f9fa8');
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 10;
    if (y >= 0) c.copy(orizzonte).lerp(alto, Math.min(1, y * 1.6));
    else c.copy(orizzonte).lerp(mare, Math.min(1, -y * 5)).multiplyScalar(0.75);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const luce = (x: number, y: number, z: number, r: number, forza: number): void => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(forza, forza, forza * 0.94) }));
    d.position.set(x, y, z);
    s.add(d);
  };
  luce(-5, 6.5, 2.5, 1.5, 16);
  luce(5, 5, -4, 2, 3);
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return t;
}
