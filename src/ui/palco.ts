import type { IdArcipelago } from '../campagna/catalogo.ts';
import type { Evento, Stato } from '../nucleo/interprete.ts';
import { statoIniziale } from '../nucleo/interprete.ts';
import type { Cella, Mappa } from '../nucleo/tipi.ts';
import { PORTO, TEMA_PORTO } from '../scena/cartolina.ts';
import { TEMI } from '../scena/temi.ts';
import type { Quadro } from '../scena/vista.ts';
import { Vista } from '../scena/vista.ts';
import { h } from './dom.ts';
import { descriviMappa, miniatura } from './miniatura.ts';

/**
 * Contenitore della scena. L'elemento occupa lo spazio libero dai pannelli e lì sta la mappa; il canvas
 * si allarga fino all'antenato con `data-mare`, così il mare fa da sfondo a tutta la schermata.
 * Se WebGL non è disponibile mostra la stessa traccia in pianta.
 */
export class Palco {
  readonly elemento = h('div.palco');
  private readonly tela = document.createElement('canvas');
  private vista: Vista | null = null;
  private piatta: HTMLElement | null = null;
  private mappa: Mappa | null = null;
  private caricata = '';

  constructor() {
    this.tela.setAttribute('role', 'img');
    this.tela.tabIndex = -1;
    try {
      this.vista = new Vista(this.tela);
      this.elemento.append(this.tela);
    } catch {
      this.piatta = h('div.piatta');
      this.elemento.append(this.piatta);
    }
    new ResizeObserver(() => this.adatta()).observe(this.elemento);
    addEventListener('resize', () => this.adatta());
  }

  /** Da richiamare quando i pannelli attorno cambiano posto. */
  adatta(): void {
    if (!this.vista || !this.elemento.isConnected) return;
    const qui = this.elemento.getBoundingClientRect();
    const mare = (this.elemento.closest('[data-mare]') ?? this.elemento).getBoundingClientRect();
    if (!qui.width || !qui.height) return;
    Object.assign(this.tela.style, { left: `${mare.left - qui.left}px`, top: `${mare.top - qui.top}px`, width: `${mare.width}px`, height: `${mare.height}px` });
    this.vista.inquadra(mare.width, mare.height, { x: qui.left - mare.left, y: qui.top - mare.top, w: qui.width, h: qui.height });
  }

  get in3D(): boolean { return this.vista !== null; }

  carica(m: Mappa, arcipelago: IdArcipelago): void {
    this.mappa = m;
    if (this.caricata === m.id) {
      this.vista?.senzaTransizioni();
      return;
    }
    this.caricata = m.id;
    this.vista?.carica(m, TEMI[arcipelago]);
  }

  /** Il porto della schermata iniziale, con il molo già aperto e la barca in rada. */
  cartolina(): void {
    if (this.caricata !== PORTO.id) this.vista?.carica(PORTO, TEMA_PORTO, true);
    this.caricata = PORTO.id;
    this.mappa = PORTO;
    this.mostra({ stato: { ...statoIniziale(PORTO), portoAperto: true }, scia: [PORTO.partenza], evento: null, inPartenza: false }, true);
    this.tela.setAttribute('aria-label', 'Un porticciolo con il faro, la spiaggia e la barca in rada.');
  }

  griglia(si: boolean): void { this.vista?.griglia(si); }

  mostra(q: Quadro, brusco = false): void {
    if (brusco) this.vista?.senzaTransizioni();
    this.vista?.mostra(q);
    this.disegnaPiatta(q.stato, q.scia);
    this.tela.setAttribute('aria-label', descriviMappa(this.mappa!, q.stato));
  }

  anima(e: Evento, prima: Stato, t: number, scia: readonly Cella[]): void {
    this.vista?.anima(e, prima, t);
    if (this.piatta && t > 0.5) this.disegnaPiatta(e.stato, scia);
  }

  private disegnaPiatta(s: Stato, scia: readonly Cella[]): void {
    if (this.piatta) this.piatta.innerHTML = miniatura(this.mappa!, { stato: s, scia });
  }

  disegna(ms: number): void { this.vista?.disegna(ms); }
}
