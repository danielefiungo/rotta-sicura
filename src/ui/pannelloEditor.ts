import type { Editor, Punto } from '../editor/modello.ts';
import { contiene } from '../editor/modello.ts';
import type { Blocco, NomeRamo, Programma, TipoBlocco } from '../nucleo/programma.ts';
import { ramiDi, trovaBlocco } from '../nucleo/programma.ts';
import type { Problema } from '../nucleo/validatore.ts';
import { FAMIGLIA, ICONA_BLOCCO, nomePalette, testata } from './blocchi.ts';
import type { Modifiche } from './blocchi.ts';
import { h, icona, svuota } from './dom.ts';
import { nomeBlocco } from './testi.ts';

type Carico = { readonly tipo: 'nuovo'; readonly blocco: TipoBlocco } | { readonly tipo: 'esistente'; readonly id: string };

interface Trascinamento {
  readonly carico: Carico;
  readonly puntatore: number;
  readonly da: { x: number; y: number };
  readonly origine: HTMLElement;
  fantasma: HTMLElement | null;
  fessura: HTMLElement | null;
}

const SOGLIA = 7;
const stesso = (a: Punto, b: Punto): boolean => a.genitore === b.genitore && a.ramo === b.ramo && a.indice === b.indice;

/** Disegna il programma e traduce tocchi, trascinamenti e tasti in operazioni sull'editor. */
export class PannelloEditor {
  readonly palette = h('div.palette', { role: 'group', 'aria-label': 'Comandi da aggiungere' });
  readonly foglio = h('div.foglio', { role: 'group', 'aria-label': 'Il tuo programma' });
  private readonly editor: () => Editor;
  private readonly suIncastro: () => void;
  private trascinamento: Trascinamento | null = null;
  private appenaTrascinato = false;
  private scorrimento = 0;
  bloccato = false;
  /** Blocco in esecuzione o indicato come responsabile di un errore. */
  attivo: { id: string; errore: boolean } | null = null;
  problemi: readonly Problema[] = [];
  colori: Modifiche['colori'] = [];

  constructor(editor: () => Editor, suIncastro: () => void) {
    this.editor = editor;
    this.suIncastro = suIncastro;
    addEventListener('pointermove', (e) => this.muove(e), { passive: false });
    addEventListener('pointerup', (e) => this.lascia(e));
    addEventListener('pointercancel', () => this.annullaTrascinamento());
    addEventListener('keydown', (e) => { if (e.key === 'Escape') this.annullaTrascinamento(); });
  }

  /* ------------------------------------------------------------ disegno */

  disegnaPalette(tipi: readonly TipoBlocco[], nuovi: readonly TipoBlocco[]): void {
    // Una fila finché ci sta, poi due file pari: i tasti non cambiano posto mentre si scrive.
    const meta = Math.ceil(tipi.length / 2);
    this.palette.style.setProperty('--fila', String(tipi.length > 5 ? meta : tipi.length));
    this.palette.style.setProperty('--fila-stretta', String(tipi.length > 4 ? meta : tipi.length));
    this.palette.classList.toggle('pochi', tipi.length < 5);
    svuota(this.palette, tipi.map((t) => {
      const b = h(`button.tessera.${FAMIGLIA[t]}`, {
        type: 'button', dati: { tipo: t }, 'aria-label': `Aggiungi ${nomePalette(t)}`,
        onclick: () => {
          if (this.appenaTrascinato || this.bloccato) return;
          this.aggiungi(t);
        },
        onpointerdown: (e: PointerEvent) => this.prende(e, { tipo: 'nuovo', blocco: t }, b),
      }, icona(ICONA_BLOCCO[t]) as unknown as Node, h('span', null, nomePalette(t)), nuovi.includes(t) ? h('em', null, 'Nuovo') : null);
      return b;
    }));
  }

  private aggiungi(t: TipoBlocco, punto?: Punto): void {
    const id = this.editor().aggiungi(t, punto);
    if (!id) return;
    this.suIncastro();
    this.mostra(id, true);
  }

