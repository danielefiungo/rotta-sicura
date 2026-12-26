import { SAGOME, TINTE, TINTE_SCURE, TRATTI } from '../grafica/icone.ts';
import type { NomeIcona } from '../grafica/icone.ts';
import type { Stato } from '../nucleo/interprete.ts';
import { statoIniziale, versoCorrente } from '../nucleo/interprete.ts';
import type { Cella, Mappa } from '../nucleo/tipi.ts';
import { VETTORI, chiave } from '../nucleo/tipi.ts';

const L = 24;

export interface OpzioniMiniatura {
  readonly stato?: Stato;
  readonly scia?: readonly Cella[];
  readonly titolo?: string;
  /** Angolo cumulato della barca in quarti di giro, per ruotare sempre dalla parte giusta. */
  readonly quarti?: number;
}

/** Mappa in pianta, in SVG: miniature, esempi e riserva quando il 3D non è disponibile. */
export function miniatura(m: Mappa, o: OpzioniMiniatura = {}): string {
  const s = o.stato ?? statoIniziale(m);
  const w = m.larghezza * L;
  const h = m.altezza * L;
  const X = (x: number): number => x * L + L / 2;
  const Y = (y: number): number => h - y * L - L / 2;
  const segno = (n: NomeIcona, x: number, y: number, lato: number, colore: string): string =>
    `<g transform="translate(${x - lato / 2} ${y - lato / 2}) scale(${lato / 24})" fill="none" stroke="${colore}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">${TRATTI[n].map((d) => `<path d="${d}"/>`).join('')}</g>`;
  const isole = new Set(m.isole.map(chiave));
  const parti: string[] = [`<rect width="${w}" height="${h}" fill="#1398b8"/>`];

  // Isole vicine si fondono in un'unica sagoma.
  const terra = (colore: string, r: number): string => m.isole.map(({ x, y }) => {
    const est = isole.has(`${x + 1},${y}`) ? `<rect x="${X(x)}" y="${Y(y) - r}" width="${L}" height="${2 * r}" fill="${colore}"/>` : '';
    const nord = isole.has(`${x},${y + 1}`) ? `<rect x="${X(x) - r}" y="${Y(y) - L}" width="${2 * r}" height="${L}" fill="${colore}"/>` : '';
    const pieno = est && nord && isole.has(`${x + 1},${y + 1}`) ? `<rect x="${X(x)}" y="${Y(y) - L}" width="${L}" height="${L}" fill="${colore}"/>` : '';
    return `<rect x="${X(x) - r}" y="${Y(y) - r}" width="${2 * r}" height="${2 * r}" rx="6" fill="${colore}"/>${est}${nord}${pieno}`;
  }).join('');
  parti.push(terra('#dff7f3', 12), terra('#efd69a', 11), terra('#86c332', 7.5));
  let griglia = '';
  for (let x = 1; x < m.larghezza; x++) griglia += `M${x * L} 0V${h}`;
  for (let y = 1; y < m.altezza; y++) griglia += `M0 ${y * L}H${w}`;
  parti.push(`<path d="${griglia}" stroke="#fff" stroke-opacity=".28" stroke-width="1"/>`);

  for (const sub of m.sommergibili) {
    const attivo = (s.scudi[sub.id] ?? 0) === 0;
    const colore = attivo ? '#c2257a' : '#4f7f86';
    const zona = new Set(sub.zona.map(chiave));
    for (const z of sub.zona) {
      parti.push(`<rect x="${z.x * L}" y="${h - (z.y + 1) * L}" width="${L}" height="${L}" fill="${colore}" fill-opacity="${attivo ? 0.72 : 0.25}"/>`);
      VETTORI.forEach((v, d) => {
        if (zona.has(`${z.x + v.x},${z.y + v.y}`)) return;
        const x = z.x * L;
        const y = h - (z.y + 1) * L;
        const p = [`M${x} ${y}h${L}`, `M${x + L} ${y}v${L}`, `M${x} ${y + L}h${L}`, `M${x} ${y}v${L}`][d];
        parti.push(`<path d="${p}" stroke="${attivo ? '#fff' : '#d3efee'}" stroke-width="2" stroke-dasharray="${attivo ? '4 3' : '1.500 4'}"/>`);
      });
    }
    parti.push(`<g transform="translate(${X(sub.x)} ${Y(sub.y)})"><rect x="-8" y="-3.500" width="16" height="7" rx="3.500" fill="#2a3440"/><rect x="-3" y="-7" width="6" height="5" rx="2" fill="#2a3440"/><path d="M2-6v-4h3" fill="none" stroke="#2a3440" stroke-width="1.500"/></g>`);
  }
  for (const c of m.correnti) {
    parti.push(`<g transform="translate(${X(c.x)} ${Y(c.y)}) rotate(${versoCorrente(c, s) * 90})"><path d="M-7 1l7-6 7 6M-7 8l7-6 7 6" fill="none" stroke="#0d4a6b" stroke-width="5"/><path d="M-7 1l7-6 7 6M-7 8l7-6 7 6" fill="none" stroke="#fff" stroke-width="2.500"/></g>`);
  }
  for (const b of m.barriere) {
    const aperta = s.barriereAperte.includes(b.id);
    parti.push(aperta
      ? `<rect x="${X(b.x) - 11}" y="${Y(b.y) - 11}" width="22" height="22" rx="3" fill="none" stroke="#1f9a5b" stroke-width="2" stroke-dasharray="3 3"/>`
      : `<rect x="${X(b.x) - 10}" y="${Y(b.y) - 10}" width="20" height="20" rx="3" fill="#7d5330"/>${segno('chiave', X(b.x), Y(b.y), 16, '#fff')}`);
  }
  if (o.scia && o.scia.length > 1) {
    parti.push(`<polyline points="${o.scia.map((c) => `${X(c.x)},${Y(c.y)}`).join(' ')}" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 4" stroke-linejoin="round"/>`);
  }
  // Molo
  const mx = X(m.molo.x);
  const my = Y(m.molo.y);
  parti.push(`<rect x="${mx - 10}" y="${my - 10}" width="20" height="20" rx="3" fill="${s.portoAperto ? '#1f9a5b' : '#9c6a3c'}"/>${segno(s.portoAperto ? 'spunta' : 'lucchetto', mx, my, 16, '#fff')}`);
  for (const b of m.boe) {
    const x = X(b.x);
    const y = Y(b.y);
    const fatta = s.tappe.includes(b.id);
    if (b.tappa) parti.push(`<circle cx="${x}" cy="${y}" r="9.500" fill="#fff" stroke="${fatta ? '#1f9a5b' : '#f26a1b'}" stroke-width="2.500"/>`);
    parti.push(`<g transform="translate(${x - 6.5} ${y - 6.5}) scale(.54)"><path d="${SAGOME[b.colore]}" fill="${TINTE[b.colore]}" stroke="${TINTE_SCURE[b.colore]}" stroke-width="1.500"/></g>`);
    if (fatta) parti.push(segno('spunta', x + 6, y - 6, 11, '#0f6b3c'));
    else if (b.effetto) parti.push(segno(({ chiave: 'chiave', scudo: 'scudo', allarme: 'sirena', inversione: 'inversione' } as const)[b.effetto.tipo], x, y - 0.5, 9, '#fff'));
  }
  const giro = (o.quarti ?? s.prua) * 90;
  parti.push(`<g class="mini-barca" style="transform:translate(${X(s.x)}px,${Y(s.y)}px) rotate(${giro}deg)"><path d="M0-11C5-5 5.500 2 4.500 9h-9C-5.500 2-5-5 0-11z" fill="#fff" stroke="#e8640f" stroke-width="1.800"/><path d="M0-8C2-5 3-3 3-1h-6C-3-3-2-5 0-8z" fill="#d8b483"/><rect x="-2.900" y="0" width="5.800" height="5.500" rx="1.200" fill="#2b7cc0"/><rect x="-1.800" y="9" width="3.600" height="2.500" rx=".8" fill="#4a545c"/></g>`);
  return `<svg class="miniatura" viewBox="0 0 ${w} ${h}" role="img" aria-label="${o.titolo ?? descriviMappa(m)}">${parti.join('')}</svg>`;
}

