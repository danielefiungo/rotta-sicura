import * as THREE from 'three';
import { boa, disegna } from '../campagna/costruttore.ts';
import type { Mappa } from '../nucleo/tipi.ts';
import { Fusione } from './modelli.ts';
import { caso } from './rumore.ts';
import type { Tema } from './temi.ts';
import { TEMI } from './temi.ts';

/** Il porto della schermata iniziale. Non è una missione: serve solo a guardarlo. */
export const PORTO: Mappa = disegna({
  id: 'porto',
  righe: [
    '# # . . . # #',
    '. . . . P # #',
    '. > . . . . #',
    '. . . B . . .',
  ],
  voci: { B: boa('blu-1', 'blu') },
});

export const TEMA_PORTO: Tema = {
  ...TEMI.baia, speciale: 'faro', piante: ['palme', 'casa', 'palma', 'casa', 'cespuglio', 'palma'],
};

/** Nuvole a batuffoli, basse sull'orizzonte. */
export function creaNuvole(): THREE.Group {
  const gruppo = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#dff1fb', emissiveIntensity: 0.42, fog: false });
  for (const [n, x, y, z, s] of [[0, -34, 6.2, -78, 5.2], [1, -11, 9.6, -84, 4], [2, 12, 5.6, -80, 5.8], [3, 33, 9.8, -82, 4.6], [4, 52, 5.8, -78, 5.4], [5, -58, 8.8, -80, 5]] as const) {
    const f = new Fusione();
    for (let i = 0; i < 11; i++) {
      const q = (i / 10 - 0.5) * 2;
      const r = (0.3 + caso(i, n, 31) * 0.24) * (1 - 0.5 * q * q) + 0.12;
      f.metti(new THREE.IcosahedronGeometry(r, 3).scale(1.15, 0.86, 0.9), '#ffffff', q * 1.15, r * 0.55 + (i % 3 === 1 ? 0.24 * (1 - q * q) : 0), (caso(i, n, 32) - 0.5) * 0.5, [0, 0, 0], 1, (_, py) => 0.9 + 0.12 * (py / r));
    }
    const m = new THREE.Mesh(f.geometria(), mat);
    m.position.set(x, y, z);
    m.scale.set(s * 1.25, s, s);
    gruppo.add(m);
  }
  return gruppo;
}

/** Volta del cielo: azzurro in alto, chiaro verso il mare, un alone attorno al sole. */
export function creaVolta(tema: Tema): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { nebbia: { value: new THREE.Color(tema.nebbia) }, alto: { value: new THREE.Color('#3aa7e6') } },
    vertexShader: 'varying vec3 v; void main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
varying vec3 v; uniform vec3 nebbia; uniform vec3 alto;
void main() {
  vec3 d = normalize(v);
  vec3 col = mix(nebbia, alto, smoothstep(0.0, 0.42, d.y));
  float sole = max(0.0, dot(d, normalize(vec3(-0.55, 0.30, -0.78))));
  col += vec3(1.0, 0.93, 0.72) * (0.30 * pow(sole, 9.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 20), mat);
  m.renderOrder = -10;
  return m;
}
