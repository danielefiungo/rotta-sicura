import type { Blocco, NomeRamo, Programma, TipoBlocco } from '../nucleo/programma.ts';
import { MAX_BLOCCHI, MAX_PROFONDITA, MAX_VOLTE, contaBlocchi, eContenitore, profondita, ramiDi, trovaBlocco, visita } from '../nucleo/programma.ts';
import type { Colore } from '../nucleo/tipi.ts';

/** Un punto di inserimento: dentro quale ramo, prima di quale indice. */
export interface Punto {
  readonly genitore: string | null;
  readonly ramo: NomeRamo | null;
  readonly indice: number;
}

export const RADICE: Punto = { genitore: null, ramo: null, indice: 0 };

/* ---------------------------------------------- operazioni pure sull'albero */

const conRamo = (b: Blocco, ramo: NomeRamo, lista: Programma): Blocco => ({ ...b, [ramo]: lista }) as Blocco;

export function listaIn(p: Programma, genitore: string | null, ramo: NomeRamo | null): Programma | null {
  if (genitore === null) return p;
  const b = trovaBlocco(p, genitore);
  return (b && ramiDi(b).find((r) => r.nome === ramo)?.lista) ?? null;
}

function conLista(p: Programma, genitore: string | null, ramo: NomeRamo | null, f: (l: Programma) => Programma): Programma {
  if (genitore === null) return f(p);
  return p.map((b) => {
    let nuovo = b;
    for (const r of ramiDi(b)) {
      const lista = b.id === genitore && r.nome === ramo ? f(r.lista) : conLista(r.lista, genitore, ramo, f);
      if (lista !== r.lista) nuovo = conRamo(nuovo, r.nome, lista);
    }
    return nuovo;
  });
}

export function posizioneDi(p: Programma, id: string, genitore: string | null = null, ramo: NomeRamo | null = null): Punto | null {
  for (const [indice, b] of p.entries()) {
    if (b.id === id) return { genitore, ramo, indice };
    for (const r of ramiDi(b)) {
      const q = posizioneDi(r.lista, id, b.id, r.nome);
      if (q) return q;
    }
  }
  return null;
}

export function inserisci(p: Programma, punto: Punto, b: Blocco): Programma {
  return conLista(p, punto.genitore, punto.ramo, (l) => [...l.slice(0, punto.indice), b, ...l.slice(punto.indice)]);
}

export function rimuovi(p: Programma, id: string): Programma {
  const q = posizioneDi(p, id);
  return q ? conLista(p, q.genitore, q.ramo, (l) => l.filter((b) => b.id !== id)) : p;
}

/** Vero se `id` è `contenitore` oppure si trova al suo interno. */
export function contiene(p: Programma, contenitore: string, id: string | null): boolean {
  if (id === null) return false;
  const b = trovaBlocco(p, contenitore);
  return b !== null && [...visita([b])].some((x) => x.id === id);
}

/** Sposta insieme blocchi vicini della stessa lista. Rifiuta di mettere un contenitore dentro se stesso. */
export function spostaFila(p: Programma, ids: readonly string[], punto: Punto): Programma {
  const da = ids.length ? posizioneDi(p, ids[0]!) : null;
  const blocchi = ids.map((id) => trovaBlocco(p, id)).filter((b) => b !== null);
  if (!da || blocchi.length !== ids.length || ids.some((id) => contiene(p, id, punto.genitore))) return p;
  const stessaLista = da.genitore === punto.genitore && da.ramo === punto.ramo;
  if (stessaLista && punto.indice >= da.indice && punto.indice <= da.indice + ids.length) return p;
  const indice = stessaLista && da.indice < punto.indice ? punto.indice - ids.length : punto.indice;
  return conLista(ids.reduce(rimuovi, p), punto.genitore, punto.ramo, (l) => [...l.slice(0, indice), ...blocchi, ...l.slice(indice)]);
}

export const sposta = (p: Programma, id: string, punto: Punto): Programma => spostaFila(p, [id], punto);

/**
 * Punto raggiunto muovendo un blocco di un posto su o giù, come se ogni bordo di contenitore
 * fosse una riga: si entra, si passa da un ramo all'altro e si esce.
 */
