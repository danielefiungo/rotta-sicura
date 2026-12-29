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
  /** Il numero del blocco in corso, sopra la barca. */
  private readonly fumetto = h('span.fumetto', { 'aria-hidden': 'true', hidden: true });
  private scarto = { x: 0, y: 0 };
  private vista: Vista | null = null;
  private piatta: HTMLElement | null = null;
  private mappa: Mappa | null = null;
  private caricata = '';

  constructor() {
    this.tela.setAttribute('role', 'img');
    this.tela.tabIndex = -1;
    try {
      this.vista = new Vista(this.tela);
      this.elemento.append(this.tela, this.fumetto);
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
    this.scarto = { x: mare.left - qui.left, y: mare.top - qui.top };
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
    this.segna(null);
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

  /** Scrive sopra la barca il numero del blocco che sta eseguendo, lo stesso che si legge sul programma. */
  segna(numero: number | null, errore = false): void {
    this.fumetto.hidden = numero === null;
    this.fumetto.classList.toggle('errore', errore);
    if (numero !== null) this.fumetto.textContent = String(numero);
    this.appoggia();
  }

  private appoggia(): void {
    if (this.fumetto.hidden || !this.vista) return;
    const { x, y } = this.vista.sopraBarca();
    this.fumetto.style.transform = `translate(${x + this.scarto.x}px, ${y + this.scarto.y}px) translate(-50%, -100%)`;
  }

  disegna(ms: number, intervallo: number): void {
    this.vista?.disegna(ms, intervallo);
    this.appoggia();
  }
}
