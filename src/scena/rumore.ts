/** Rumore stabile: la stessa mappa ha sempre lo stesso aspetto. */
export const caso = (x: number, y: number, k = 0): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

export const liscio = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function rumore(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = liscio(0, 1, x - i);
  const v = liscio(0, 1, y - j);
  const a = caso(i, j) * (1 - u) + caso(i + 1, j) * u;
  const b = caso(i, j + 1) * (1 - u) + caso(i + 1, j + 1) * u;
  return a * (1 - v) + b * v;
}
