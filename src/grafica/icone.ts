import type { Colore } from '../nucleo/tipi.ts';

/**
 * Icone originali su griglia 24×24, a tratto. Le usano sia l'interfaccia (SVG) sia la scena
 * (Path2D), così lo stesso segno ha la stessa forma ovunque.
 */
export const TRATTI = {
  avanza: ['M12 20V5', 'M6 11l6-6 6 6'],
  sinistra: ['M18 20v-6a5 5 0 0 0-5-5H5', 'M9.5 4.5L5 9l4.5 4.5'],
  destra: ['M6 20v-6a5 5 0 0 1 5-5h8', 'M14.5 4.5L19 9l-4.5 4.5'],
  ripeti: ['M4 12a8 8 0 0 1 13.5-5.8L20 8.5', 'M20 4v4.5h-4.5', 'M20 12a8 8 0 0 1-13.5 5.8L4 15.5', 'M4 20v-4.5h4.5'],
  cerca: ['M12 21v-4', 'M12 14v-2', 'M7.5 8.500a4.500 4.500 0 1 0 9 0a4.500 4.500 0 1 0-9 0', 'M12 8.500v.01'],
  se: ['M12 21v-6', 'M12 15L5 8V4', 'M12 15l7-7V4', 'M2.500 6.500L5 4l2.500 2.500', 'M16.500 6.500L19 4l2.500 2.500'],
  finoAlPorto: ['M12 21a8 8 0 1 1 7.500-10.700', 'M20.500 5.500l-.9 5-5-.9', 'M10 16V8l5 2.200-5 2.300'],
  lucchetto: ['M6 11h12v9H6z', 'M8.500 11V8a3.500 3.500 0 0 1 7 0v3', 'M12 15v2'],
  spunta: ['M5 12.500l4.500 4.500L19 7.500'],
  croce: ['M6 6l12 12', 'M18 6L6 18'],
  chiave: ['M4.500 15.500a3.500 3.500 0 1 0 7 0a3.500 3.500 0 1 0-7 0', 'M10.500 13L19 4.500', 'M15.500 8l3 3'],
  scudo: ['M12 3.500l7 2.500v5.500c0 4.500-3 7.500-7 9-4-1.500-7-4.500-7-9V6z'],
  sirena: ['M7 17v-4a5 5 0 0 1 10 0v4', 'M5 20h14', 'M5 17h14', 'M12 5V3', 'M5.500 7.500L4 6', 'M18.500 7.500L20 6'],
  inversione: ['M8 20V5', 'M4.500 8.500L8 5l3.500 3.500', 'M16 4v15', 'M12.500 15.500L16 19l3.500-3.500'],
  sonar: ['M12 18v.01', 'M8.500 14.500a5 5 0 0 1 7 0', 'M5.500 11.500a9.200 9.200 0 0 1 13 0', 'M2.800 8.500a13 13 0 0 1 18.400 0'],
  sonarSpento: ['M12 18v.01', 'M8.500 14.500a5 5 0 0 1 7 0', 'M5.500 11.500a9.200 9.200 0 0 1 13 0', 'M4 4l16 16'],
  ancora: ['M12 8v13', 'M9.500 5.500a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0', 'M8 11h8', 'M4 14c.5 4.500 4 7 8 7s7.500-2.500 8-7', 'M2.500 16L4 14l2 1.500', 'M21.500 16L20 14l-2 1.500'],
  stella: ['M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z'],
  trofeo: ['M7 4h10v5a5 5 0 0 1-10 0z', 'M7 6H4c0 3 1 4.500 3.500 5', 'M17 6h3c0 3-1 4.500-3.500 5', 'M12 14v4', 'M8 20.500h8', 'M9.500 20.500l.5-2.500h4l.5 2.500'],
  parti: ['M7 4.500l12 7.500-12 7.500z'],
  pausa: ['M8 5v14', 'M16 5v14'],
  passo: ['M5 5l9 7-9 7z', 'M19 5v14'],
  indietro: ['M19 5l-9 7 9 7z', 'M5 5v14'],
  inizio: ['M20 5l-7 7 7 7', 'M12 5l-7 7 7 7', 'M3.500 5v14'],
  ferma: ['M6 6h12v12H6z'],
  annulla: ['M4 9h10a5.500 5.500 0 0 1 0 11H9', 'M8 5L4 9l4 4'],
  ripristina: ['M20 9H10a5.500 5.500 0 0 0 0 11h5', 'M16 5l4 4-4 4'],
  cestino: ['M4 7h16', 'M9 7V4h6v3', 'M6.500 7l1 13h9l1-13', 'M10 11v5', 'M14 11v5'],
  su: ['M6 14.500l6-6 6 6'],
  giu: ['M6 9.500l6 6 6-6'],
  prima: ['M14.500 6l-6 6 6 6'],
  dopo: ['M9.500 6l6 6-6 6'],
  piu: ['M12 5v14', 'M5 12h14'],
  meno: ['M5 12h14'],
  volume: ['M4 9.500v5h4l5 4.500V5L8 9.500z', 'M16.500 9a4.500 4.500 0 0 1 0 6', 'M19 6.500a8 8 0 0 1 0 11'],
  muto: ['M4 9.500v5h4l5 4.500V5L8 9.500z', 'M16.500 9.500l5 5', 'M21.500 9.500l-5 5'],
  radio: ['M7 9h10v12H7z', 'M9.500 9V3', 'M10 13h4', 'M10 17v.01', 'M14 17v.01'],
  salvagente: ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z', 'M5.600 5.600l3.500 3.500', 'M18.400 5.600l-3.500 3.500', 'M5.600 18.400l3.500-3.500', 'M18.400 18.400l-3.500-3.500'],
  libro: ['M12 6.500C10 5 7 4.500 4 4.500v14c3 0 6 .5 8 2 2-1.500 5-2 8-2v-14c-3 0-6 .5-8 2z', 'M12 6.500v14'],
  carta: ['M4 6l5.500-2 5 2L20 4v14l-5.500 2-5-2L4 20z', 'M9.500 4v14', 'M14.500 6v14'],
  opzioni: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 'M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
  griglia: ['M4 4h16v16H4z', 'M4 9.300h16', 'M4 14.700h16', 'M9.300 4v16', 'M14.700 4v16'],
  domanda: ['M8.500 9a3.500 3.500 0 1 1 5.200 3c-1.200.7-1.700 1.300-1.700 2.500', 'M12 18.500v.01'],
  casa: ['M4 11.500L12 4l8 7.500', 'M6.500 10v10h11V10'],
  intero: ['M9 4H4v5', 'M15 4h5v5', 'M9 20H4v-5', 'M15 20h5v-5'],
  occhio: ['M2.500 12C5 7.500 8.500 5.500 12 5.500s7 2 9.500 6.500c-2.500 4.500-6 6.500-9.500 6.500S5 16.500 2.500 12z', 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0'],
  scarica: ['M12 4v11', 'M7 10.500l5 5 5-5', 'M4 20h16'],
  carica: ['M12 16V5', 'M7 9.500l5-5 5 5', 'M4 20h16'],
  bandiera: ['M6 21V4', 'M6 5c4-2 7 2 12 0v8c-5 2-8-2-12 0'],
} as const satisfies Record<string, readonly string[]>;

export type NomeIcona = keyof typeof TRATTI;

export const TINTE: Readonly<Record<Colore, string>> = {
  blu: '#1b74e4', gialla: '#ffc107', verde: '#35a83c', rossa: '#dc3a2f', viola: '#7d3fcb',
};
/** Bordo scuro della stessa tinta: tiene leggibile la forma anche su sfondi simili. */
export const TINTE_SCURE: Readonly<Record<Colore, string>> = {
  blu: '#0f3a7a', gialla: '#8a5f00', verde: '#14592a', rossa: '#7d1710', viola: '#432072',
};
export const NOME_FORMA: Readonly<Record<Colore, string>> = {
  blu: 'cilindro blu', gialla: 'cono giallo', verde: 'sfera verde', rossa: 'cubo rosso', viola: 'rombo viola',
};

/** Sagoma piana della boa, su griglia 24×24: la stessa coppia colore/forma di mappa, blocchi e obiettivi. */
export const SAGOME: Readonly<Record<Colore, string>> = {
  blu: 'M10.300 10V3.800c0-.9.700-1.300 1.700-1.300s1.700.4 1.700 1.300V10h4.800c1.300 0 2 .8 2 2v6.500c0 1.500-3.700 2.700-8.500 2.700s-8.500-1.200-8.500-2.700V12c0-1.200.7-2 2-2z',
  gialla: 'M12 2.800L20.500 19c.3.900-.2 1.700-1.200 1.700H4.700c-1 0-1.500-.8-1.200-1.700z',
  verde: 'M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18z',
  rossa: 'M5.500 4h13A1.500 1.500 0 0 1 20 5.500v13a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 18.500v-13A1.500 1.500 0 0 1 5.500 4z',
  viola: 'M12 2L21.500 12 12 22 2.500 12z',
};

export function iconaSvg(nome: NomeIcona, classe = ''): string {
  return `<svg class="icona ${classe}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${TRATTI[nome].map((d) => `<path d="${d}"/>`).join('')}</svg>`;
}

export function boaSvg(c: Colore, classe = ''): string {
  return `<svg class="boa-icona ${classe}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${SAGOME[c]}" fill="${TINTE[c]}" stroke="${TINTE_SCURE[c]}" stroke-width="1.500" stroke-linejoin="round"/></svg>`;
}
