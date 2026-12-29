import type { Editor, Punto } from '../editor/modello.ts';
import { contiene, posizioneDi } from '../editor/modello.ts';
import type { GiroAttivo } from '../nucleo/interprete.ts';
import type { Blocco, NomeRamo, Programma, TipoBlocco } from '../nucleo/programma.ts';
import { contaBlocchi, numeri, ramiDi, trovaBlocco, visita } from '../nucleo/programma.ts';
import type { Problema } from '../nucleo/validatore.ts';
import { FAMIGLIA, ICONA_BLOCCO, aperto, chiuso, nomePalette, pila, tassello, testata, tratti } from './blocchi.ts';
import type { Modifiche } from './blocchi.ts';
import { h, icona, svuota } from './dom.ts';
import { nomeBlocco, plurale, testoGiro } from './testi.ts';
import type { Carico } from './trascinamento.ts';
import { Trascinamento } from './trascinamento.ts';

/** Il blocco in esecuzione, oppure quello su cui la barca si è fermata, con i giri dei cicli che lo contengono. */
export interface Corso { readonly id: string; readonly errore: boolean; readonly giri: readonly GiroAttivo[] }

const stesso = (a: Punto, b: Punto): boolean => a.genitore === b.genitore && a.ramo === b.ramo && a.indice === b.indice;
const segno = (n: Parameters<typeof icona>[0], classe = ''): Node => icona(n, classe) as unknown as Node;

/**
 * Disegna il programma e traduce tocchi, trascinamenti e tasti in operazioni sull'editor.
 * Le mosse uguali di fila stanno in una pila e i contenitori si possono chiudere: è solo un modo di
 * guardare il programma, che non cambia e non viene salvato.
 */
export class PannelloEditor {
  readonly palette = h('div.palette', { role: 'group', 'aria-label': 'Comandi da aggiungere' });
  readonly foglio = h('div.foglio', { role: 'group', 'aria-label': 'Il tuo programma' });
  private readonly editor: () => Editor;
  private readonly suIncastro: () => void;
  private readonly suApertura: () => void;
  private readonly trascina: Trascinamento;
  /** Contenitori aperti. */
  private readonly aperti = new Set<string>();
  /** Mosse la cui pila resta aperta anche senza un blocco scelto. */
  private readonly sparse = new Set<string>();
  private appenaAperto: string | null = null;
  private numeri: ReadonlyMap<string, number> = new Map();
  private corso: Corso | null = null;
  bloccato = false;
  problemi: readonly Problema[] = [];
  colori: Modifiche['colori'] = [];

  constructor(editor: () => Editor, suIncastro: () => void, suApertura: () => void) {
    this.editor = editor;
    this.suIncastro = suIncastro;
    this.suApertura = suApertura;
    this.trascina = new Trascinamento({
      foglio: this.foglio,
      figura: (c) => this.figura(c),
      apri: (id) => this.apriSotto(id),
      posa: (c, punto) => this.posa(c, punto),
    });
    // Un tocco sul foglio vuoto lascia il blocco scelto.
    this.foglio.addEventListener('click', (e) => {
      const vuoto = e.target === this.foglio || (e.target as Element).matches('.radice');
      if (vuoto && !this.bloccato && !this.trascina.appena && this.editor().selezionato) this.editor().seleziona(null);
    });
  }