export function vicino(p: Programma, id: string, verso: 'su' | 'giu'): Punto | null {
  const q = posizioneDi(p, id);
  if (!q) return null;
  const lista = listaIn(p, q.genitore, q.ramo)!;
  const altro = lista[verso === 'su' ? q.indice - 1 : q.indice + 1];
  if (altro) {
    const rami = ramiDi(altro);
    if (rami.length) {
      const r = verso === 'su' ? rami.at(-1)! : rami[0]!;
      return { genitore: altro.id, ramo: r.nome, indice: verso === 'su' ? r.lista.length : 0 };
    }
    return { ...q, indice: verso === 'su' ? q.indice - 1 : q.indice + 2 };
  }
  if (q.genitore === null) return null;
  const genitore = trovaBlocco(p, q.genitore)!;
  const rami = ramiDi(genitore);
  const i = rami.findIndex((r) => r.nome === q.ramo);
  const fratello = rami[verso === 'su' ? i - 1 : i + 1];
  if (fratello) return { genitore: genitore.id, ramo: fratello.nome, indice: verso === 'su' ? fratello.lista.length : 0 };
  const g = posizioneDi(p, genitore.id)!;
  return { ...g, indice: verso === 'su' ? g.indice : g.indice + 1 };
}

const cambia = (p: Programma, id: string, f: (b: Blocco) => Blocco): Programma => {
  const q = posizioneDi(p, id);
  return q ? conLista(p, q.genitore, q.ramo, (l) => l.map((b) => (b.id === id ? f(b) : b))) : p;
};

/* ------------------------------------------------------- stato dell'editor */

interface Istantanea {
  readonly programma: Programma;
  readonly punto: Punto;
  readonly selezionato: string | null;
}

const MAX_STORIA = 200;

/** Programma in costruzione, punto di inserimento, selezione e cronologia. Indipendente dal DOM. */
export class Editor {
  private stato: Istantanea;
  private passato: Istantanea[] = [];
  private futuro: Istantanea[] = [];
  private readonly colori: readonly Colore[];
  private readonly alCambio: (modificato: boolean) => void;
  private ultimoId: number;

  constructor(programma: Programma, colori: readonly Colore[], alCambio: (modificato: boolean) => void = () => {}) {
    this.stato = { programma, punto: { ...RADICE, indice: programma.length }, selezionato: null };
    this.colori = colori;
    this.alCambio = alCambio;
    this.ultimoId = this.massimoId(programma);
  }

  get programma(): Programma { return this.stato.programma; }
  get punto(): Punto { return this.stato.punto; }
  get selezionato(): string | null { return this.stato.selezionato; }
  get puoAnnullare(): boolean { return this.passato.length > 0; }
  get puoRipristinare(): boolean { return this.futuro.length > 0; }

  private massimoId(p: Programma): number {
    return Math.max(0, ...[...visita(p)].map((b) => Number(b.id.slice(1)) || 0));
  }

  private crea(tipo: TipoBlocco): Blocco {
    const id = `b${++this.ultimoId}`;
    const colore = this.colori[0] ?? 'blu';
    switch (tipo) {
      case 'ripeti': return { id, tipo, volte: 2, corpo: [] };
      case 'finoAlPorto': return { id, tipo, corpo: [] };
      case 'se': return { id, tipo, colore, allora: [] };
      case 'seAltrimenti': return { id, tipo, colore, allora: [], altrimenti: [] };
      default: return { id, tipo };
    }
  }

  /** Applica una modifica. Ogni modifica si può annullare. */
  private modifica(nuovo: Partial<Istantanea>): boolean {
    const prossimo = { ...this.stato, ...nuovo };
    if (prossimo.programma === this.stato.programma) return false;
    if (contaBlocchi(prossimo.programma) > MAX_BLOCCHI || profondita(prossimo.programma) > MAX_PROFONDITA) return false;
    this.passato = [...this.passato, this.stato].slice(-MAX_STORIA);
    this.futuro = [];
    this.stato = { ...prossimo, punto: this.puntoValido(prossimo.programma, prossimo.punto) };
    this.alCambio(true);
    return true;
  }

