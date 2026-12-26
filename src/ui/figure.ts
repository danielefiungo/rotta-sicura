/** Illustrazioni SVG originali: guardia costiera e gran pavese. */

export const CAPITANO = `<svg class="ritratto" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="46" fill="#8fd6dc"/><path d="M14 92c2-20 16-27 34-27s32 7 34 27a46 46 0 0 1-68 0z" fill="#f26a1b"/><path d="M34 66l14 14 14-14v-8H34z" fill="#fff"/><path d="M29 38h38v14a19 19 0 0 1-38 0z" fill="#d99a6c"/><path d="M29 50c2 14 10 21 19 21s17-7 19-21c-4 5-8 7-11 6-4-1-12-1-16 0-3 1-7-1-11-6z" fill="#f4f1ea"/><path d="M42 59q6 4 12 0" fill="none" stroke="#a5552b" stroke-width="2.500" stroke-linecap="round"/><circle cx="40" cy="46" r="2.600" fill="#14304a"/><circle cx="56" cy="46" r="2.600" fill="#14304a"/><path d="M23 33c0-13 11-20 25-20s25 7 25 20z" fill="#fff"/><path d="M23 32h50v6H23z" fill="#14304a"/><path d="M30 38h36c-3 5-33 5-36 0z" fill="#0c1f31"/><path d="M48 18v9M44 22h8M43 25c1 3 9 3 10 0" fill="none" stroke="#e3a72c" stroke-width="2.200" stroke-linecap="round"/><path d="M70 74h12v18H70z" fill="#2a3440"/><path d="M73 74v-9" stroke="#2a3440" stroke-width="3"/><path d="M73 79h6M73 83h6" stroke="#8b98a5" stroke-width="1.800"/></svg>`;

/** La «o» di Rotta nell'insegna. */
export const SALVAGENTE = `<svg class="salvagente" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="33" fill="none" stroke="#12324c" stroke-width="34"/><circle cx="50" cy="50" r="33" fill="none" stroke="#fff" stroke-width="22"/><circle cx="50" cy="50" r="33" fill="none" stroke="#ff6a2b" stroke-width="22" stroke-dasharray="25.900 25.900" stroke-dashoffset="12.950"/><path d="M50 13a37 37 0 0 1 32 19" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/></svg>`;

/** Onda sotto l'insegna. */
export const ONDA = `<svg class="onda" viewBox="0 0 304 32" aria-hidden="true"><path d="M8 15q18-13 36 0t36 0 36 0 36 0 36 0 36 0 36 0 36 0" fill="none" stroke="#12324c" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 15q18-13 36 0t36 0 36 0 36 0 36 0 36 0 36 0 36 0" fill="none" stroke="#ffd02e" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const BANDIERE = [
  '<path d="M0 0h26v34H0z" fill="#fff"/><path d="M13 0h13v34H13z" fill="#1f66c7"/>',
  '<path d="M0 0h26v34H0z" fill="#f4b400"/><path d="M0 0h13v17H0zM13 17h13v17H13z" fill="#d5362c"/>',
  '<path d="M0 0h26v34H0z" fill="#1f66c7"/><path d="M7 9h12v16H7z" fill="#fff"/>',
  '<path d="M0 0h26v34H0z" fill="#d5362c"/><path d="M0 17l13-17 13 17-13 17z" fill="#fff"/>',
  '<path d="M0 0h26v34H0z" fill="#fff"/><path d="M10 0h6v34h-6zM0 14h26v6H0z" fill="#d5362c"/>',
  '<path d="M0 0h26v34H0z" fill="#f4b400"/><path d="M13 0h13v34H13z" fill="#1f66c7"/>',
  '<path d="M0 0h26v34H0z" fill="#fff"/><path d="M0 0h9v34H0z" fill="#d5362c"/><path d="M17 0h9v34h-9z" fill="#1f66c7"/>',
  '<path d="M0 0h26v34H0z" fill="#1f66c7"/><path d="M0 11h26v12H0z" fill="#f4b400"/>',
  '<path d="M0 0h26v34H0z" fill="#d5362c"/><path d="M0 0l26 34H0z" fill="#f4b400"/>',
  '<path d="M0 0h26v34H0z" fill="#fff"/><path d="M0 0l26 34M26 0L0 34" stroke="#1f66c7" stroke-width="7"/>',
];

/** Gran pavese: le bandierine del codice dei segnali che le navi alzano nei giorni di festa. */
export function pavese(): string {
  const n = 22;
  const parti: string[] = [];
  let filo = '';
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = 10 + t * 980;
    const y = 8 + Math.sin(t * Math.PI) * 46;
    filo += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    if (i === n) break;
    const pendenza = (Math.atan((Math.cos((t + 0.5 / n) * Math.PI) * Math.PI * 46) / 980) * 180) / Math.PI;
    parti.push(`<g transform="translate(${(x + 9).toFixed(1)} ${(y + 1 + Math.cos(t * Math.PI) * 1.5).toFixed(1)}) rotate(${pendenza.toFixed(1)})"><g class="bandierina" style="animation-delay:${(i * 0.045).toFixed(2)}s">${BANDIERE[(i * 7) % 10]}<path d="M0 0h26v34H0z" fill="none" stroke="#14304a" stroke-opacity=".25"/></g></g>`);
  }
  return `<svg class="pavese" viewBox="0 0 1000 100" preserveAspectRatio="xMidYMin meet" aria-hidden="true"><path d="${filo}" fill="none" stroke="#14304a" stroke-width="2"/>${parti.join('')}</svg>`;
}