  /** Un'altra missione: tutto chiuso, niente in corso. */
  ricomincia(): void {
    this.aperti.clear();
    this.sparse.clear();
    this.corso = null;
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
          if (this.trascina.appena || this.bloccato) return;
          this.aggiungi(t);
        },
        onpointerdown: (e: PointerEvent) => { if (!this.bloccato) this.trascina.prende(e, { tipo: 'nuovo', blocco: t }, b); },
      }, segno(ICONA_BLOCCO[t]), h('span', null, nomePalette(t)), nuovi.includes(t) ? h('em', null, 'Nuovo') : null);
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
    // Il punto dove andrà il prossimo blocco e il blocco scelto si vedono sempre.
    if (!this.bloccato) {
      this.rivela(e.punto.genitore);
      this.rivela(e.selezionato && posizioneDi(e.programma, e.selezionato)!.genitore);
    }
    this.numeri = numeri(e.programma);
    this.foglio.classList.toggle('bloccato', this.bloccato);
    svuota(this.foglio, this.lista(e.programma, null, null));
    this.foglio.scrollTop = scorri;
    this.appenaAperto = null;
    // Il ridisegno non deve far perdere il posto a chi usa la tastiera, neppure quando una pila si apre o si chiude.
    if (fuoco) (this.conFuoco(fuoco) ?? this.conFuoco(fuoco.replace(/^chiudi:/, '')))?.focus({ preventScroll: true });
    this.accendi();
  }

  private conFuoco(f: string): HTMLElement | null { return this.foglio.querySelector<HTMLElement>(`[data-fuoco="${f}"]`); }

  private rivela(id: string | null): void {
    for (let g = id; g; g = posizioneDi(this.editor().programma, g)?.genitore ?? null) this.aperti.add(g);
  }

  private lista(p: Programma, genitore: string | null, ramo: NomeRamo | null): HTMLElement {
    const posti = tratti(p).map(({ da, blocchi }) => {
      const punto: Punto = { genitore, ramo, indice: da };
      return blocchi.length > 1 ? this.fila(blocchi, punto) : this.blocco(blocchi[0]!, punto);
    });
    const fine = this.bloccato ? (genitore && !p.length ? h('span.niente', null, 'vuoto') : null) : this.fondo({ genitore, ramo, indice: p.length });
    return h(`div.lista${genitore === null ? '.radice' : ''}`, { dati: { genitore: genitore ?? '', ramo: ramo ?? '' } }, posti, fine);
  }

  private posto(e: HTMLElement, punto: Punto, fino: number, classi = '', senzaFessura = false): HTMLElement {
    return h(`div.posto${classi}`, { dati: { da: String(punto.indice), a: String(fino) } }, this.bloccato || senzaFessura ? null : this.fessura(punto), e);
  }

  private azioniFessura(punto: Punto): Record<string, unknown> {
    return {
      role: 'button',
      onclick: (e: Event) => { e.stopPropagation(); this.editor().scegliPunto(punto); },
      onkeydown: (e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        this.editor().scegliPunto(punto);
      },
    };
  }
  private datiFessura(punto: Punto): Record<string, string> {
    return { genitore: punto.genitore ?? '', ramo: punto.ramo ?? '', indice: String(punto.indice) };
  }

  /** Lo spazio prima di un blocco. Se è quello scelto, un segno arancione dice dove finirà il prossimo. */
  private fessura(punto: Punto): HTMLElement {
    const e = this.editor();
    const scelta = stesso(e.punto, punto);
    // Con un blocco scelto il segno sta accanto a lui, anche quando il seguente è andato a capo.
    return h(`div.fessura${scelta ? '.scelta' : ''}${scelta && !e.selezionato ? '.segnata' : ''}`, {
      dati: this.datiFessura(punto), tabindex: -1, 'aria-label': scelta ? 'Il prossimo blocco va qui' : 'Inserisci qui il prossimo blocco', ...this.azioniFessura(punto),
    });
  }

  /** Lo spazio in fondo a una lista: un segno più, oppure un invito se la lista è vuota. */
  private fondo(punto: Punto): HTMLElement {
    const scelta = stesso(this.editor().punto, punto);
    const vuota = punto.indice === 0;
    const testo = !vuota ? '' : !scelta ? 'Metti qui dei blocchi' : punto.genitore === null ? 'Il primo blocco va qui' : 'Il prossimo blocco va qui';
    const problema = vuota && punto.genitore !== null && this.problemi.some((q) => q.blocco === punto.genitore && q.ramo === punto.ramo);
    return h(`div.fessura.fondo${scelta ? '.scelta' : ''}${vuota ? '.vuota' : ''}${problema ? '.problema' : ''}`, {
      dati: { ...this.datiFessura(punto), fuoco: `f:${punto.genitore}:${punto.ramo}` }, tabindex: 0,
      'aria-label': scelta ? 'Il prossimo blocco va qui' : 'Inserisci qui in fondo il prossimo blocco', ...this.azioniFessura(punto),
    }, vuota && !scelta ? null : segno('piu'), testo ? h('span', null, testo) : null);
  }

  /** Mosse uguali di fila: chiuse in una pila, oppure una accanto all'altra in una fascia. */
  private fila(blocchi: Programma, punto: Punto): HTMLElement {
    const e = this.editor();
    const [n, fino, ultimo] = [this.numeri.get(blocchi[0]!.id)!, punto.indice + blocchi.length, blocchi.at(-1)!.id];
    const dentro = !this.bloccato && e.punto.genitore === punto.genitore && e.punto.ramo === punto.ramo && e.punto.indice > punto.indice && e.punto.indice < fino;
    const aperta = dentro || blocchi.some((b) => this.sparse.has(b.id) || (!this.bloccato && b.id === e.selezionato));
    if (aperta) {
      const fascia = h(`div.pila.aperta.${FAMIGLIA[blocchi[0]!.tipo]}${this.appenaAperto === ultimo ? '.sboccia' : ''}`, null,
        blocchi.map((b, i) => this.blocco(b, { ...punto, indice: punto.indice + i }, i === 0)),
        this.tastoChiudi(ultimo, `Impila le mosse da ${n} a ${n + blocchi.length - 1}`, () => this.chiudiPila(blocchi, { ...punto, indice: fino })));
      return this.posto(fascia, punto, fino);
    }
    const apre = (): void => {
      this.appenaAperto = ultimo;
      if (this.bloccato) {
        for (const b of blocchi) this.sparse.add(b.id);
        this.ridisegna();
      } else e.seleziona(ultimo);
      this.mostra(ultimo);
    };
    const el = this.tocco(pila(blocchi, n), ultimo, `Mosse da ${n} a ${n + blocchi.length - 1}: ${nomeBlocco(blocchi[0]!)}, ${blocchi.length} blocchi. Apri la pila`, blocchi.map((b) => b.id), apre);
    el.setAttribute('aria-expanded', 'false');
    return this.posto(el, punto, fino);
  }

  private blocco(b: Blocco, punto: Punto, senzaFessura = false): HTMLElement {
    const e = this.editor();
    const n = this.numeri.get(b.id)!;
    const rami = ramiDi(b);
    const scelto = !this.bloccato && e.selezionato === b.id;
    const nome = `${n}. ${nomeBlocco(b)}`;
    const errori = this.problemi.filter((q) => q.blocco === b.id);
    const seleziona = (): void => e.seleziona(scelto ? null : b.id);
    let el: HTMLElement;
    let steso = false;
    if (!rami.length) {
      el = this.tocco(tassello(b, n), b.id, `${nome}. Seleziona per spostare o eliminare`, [b.id], this.bloccato ? null : seleziona);
      if (!this.bloccato) el.setAttribute('aria-pressed', String(scelto));
    } else if (!this.aperti.has(b.id)) {
      const apre = (): void => {
        this.aperti.add(b.id);
        this.appenaAperto = b.id;
        if (this.bloccato) this.ridisegna();
        else e.seleziona(b.id);
        this.mostraDentro(b.id);
      };
      el = this.tocco(chiuso(b, n), b.id, `${nome}: ${plurale(contaBlocchi([b]) - 1, 'blocco', 'blocchi')} all’interno. Apri`, [b.id], apre);
      el.setAttribute('aria-expanded', 'false');
    } else {
      steso = true;
      const modifiche: Modifiche | null = this.bloccato ? null : {
        volte: (id, v) => void this.editor().impostaVolte(id, v),
        colore: (id, c) => void this.editor().impostaColore(id, c),
        colori: this.colori,
      };
      el = aperto(b, n, [...testata(b, modifiche), this.tastoChiudi(b.id, `Chiudi ${nome}`, () => this.chiudi(b.id))], rami.map((r) => this.lista(r.lista, b.id, r.nome)));
      if (this.appenaAperto === b.id) el.classList.add('sboccia');
      const testa = el.querySelector<HTMLElement>(':scope > .testa')!;
      if (!this.bloccato) {
        this.tocco(testa, b.id, `${nome}. Seleziona per spostare o eliminare`, [b.id], seleziona);
        testa.setAttribute('aria-pressed', String(scelto));
      }
    }
    if (scelto) el.classList.add('selezionato');
    if (errori.length) {
      el.classList.add('problema');
      el.append(...errori.map((q) => h('p.avviso-blocco', { role: 'alert' }, q.testo)));
    }
    return this.posto(el, punto, punto.indice + 1, `${steso ? '.steso' : rami.length ? '.serrato' : ''}${scelto ? '.scelto' : ''}`, senzaFessura);
  }

  /** Rende un elemento toccabile, trascinabile e raggiungibile da tastiera. Senza `azione` resta una figura. */
  private tocco(el: HTMLElement, id: string, nome: string, ids: readonly string[], azione: (() => void) | null): HTMLElement {
    if (!azione) return el;
    el.dataset.fuoco = id;
    for (const [k, v] of [['role', 'button'], ['tabindex', '0'], ['aria-label', nome]]) el.setAttribute(k!, v!);
    el.addEventListener('click', () => { if (!this.trascina.appena) azione(); });
    el.addEventListener('keydown', (k) => this.tasto(k, id, azione));
    el.addEventListener('pointerdown', (p) => {
      if (!this.bloccato && !(p.target as Element).closest('button')) this.trascina.prende(p, { tipo: 'esistenti', ids }, el, azione);
    });
    return el;
  }

  private tasto(k: KeyboardEvent, id: string, azione: () => void): void {
    if (k.target !== k.currentTarget) return;
    const e = this.editor();
    if (k.key === 'Enter' || k.key === ' ') azione();
    else if (this.bloccato) return;
    else if (k.key === 'Delete' || k.key === 'Backspace') e.elimina(id);
    else if (k.altKey && (k.key === 'ArrowLeft' || k.key === 'ArrowUp')) e.muovi(id, 'su');
    else if (k.altKey && (k.key === 'ArrowRight' || k.key === 'ArrowDown')) e.muovi(id, 'giu');
    else return;
    k.preventDefault();
  }

  /* --------------------------------------------------- aprire e chiudere */

  private tastoChiudi(id: string, nome: string, azione: () => void): HTMLElement {
    return h('button.chiudi', { type: 'button', 'aria-label': nome, 'aria-expanded': 'true', dati: { fuoco: `chiudi:${id}` }, onclick: (e: Event) => { e.stopPropagation(); azione(); } }, segno('su'));
  }

  private ridisegna(): void {
    this.disegna();
    this.suApertura();
  }

  private chiudi(id: string): void {
    this.aperti.delete(id);
    const e = this.editor();
    // Ciò che era scelto lì dentro non si vedrebbe più: il prossimo blocco va dopo il contenitore.
    if (!this.bloccato && (contiene(e.programma, id, e.selezionato) || contiene(e.programma, id, e.punto.genitore))) {
      const q = posizioneDi(e.programma, id)!;
      e.scegliPunto({ ...q, indice: q.indice + 1 });
    } else this.ridisegna();
    this.mostra(id);
  }

  private chiudiPila(blocchi: Programma, dopo: Punto): void {
    for (const b of blocchi) this.sparse.delete(b.id);
    if (this.bloccato) this.ridisegna();
    else this.editor().scegliPunto(dopo);
    this.mostra(blocchi[0]!.id);
  }

  /** null se non c'è niente da aprire o chiudere. */
  get tuttoAperto(): boolean | null {
    if (!this.foglio.querySelector('.pila, .chiuso, .contenitore')) return null;
    return !this.foglio.querySelector('.pila:not(.aperta), .chiuso');
  }

  apriTutto(): void {
    for (const b of visita(this.editor().programma)) (ramiDi(b).length ? this.aperti : this.sparse).add(b.id);
    this.ridisegna();
  }

  chiudiTutto(): void {
    this.aperti.clear();
    this.sparse.clear();
    if (this.bloccato) return this.ridisegna();
    const e = this.editor();
    let { punto } = e;
    while (punto.genitore) {
      const q = posizioneDi(e.programma, punto.genitore)!;
      punto = { ...q, indice: q.indice + 1 };
    }
    const mezzo = tratti(e.programma).find((t) => punto.indice > t.da && punto.indice < t.da + t.blocchi.length);
    e.scegliPunto(mezzo ? { ...punto, indice: mezzo.da + mezzo.blocchi.length } : punto);
  }

  /** Prima di segnalare un problema si aprono i contenitori che lo nascondono. */
  scopri(id: string): void { this.rivela(id); }

  /* ------------------------------------------------- blocco in esecuzione */

  /** Accende il blocco in corso e scrive i giri senza ridisegnare: pile e contenitori restano come sono. */
  segna(c: Corso | null): void {
    this.corso = c;
    this.accendi();
    if (c) this.mostra(c.id);
  }

  private accendi(): void {
    for (const x of this.foglio.querySelectorAll('.attivo, .responsabile, .in-corso')) x.classList.remove('attivo', 'responsabile', 'in-corso');
    for (const x of this.foglio.querySelectorAll<HTMLElement>('[data-giro]')) delete x.dataset.giro;
    const c = this.corso;
    if (!c) return;
    const el = this.trova(c.id);
    el?.classList.add(c.errore ? 'responsabile' : 'attivo');
    // Di una pila o di un contenitore chiuso si accende solo l'icona che tocca adesso.
    el?.parentElement?.closest('.chiuso, .pila:not(.aperta)')?.classList.add('in-corso');
    for (const g of c.giri) {
      const ciclo = this.trova(g.blocco);
      const scritta = ciclo?.querySelector<HTMLElement>(':scope > .dicitura, :scope > .capo .dicitura, :scope > .testa > .dicitura');
      if (scritta) scritta.dataset.giro = ciclo!.classList.contains('contenitore') ? testoGiro(g) : `${g.giro}${g.totale === null ? '' : `/${g.totale}`}`;
    }
  }

  private trova(id: string): HTMLElement | null { return this.foglio.querySelector<HTMLElement>(`[data-blocco="${id}"]`); }

  /* --------------------------------------------------------- scorrimento */

  /** Dopo un cambio di misura riporta in vista il punto su cui si stava lavorando. */
  ritrova(): void {
    const id = this.corso?.id ?? this.editor().selezionato;
    this.mostra(id, !id && !this.bloccato);
  }

  /** Porta in vista un blocco, senza spostare il resto della pagina. */
  mostra(id: string | null, conFessura = false): void {
    const el = id ? this.trova(id) : null;
    // Un'icona si mostra con tutta la sua pila; di un contenitore aperto basta la testata.
    const figura = el?.closest('.chiuso, .pila:not(.aperta)') ?? el?.querySelector(':scope > .testa') ?? el;
    this.inVista(figura ?? null);
    if (conFessura) this.inVista(this.foglio.querySelector('.fessura.scelta'));
  }

  /** Porta in vista il primo punto da sistemare: il ramo vuoto, oppure l'avviso sotto il blocco. */
  mostraProblema(): void { this.inVista(this.foglio.querySelector('.fondo.problema') ?? this.foglio.querySelector('.avviso-blocco')); }

  /** Un contenitore appena aperto mostra anche ciò che ha dentro. */
  private mostraDentro(id: string): void { this.inVista(this.trova(id)); }

  private inVista(x: Element | null): void {
    const r = x?.getBoundingClientRect();
    if (!r?.height) return;
    const area = this.foglio.getBoundingClientRect();
    const [sopra, sotto] = [r.top - area.top - 12, r.bottom - area.bottom + 14];
    // Se non ci sta tutto conta la parte alta.
    if (sopra < 0) this.foglio.scrollTop += sopra;
    else if (sotto > 0) this.foglio.scrollTop += Math.min(sotto, sopra);
  }

  /* ------------------------------------------------------- trascinamento */

  private figura(c: Carico): HTMLElement {
    if (c.tipo === 'nuovo') return tassello({ id: '', tipo: c.blocco } as Blocco, 0);
    const blocchi = c.ids.map((id) => trovaBlocco(this.editor().programma, id)!);
    const n = this.numeri.get(c.ids[0]!)!;
    return blocchi.length > 1 ? pila(blocchi, n) : ramiDi(blocchi[0]!).length ? chiuso(blocchi[0]!, n) : tassello(blocchi[0]!, n);
  }

  /** Durante un trascinamento si sostituisce solo il contenitore da aprire: chi ha il dito sopra resta al suo posto. */
  private apriSotto(id: string): void {
    const p = this.editor().programma;
    const posto = this.trova(id)?.closest('.posto');
    if (!posto) return;
    this.aperti.add(id);
    this.appenaAperto = id;
    posto.replaceWith(this.blocco(trovaBlocco(p, id)!, posizioneDi(p, id)!));
    this.appenaAperto = null;
  }

  private posa(c: Carico, punto: Punto): void {
    const e = this.editor();
    if (c.tipo === 'nuovo') this.aggiungi(c.blocco, punto);
    else if (e.spostaFila(c.ids, punto)) {
      this.suIncastro();
      this.mostra(c.ids[0]!);
    } else this.ridisegna();
  }
}
