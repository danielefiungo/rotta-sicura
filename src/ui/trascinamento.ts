import type { Punto } from '../editor/modello.ts';
import type { NomeRamo, TipoBlocco } from '../nucleo/programma.ts';
import { h } from './dom.ts';

/** Ciò che si sta spostando: un comando nuovo, un blocco oppure una pila intera. */
export type Carico = { readonly tipo: 'nuovo'; readonly blocco: TipoBlocco } | { readonly tipo: 'esistenti'; readonly ids: readonly string[] };

export interface Ospite {
  readonly foglio: HTMLElement;
  /** La figura che segue il puntatore. */
  figura(c: Carico): HTMLElement;
  /** Apre un contenitore chiuso su cui ci si è fermati, lasciando il resto del foglio com'è. */
  apri(id: string): void;
  posa(c: Carico, punto: Punto): void;
}

interface Presa {
  readonly carico: Carico;
  readonly puntatore: number;
  readonly da: { readonly x: number; readonly y: number };
  readonly origine: HTMLElement;
  readonly tocca: (() => void) | undefined;
  ora: { x: number; y: number };
  mosso: boolean;
  attesa: number;
  fantasma: HTMLElement | null;
  meta: Punto | null;
  sopra: string | null;
  molla: number;
}

const SOGLIA = 7;
/** Con il dito si tiene premuto: fino ad allora il foglio scorre come sempre. */
const TENUTA = 280;
const APERTURA = 550;

const fuori = (v: number, da: number, a: number): number => (v < da ? da - v : v > a ? v - a : 0);
const puntoDi = (e: HTMLElement, indice: string): Punto => {
  const { genitore, ramo } = e.closest<HTMLElement>('.lista')!.dataset;
  return { genitore: genitore || null, ramo: (ramo || null) as NomeRamo | null, indice: Number(indice) };
};

/** Prende un blocco, mostra dove andrebbe a finire e lo posa. */
export class Trascinamento {
  /** Vero subito dopo un rilascio: il clic che lo segue non deve anche aggiungere o selezionare. */
  appena = false;
  private readonly ospite: Ospite;
  private presa: Presa | null = null;
  private scorrimento = 0;
  private readonly segnaposto = h('div.segnaposto', { 'aria-hidden': 'true' });