  disegna(): void {
    const e = this.editor();
    const fuoco = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-fuoco]')?.dataset.fuoco;
    const scorri = this.foglio.scrollTop;
    this.foglio.classList.toggle('bloccato', this.bloccato);
    svuota(this.foglio, this.lista(e.programma, null, null));
    this.foglio.scrollTop = scorri;
    // Il ridisegno non deve far perdere il posto a chi usa la tastiera.
    if (fuoco) this.foglio.querySelector<HTMLElement>(`[data-fuoco="${fuoco}"]`)?.focus({ preventScroll: true });
  }

  private lista(p: Programma, genitore: string | null, ramo: NomeRamo | null): HTMLElement {
    const figli: Node[] = [];
    p.forEach((b, i) => figli.push(this.fessura({ genitore, ramo, indice: i }, p), this.blocco(b)));
    figli.push(this.fessura({ genitore, ramo, indice: p.length }, p));
    return h('div.lista', null, figli);
  }

  /** Spazio fra due blocchi. Quello scelto dice chiaramente dove finirà il prossimo blocco. */
  private fessura(punto: Punto, lista: Programma): HTMLElement {
    const scelta = !this.bloccato && stesso(this.editor().punto, punto);
    const vuota = lista.length === 0;
    const testo = scelta ? (vuota && punto.genitore === null ? 'Il primo blocco va qui' : 'Il prossimo blocco va qui') : vuota ? 'Metti qui dei blocchi' : '';
    const problema = vuota && punto.genitore !== null && this.problemi.some((q) => q.blocco === punto.genitore && q.ramo === punto.ramo);
    return h(`div.fessura${scelta ? '.scelta' : ''}${vuota ? '.vuota' : ''}${problema ? '.problema' : ''}`, {
      dati: { genitore: punto.genitore ?? '', ramo: punto.ramo ?? '', indice: String(punto.indice), ...(scelta || vuota ? { fuoco: `f:${punto.genitore}:${punto.ramo}:${punto.indice}` } : {}) },
      ...(this.bloccato ? {} : {
        role: 'button', tabindex: vuota || scelta ? 0 : -1, 'aria-label': scelta ? 'Il prossimo blocco va qui' : 'Inserisci qui il prossimo blocco',
        onclick: (e: Event) => { e.stopPropagation(); this.editor().scegliPunto(punto); },
        onkeydown: (e: KeyboardEvent) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          this.editor().scegliPunto(punto);
        },
      }),
    }, testo ? h('span', null, scelta ? icona('piu') as unknown as Node : null, testo) : null);
  }

  private blocco(b: Blocco): HTMLElement {
    const e = this.editor();
    const rami = ramiDi(b);
    const errori = this.problemi.filter((q) => q.blocco === b.id);
    const classi = [
      'blocco', FAMIGLIA[b.tipo], rami.length ? 'contenitore' : '', e.selezionato === b.id && !this.bloccato ? 'selezionato' : '',
      this.attivo?.id === b.id ? (this.attivo.errore ? 'responsabile' : 'attivo') : '', errori.length ? 'problema' : '',
    ].filter(Boolean).join('.');
    const modifiche: Modifiche | null = this.bloccato ? null : {
      volte: (id, n) => void this.editor().impostaVolte(id, n),
      colore: (id, c) => void this.editor().impostaColore(id, c),
      colori: this.colori,
    };
    const testa = h('div.testa', {
      dati: { fuoco: b.id }, ...(this.bloccato ? {} : {
        tabindex: 0, role: 'button', 'aria-pressed': String(e.selezionato === b.id), 'aria-label': `${nomeBlocco(b)}. Seleziona per spostare o eliminare`,
        onclick: () => { if (!this.appenaTrascinato) this.editor().seleziona(e.selezionato === b.id ? null : b.id); },
        onkeydown: (k: KeyboardEvent) => this.tasto(k, b.id),
        onpointerdown: (p: PointerEvent) => {
          // Con il dito si trascina dalla maniglia, così il resto del blocco lascia scorrere il foglio.
          if ((p.target as Element).closest('button')) return;
          if (p.pointerType === 'touch' && !(p.target as Element).closest('.maniglia')) return;
          this.prende(p, { tipo: 'esistente', id: b.id }, testa);
        },
      }),
    }, ...testata(b, modifiche), this.bloccato ? null : h('span.maniglia', { 'aria-hidden': 'true' }));
    return h(`div.${classi}`, { dati: { blocco: b.id } }, testa,
      rami.map((r, i) => [i > 0 ? h('div.altrimenti', null, 'Altrimenti') : null, h('div.ramo', null, this.lista(r.lista, b.id, r.nome))]).flat(),
      rami.length ? h('div.piede') : null,
      errori.map((q) => h('p.avviso-blocco', { role: 'alert' }, q.testo)));
  }

  private tasto(k: KeyboardEvent, id: string): void {
    if (k.target !== k.currentTarget) return;
    const e = this.editor();
    if (k.key === 'Enter' || k.key === ' ') e.seleziona(e.selezionato === id ? null : id);
    else if (k.key === 'Delete' || k.key === 'Backspace') e.elimina(id);
    else if (k.altKey && k.key === 'ArrowUp') e.muovi(id, 'su');
    else if (k.altKey && k.key === 'ArrowDown') e.muovi(id, 'giu');
    else return;
    k.preventDefault();
  }

  /** Dopo un cambio di misura riporta in vista il punto su cui si stava lavorando. */
  ritrova(): void {
    const id = this.attivo?.id ?? this.editor().selezionato;
    this.mostra(id, !id && !this.bloccato);
  }

  /** Porta in vista un blocco, senza spostare il resto della pagina. */
  mostra(id: string | null, conFessura = false): void {
    const el = id ? this.foglio.querySelector<HTMLElement>(`[data-blocco="${id}"] > .testa`) : null;
    const f = conFessura ? this.foglio.querySelector<HTMLElement>('.fessura.scelta') : null;
    const area = this.foglio.getBoundingClientRect();
    for (const x of [el, f]) {
      if (!x) continue;
      const r = x.getBoundingClientRect();
      if (r.top < area.top + 8) this.foglio.scrollTop += r.top - area.top - 8;
      else if (r.bottom > area.bottom - 8) this.foglio.scrollTop += r.bottom - area.bottom + 8;
    }
  }

  /* ------------------------------------------------------- trascinamento */

  private prende(e: PointerEvent, carico: Carico, origine: HTMLElement): void {
    if (this.bloccato || e.button !== 0 || this.trascinamento) return;
    this.trascinamento = { carico, puntatore: e.pointerId, da: { x: e.clientX, y: e.clientY }, origine, fantasma: null, fessura: null };
  }

  private muove(e: PointerEvent): void {
    const t = this.trascinamento;
    if (!t || e.pointerId !== t.puntatore) return;
    if (!t.fantasma) {
      if (Math.hypot(e.clientX - t.da.x, e.clientY - t.da.y) < SOGLIA) return;
      this.avvia(t);
    }
    e.preventDefault();
    t.fantasma!.style.transform = `translate(${e.clientX + 10}px, ${e.clientY - 18}px)`;
    this.punta(t, e.clientX, e.clientY);
  }

  private avvia(t: Trascinamento): void {
    const e = this.editor();
    const b = t.carico.tipo === 'esistente' ? trovaBlocco(e.programma, t.carico.id) : null;
    const tipo = b?.tipo ?? (t.carico as { blocco: TipoBlocco }).blocco;
    t.fantasma = h(`div.fantasma.blocco.${FAMIGLIA[tipo]}`, { 'aria-hidden': 'true' },
      h('div.testa', null, icona(ICONA_BLOCCO[tipo]) as unknown as Node, h('span.nome', null, b ? nomeBlocco(b) : nomePalette(tipo))));
    document.body.append(t.fantasma);
    document.body.classList.add('trascina');
    if (t.carico.tipo === 'esistente') this.foglio.querySelector(`[data-blocco="${t.carico.id}"]`)?.classList.add('in-viaggio');
  }

  /** Cerca lo spazio più vicino al puntatore, escludendo l'interno del blocco che si sta spostando. */
  private punta(t: Trascinamento, x: number, y: number): void {
    const area = this.foglio.getBoundingClientRect();
    t.fessura?.classList.remove('bersaglio');
    t.fessura = null;
    cancelAnimationFrame(this.scorrimento);
    if (x < area.left - 24 || x > area.right + 24 || y < area.top - 24 || y > area.bottom + 24) return;
    const passo = y < area.top + 36 ? -7 : y > area.bottom - 36 ? 7 : 0;
    if (passo) {
      // Mentre il foglio scorre sotto un dito fermo, il bersaglio resta quello vicino al dito.
      this.scorrimento = requestAnimationFrame(() => {
        this.foglio.scrollTop += passo;
        this.punta(t, x, y);
      });
    }
    let migliore = Infinity;
    for (const f of this.foglio.querySelectorAll<HTMLElement>('.fessura')) {
      if (f.closest('.in-viaggio')) continue;
      const r = f.getBoundingClientRect();
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      // A parità di altezza vince lo spazio più interno.
      const d = dy + dx * 0.4 - r.left * 0.002;
      if (d < migliore) {
        migliore = d;
        t.fessura = f;
      }
    }
    t.fessura?.classList.add('bersaglio');
  }

  private lascia(e: PointerEvent): void {
    const t = this.trascinamento;
    if (!t || e.pointerId !== t.puntatore) return;
    const f = t.fessura;
    const attivo = t.fantasma !== null;
    this.annullaTrascinamento();
    if (!attivo) return;
    // Il clic generato dal rilascio non deve anche aggiungere o selezionare.
    this.appenaTrascinato = true;
    setTimeout(() => (this.appenaTrascinato = false));
    if (!f) return;
    const punto: Punto = { genitore: f.dataset.genitore || null, ramo: (f.dataset.ramo || null) as NomeRamo | null, indice: Number(f.dataset.indice) };
    const ed = this.editor();
    if (t.carico.tipo === 'nuovo') this.aggiungi(t.carico.blocco, punto);
    else if (!contiene(ed.programma, t.carico.id, punto.genitore) && ed.sposta(t.carico.id, punto)) this.suIncastro();
  }

  private annullaTrascinamento(): void {
    cancelAnimationFrame(this.scorrimento);
    this.trascinamento?.fantasma?.remove();
    this.trascinamento?.fessura?.classList.remove('bersaglio');
    this.foglio.querySelector('.in-viaggio')?.classList.remove('in-viaggio');
    document.body.classList.remove('trascina');
    this.trascinamento = null;
  }
}