  private puntoValido(p: Programma, q: Punto): Punto {
    const lista = listaIn(p, q.genitore, q.ramo);
    return lista ? { ...q, indice: Math.min(q.indice, lista.length) } : { ...RADICE, indice: p.length };
  }

  /** Dopo l'inserimento il punto si sposta dietro il nuovo blocco, oppure dentro se è un contenitore. */
  aggiungi(tipo: TipoBlocco, punto: Punto = this.punto): string | null {
    const b = this.crea(tipo);
    const seguente: Punto = eContenitore(tipo)
      ? { genitore: b.id, ramo: ramiDi(b)[0]!.nome, indice: 0 }
      : { ...punto, indice: punto.indice + 1 };
    return this.modifica({ programma: inserisci(this.programma, punto, b), punto: seguente, selezionato: null }) ? b.id : null;
  }

  sposta(id: string, punto: Punto): boolean {
    const programma = sposta(this.programma, id, punto);
    if (programma === this.programma) return false;
    const q = posizioneDi(programma, id)!;
    return this.modifica({ programma, punto: { ...q, indice: q.indice + 1 }, selezionato: id });
  }

  /** Sposta una pila intera. Resta senza selezione, così la pila non si apre. */
  spostaFila(ids: readonly string[], punto: Punto): boolean {
    if (ids.length === 1) return this.sposta(ids[0]!, punto);
    const programma = spostaFila(this.programma, ids, punto);
    if (programma === this.programma) return false;
    const q = posizioneDi(programma, ids.at(-1)!)!;
    return this.modifica({ programma, punto: { ...q, indice: q.indice + 1 }, selezionato: null });
  }

  puoMuovere(id: string, verso: 'su' | 'giu'): boolean { return vicino(this.programma, id, verso) !== null; }
  muovi(id: string, verso: 'su' | 'giu'): boolean {
    const q = vicino(this.programma, id, verso);
    return q !== null && this.sposta(id, q);
  }

  elimina(id: string): boolean {
    const q = posizioneDi(this.programma, id);
    return q !== null && this.modifica({ programma: rimuovi(this.programma, id), punto: q, selezionato: null });
  }

  svuota(): boolean {
    return this.programma.length > 0 && this.modifica({ programma: [], punto: RADICE, selezionato: null });
  }

  impostaVolte(id: string, volte: number): boolean {
    const v = Math.min(MAX_VOLTE, Math.max(1, Math.round(volte)));
    const b = trovaBlocco(this.programma, id);
    if (b?.tipo !== 'ripeti' || b.volte === v) return false;
    return this.modifica({ programma: cambia(this.programma, id, (x) => ({ ...x, volte: v }) as Blocco) });
  }

  impostaColore(id: string, colore: Colore): boolean {
    const b = trovaBlocco(this.programma, id);
    if (!b || !('colore' in b) || b.colore === colore) return false;
    return this.modifica({ programma: cambia(this.programma, id, (x) => ({ ...x, colore }) as Blocco) });
  }

  /** Sostituisce tutto il programma, per esempio caricando una soluzione salvata. Annullabile. */
  sostituisci(programma: Programma): boolean {
    this.ultimoId = Math.max(this.ultimoId, this.massimoId(programma));
    return this.modifica({ programma, punto: { ...RADICE, indice: programma.length }, selezionato: null });
  }

  scegliPunto(punto: Punto): void {
    this.stato = { ...this.stato, punto: this.puntoValido(this.programma, punto), selezionato: null };
    this.alCambio(false);
  }

  /** Selezionare un blocco porta il punto di inserimento subito dopo di lui. */
  seleziona(id: string | null): void {
    const q = id && posizioneDi(this.programma, id);
    this.stato = { ...this.stato, selezionato: q ? id : null, ...(q ? { punto: { ...q, indice: q.indice + 1 } } : {}) };
    this.alCambio(false);
  }

  annulla(): boolean { return this.naviga(this.passato, this.futuro); }
  ripristina(): boolean { return this.naviga(this.futuro, this.passato); }
  private naviga(da: Istantanea[], a: Istantanea[]): boolean {
    const s = da.pop();
    if (!s) return false;
    a.push(this.stato);
    this.stato = s;
    this.alCambio(true);
    return true;
  }
}
