/** Vocabolario del mondo di gioco. Nessuna dipendenza da DOM, rendering o tempo reale. */

/** 0 nord, 1 est, 2 sud, 3 ovest. Destra = +1, sinistra = −1. */
export type Direzione = 0 | 1 | 2 | 3;

export interface Cella {
  readonly x: number;
  readonly y: number;
}

export const VETTORI: readonly Cella[] = [
  { x: 0, y: 1 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: -1, y: 0 },
];

export const NOMI_DIREZIONE = ['nord', 'est', 'sud', 'ovest'] as const;

export const ruota = (d: Direzione, quarti: number): Direzione => (((d + quarti) % 4) + 4) % 4 as Direzione;
export const stessaCella = (a: Cella, b: Cella): boolean => a.x === b.x && a.y === b.y;
export const chiave = (c: Cella): string => `${c.x},${c.y}`;

export type Colore = 'blu' | 'gialla' | 'verde' | 'rossa' | 'viola';
export const COLORI: readonly Colore[] = ['blu', 'gialla', 'verde', 'rossa', 'viola'];

/** L'effetto è scritto sulla boa, con bersaglio esplicito. Il colore non assegna alcun potere. */
export type EffettoBoa =
  | { readonly tipo: 'chiave'; readonly barriera: string }
  | { readonly tipo: 'scudo'; readonly sommergibile: string }
  | { readonly tipo: 'allarme'; readonly sommergibile: string }
  | { readonly tipo: 'inversione'; readonly correnti: readonly string[] };

export interface Boa extends Cella {
  readonly id: string;
  readonly colore: Colore;
  /** Vero se la boa fa parte dell'obiettivo. */
  readonly tappa: boolean;
  readonly effetto?: EffettoBoa;
}

export interface Barriera extends Cella {
  readonly id: string;
}

export interface Sommergibile extends Cella {
  readonly id: string;
  /** Celle letali quando il sonar è attivo. */
  readonly zona: readonly Cella[];
}

export interface Corrente extends Cella {
  readonly id: string;
  readonly verso: Direzione;
}

export type Obiettivo =
  | { readonly tipo: 'libero' }
  | { readonly tipo: 'sequenza'; readonly colori: readonly Colore[] };

export interface Mappa {
  readonly id: string;
  readonly nome: string;
  readonly larghezza: number;
  readonly altezza: number;
  readonly partenza: Cella & { readonly prua: Direzione };
  readonly molo: Cella;
  readonly isole: readonly Cella[];
  readonly boe: readonly Boa[];
  readonly barriere: readonly Barriera[];
  readonly sommergibili: readonly Sommergibile[];
  readonly correnti: readonly Corrente[];
  readonly obiettivo: Obiettivo;
}

export const DURATA_SCUDO = 3;

/**
 * Soglia tecnica contro i programmi infiniti: quattro operazioni per cella, mai meno di 200.
 * Dipende solo dalla mappa. Il collaudo verifica che ogni soluzione resti sotto metà soglia.
 */
export const limiteOperazioni = (m: Mappa): number => Math.max(200, m.larghezza * m.altezza * 4);