const conta = (n: number, uno: string, molti: string): string => `${n} ${n === 1 ? uno : molti}`;

/** Descrizione testuale della mappa, per i lettori di schermo. Colonne da ovest, righe da sud, contate da 1. */
export function descriviMappa(m: Mappa, s: Stato = statoIniziale(m)): string {
  const dove = (c: Cella): string => `colonna ${c.x + 1}, riga ${c.y + 1}`;
  const prua = ['nord', 'est', 'sud', 'ovest'][s.prua];
  const pezzi = [
    `Mappa di ${conta(m.larghezza, 'colonna', 'colonne')} e ${conta(m.altezza, 'riga', 'righe')}.`,
    `Barca in ${dove(s)}, prua a ${prua}.`,
    `Molo ${s.portoAperto ? 'aperto' : 'chiuso'} in ${dove(m.molo)}.`,
    ...m.boe.map((b) => `Boa ${b.colore}${b.effetto ? ` con ${({ chiave: 'chiave', scudo: 'scudo', allarme: 'sirena', inversione: 'inversione delle correnti' })[b.effetto.tipo]}` : ''} in ${dove(b)}.`),
    ...m.barriere.map((b) => `Chiusa in ${dove(b)}.`),
    ...m.sommergibili.map((x) => `Zona sorvegliata: ${x.zona.map(dove).join('; ')}.`),
    ...m.correnti.map((c) => `Corrente verso ${['nord', 'est', 'sud', 'ovest'][versoCorrente(c, s)]} in ${dove(c)}.`),
    m.isole.length ? `Isole: ${m.isole.length > 20 ? 'terra ovunque fuori dal canale' : m.isole.map(dove).join('; ')}.` : '',
  ];
  return pezzi.filter(Boolean).join(' ');
}