  constructor(ospite: Ospite) {
    this.ospite = ospite;
    addEventListener('pointermove', (e) => this.muove(e), { passive: false });
    addEventListener('pointerup', (e) => this.lascia(e));
    addEventListener('pointercancel', (e) => { if (e.pointerId === this.presa?.puntatore) this.annulla(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') this.annulla(); });
    // Con un blocco in mano il dito non deve far scorrere il foglio.
    ospite.foglio.addEventListener('touchmove', (e) => { if (this.presa?.fantasma) e.preventDefault(); }, { passive: false });
    ospite.foglio.addEventListener('contextmenu', (e) => { if (this.presa) e.preventDefault(); });
  }

  /** `tocca` è ciò che fa un tocco semplice: vale anche se si è tenuto premuto senza spostare niente. */
  prende(e: PointerEvent, carico: Carico, origine: HTMLElement, tocca?: () => void): void {
    if (e.button !== 0 || this.presa) return;
    const qui = { x: e.clientX, y: e.clientY };
    const t: Presa = { carico, puntatore: e.pointerId, da: qui, ora: qui, origine, tocca, mosso: false, attesa: 0, fantasma: null, meta: null, sopra: null, molla: 0 };
    this.presa = t;
    if (e.pointerType === 'touch' && carico.tipo === 'esistenti') {
      t.attesa = window.setTimeout(() => {
        t.attesa = 0;
        this.avvia(t);
        navigator.vibrate?.(12);
      }, TENUTA);
    }
  }

  private muove(e: PointerEvent): void {
    const t = this.presa;
    if (!t || e.pointerId !== t.puntatore) return;
    t.ora = { x: e.clientX, y: e.clientY };
    if (Math.hypot(e.clientX - t.da.x, e.clientY - t.da.y) >= SOGLIA) t.mosso = true;
    if (!t.fantasma) {
      if (!t.mosso) return;
      if (t.attesa) {
        this.annulla();
        return;
      }
      this.avvia(t);
    }
    e.preventDefault();
    this.segue(t);
    if (t.mosso) this.punta(t);
  }

  private segue(t: Presa): void {
    t.fantasma!.style.transform = `translate(${t.ora.x + 10}px, ${t.ora.y - 34}px)`;
  }

  private avvia(t: Presa): void {
    t.fantasma = this.ospite.figura(t.carico);
    t.fantasma.classList.add('fantasma');
    t.fantasma.setAttribute('aria-hidden', 'true');
    document.body.append(t.fantasma);
    document.body.classList.add('trascina');
    if (t.carico.tipo === 'esistenti') t.origine.closest('.posto')?.classList.add('in-viaggio');
    this.segue(t);
  }

  /** Cerca il posto più vicino al puntatore, escludendo l'interno di ciò che si sta spostando. */
  private punta(t: Presa): void {
    const { foglio } = this.ospite;
    const { x, y } = t.ora;
    const area = foglio.getBoundingClientRect();
    this.togliSegno();
    t.meta = null;
    if (x < area.left - 24 || x > area.right + 24 || y < area.top - 24 || y > area.bottom + 24) {
      this.fermo(t, null);
      return;
    }
    const passo = y < area.top + 30 ? -7 : y > area.bottom - 30 ? 7 : 0;
    if (passo) {
      // Mentre il foglio scorre sotto un dito fermo, il bersaglio resta quello vicino al dito.
      this.scorrimento = requestAnimationFrame(() => {
        foglio.scrollTop += passo;
        this.punta(t);
      });
    }
    let migliore = Infinity;
    let segna = (): void => {};
    const prova = (distanza: number, punto: Punto, segno: () => void): void => {
      if (distanza >= migliore) return;
      migliore = distanza;
      t.meta = punto;
      segna = segno;
    };
    const barra = (sx: number, su: number, w: number, a: number) => (): void => {
      Object.assign(this.segnaposto.style, { left: `${sx - area.left + foglio.scrollLeft}px`, top: `${su - area.top + foglio.scrollTop}px`, width: `${w}px`, height: `${a}px` });
      foglio.append(this.segnaposto);
    };
    for (const e of foglio.querySelectorAll<HTMLElement>('.posto, .fondo')) {
      // Di una pila aperta contano i tasselli, non il riquadro che li tiene insieme.
      if (e.closest('.in-viaggio') || e.querySelector(':scope > .pila.aperta')) continue;
      const fondo = e.classList.contains('fondo');
      const r = (fondo ? e : e.lastElementChild!).getBoundingClientRect();
      if (!r.width) continue;
      // Sbagliare riga pesa più che sbagliare posto nella riga.
      const dy = fuori(y, r.top, r.bottom) * 10;
      const dx = fuori(x, r.left, r.right);
      const { da = '0', a = '0', indice = '0' } = e.dataset;
      if (fondo) prova(dy + dx, puntoDi(e, indice), () => e.classList.add('bersaglio'));
      else if (r.width > e.parentElement!.clientWidth * 0.8) {
        prova(Math.abs(y - r.top + 3) * 10 + dx, puntoDi(e, da), barra(r.left, r.top - 5, r.width, 4));
        prova(Math.abs(y - r.bottom - 3) * 10 + dx, puntoDi(e, a), barra(r.left, r.bottom + 1, r.width, 4));
      } else {
        prova(dy + Math.abs(x - r.left + 3), puntoDi(e, da), barra(r.left - 5, r.top, 4, r.height));
        prova(dy + Math.abs(x - r.right - 3), puntoDi(e, a), barra(r.right + 1, r.top, 4, r.height));
      }
    }
    segna();
    const sotto = document.elementFromPoint(x, y)?.closest<HTMLElement>('.chiuso');
    this.fermo(t, sotto && foglio.contains(sotto) && !sotto.closest('.in-viaggio') ? sotto.dataset.blocco! : null);
  }

  /** Fermandosi su un contenitore chiuso lo si apre, per posare dentro. */
  private fermo(t: Presa, id: string | null): void {
    if (t.sopra === id) return;
    clearTimeout(t.molla);
    t.sopra = id;
    if (!id) return;
    t.molla = window.setTimeout(() => {
      this.ospite.apri(id);
      this.punta(t);
    }, APERTURA);
  }

  private lascia(e: PointerEvent): void {
    const t = this.presa;
    if (!t || e.pointerId !== t.puntatore) return;
    this.annulla();
    if (!t.fantasma) return;
    this.appena = true;
    setTimeout(() => (this.appena = false));
    if (!t.mosso) t.tocca?.();
    else if (t.meta) this.ospite.posa(t.carico, t.meta);
  }

  private togliSegno(): void {
    cancelAnimationFrame(this.scorrimento);
    this.segnaposto.remove();
    this.ospite.foglio.querySelector('.bersaglio')?.classList.remove('bersaglio');
  }

  private annulla(): void {
    const t = this.presa;
    if (!t) return;
    this.presa = null;
    clearTimeout(t.attesa);
    clearTimeout(t.molla);
    t.fantasma?.remove();
    this.togliSegno();
    this.ospite.foglio.querySelector('.in-viaggio')?.classList.remove('in-viaggio');
    document.body.classList.remove('trascina');
  }
}
