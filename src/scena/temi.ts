import type { IdArcipelago } from '../campagna/catalogo.ts';

export type Pianta =
  | 'palma' | 'palme' | 'pino' | 'pini' | 'cespuglio' | 'fiori' | 'masso'
  | 'ombrellone' | 'gozzo' | 'conchiglie' | 'casa' | 'faro' | 'vulcano' | 'antenna' | 'cupola';

/** Il paesaggio cambia, i simboli di gioco no. */
export interface Tema {
  readonly fondo: string;
  readonly medio: string;
  readonly basso: string;
  /** Colore dell'aria in lontananza. */
  readonly nebbia: string;
  readonly prato: string;
  readonly orlo: string;
  readonly sabbia: string;
  readonly roccia: string;
  readonly pino: string;
  readonly palma: string;
  readonly cespuglio: string;
  readonly altezza: number;
  /** Quanta costa è spiaggia, da 0 a 1. Il resto è scogliera. */
  readonly spiaggia: number;
  /** Decorazioni comuni e una sola speciale per mappa. */
  readonly piante: readonly Pianta[];
  readonly speciale: Pianta;
  /** Ciò che si trova sulla sabbia. */
  readonly arenile: readonly Pianta[];
}

const baia: Tema = {
  fondo: '#0785b4', medio: '#0fabc9', basso: '#66ecd9', nebbia: '#9adcea', prato: '#86c332', orlo: '#5fa024', sabbia: '#f6dfa4', roccia: '#a79d92',
  pino: '#4c9a3a', palma: '#4fae35', cespuglio: '#74b52e', altezza: 0.22, spiaggia: 0.66,
  piante: ['palme', 'palma', 'cespuglio', 'palma', 'pino', 'fiori'], speciale: 'palme', arenile: ['ombrellone', 'conchiglie', 'gozzo', 'ombrellone', 'conchiglie'],
};

export const TEMI: Readonly<Record<IdArcipelago, Tema>> = {
  scuola: baia,
  baia,
  chiuse: {
    fondo: '#0779ad', medio: '#0f9cc2', basso: '#5be0dc', nebbia: '#97cfe8', prato: '#80b23c', orlo: '#558a2a', sabbia: '#eedcb0', roccia: '#a3a19e',
    pino: '#3b8a45', palma: '#4a9f3c', cespuglio: '#66a33a', altezza: 0.26, spiaggia: 0.4,
    piante: ['pini', 'casa', 'pino', 'cespuglio', 'casa', 'fiori'], speciale: 'faro', arenile: ['gozzo', 'conchiglie', 'gozzo'],
  },
  segnali: {
    fondo: '#07789f', medio: '#10a0b4', basso: '#5ce3cb', nebbia: '#96d2d8', prato: '#97ba3a', orlo: '#6b8a24', sabbia: '#e6c88f', roccia: '#7d6c62',
    pino: '#558f36', palma: '#5cab37', cespuglio: '#87a833', altezza: 0.26, spiaggia: 0.55,
    piante: ['palma', 'cespuglio', 'antenna', 'palme', 'masso', 'fiori'], speciale: 'vulcano', arenile: ['conchiglie', 'gozzo', 'ombrellone'],
  },
  aperto: {
    fondo: '#0870b2', medio: '#0f94cc', basso: '#58d3ea', nebbia: '#98c9ee', prato: '#84bb49', orlo: '#578f30', sabbia: '#f3e4bd', roccia: '#aeaca8',
    pino: '#3f9150', palma: '#4aa648', cespuglio: '#6bae48', altezza: 0.25, spiaggia: 0.5,
    piante: ['pino', 'masso', 'cespuglio', 'pini', 'antenna', 'fiori'], speciale: 'cupola', arenile: ['conchiglie', 'gozzo'],
  },
};
