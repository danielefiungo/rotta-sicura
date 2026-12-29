import type { Colore } from './tipi.ts';
import { COLORI } from './tipi.ts';

export type TipoBlocco =
  | 'avanza'
  | 'sinistra'
  | 'destra'
  | 'ripeti'
  | 'cerca'
  | 'se'
  | 'seAltrimenti'
  | 'finoAlPorto';

export const TIPI_BLOCCO: readonly TipoBlocco[] = [
  'avanza', 'sinistra', 'destra', 'ripeti', 'cerca', 'se', 'seAltrimenti', 'finoAlPorto',
];

export type Blocco =
  | { readonly id: string; readonly tipo: 'avanza' | 'sinistra' | 'destra' | 'cerca' }
  | { readonly id: string; readonly tipo: 'ripeti'; readonly volte: number; readonly corpo: Programma }
  | { readonly id: string; readonly tipo: 'finoAlPorto'; readonly corpo: Programma }
  | { readonly id: string; readonly tipo: 'se'; readonly colore: Colore; readonly allora: Programma }
  | {
      readonly id: string;
      readonly tipo: 'seAltrimenti';
      readonly colore: Colore;
      readonly allora: Programma;
      readonly altrimenti: Programma;
    };

/** Un programma è un albero immutabile: ogni modifica produce un nuovo albero. */
export type Programma = readonly Blocco[];

export type NomeRamo = 'corpo' | 'allora' | 'altrimenti';

export const MAX_VOLTE = 9;
export const MAX_PROFONDITA = 8;
export const MAX_BLOCCHI = 120;

export function ramiDi(b: Blocco): { nome: NomeRamo; lista: Programma }[] {
  switch (b.tipo) {
    case 'ripeti':
    case 'finoAlPorto':
      return [{ nome: 'corpo', lista: b.corpo }];
    case 'se':
      return [{ nome: 'allora', lista: b.allora }];
    case 'seAltrimenti':
      return [{ nome: 'allora', lista: b.allora }, { nome: 'altrimenti', lista: b.altrimenti }];
    default:
      return [];
  }
}

export const eContenitore = (t: TipoBlocco): boolean =>
  t === 'ripeti' || t === 'finoAlPorto' || t === 'se' || t === 'seAltrimenti';

/** Ogni blocco presente costa uno, una volta sola, qualunque sia il numero di giri. */
export function contaBlocchi(p: Programma): number {
  let n = 0;
  for (const b of p) {
    n += 1;
    for (const r of ramiDi(b)) n += contaBlocchi(r.lista);
  }
  return n;
}

export function* visita(p: Programma): Generator<Blocco> {
  for (const b of p) {
    yield b;
    for (const r of ramiDi(b)) yield* visita(r.lista);
  }
}

/** Il numero di ogni blocco, in ordine di lettura: prima il contenitore, poi ciò che contiene. */
export function numeri(p: Programma): ReadonlyMap<string, number> {
  return new Map([...visita(p)].map((b, i) => [b.id, i + 1]));
}

export function profondita(p: Programma): number {
  let max = 0;
  for (const b of p) for (const r of ramiDi(b)) max = Math.max(max, 1 + profondita(r.lista));
  return max;
}

export function trovaBlocco(p: Programma, id: string): Blocco | null {
  for (const b of visita(p)) if (b.id === id) return b;
  return null;
}

/** Forma canonica senza identificativi: due programmi uguali per il giocatore danno la stessa stringa. */
export function impronta(p: Programma): string {
  return p
    .map((b) => {
      const parametro = b.tipo === 'ripeti' ? b.volte : 'colore' in b ? b.colore : '';
      const rami = ramiDi(b).map((r) => `[${impronta(r.lista)}]`).join('');
      return `${b.tipo}${parametro}${rami}`;
    })
    .join(' ');
}

export class ErroreFormato extends Error {}

/**
 * Legge un programma da dati esterni. Accetta le bozze incomplete (corpi vuoti),
 * rifiuta ciò che l'editor non potrebbe mai produrre.
 */
export function leggiProgramma(dato: unknown, ammessi: readonly TipoBlocco[] = TIPI_BLOCCO): Programma {
  const visti = new Set<string>();
  let totale = 0;
  const lista = (d: unknown, livello: number): Programma => {
    if (!Array.isArray(d)) throw new ErroreFormato('Un elenco di blocchi non è leggibile.');
    if (livello > MAX_PROFONDITA) throw new ErroreFormato('Il programma ha troppi blocchi uno dentro l’altro.');
    return d.map((v) => blocco(v, livello));
  };
  const blocco = (d: unknown, livello: number): Blocco => {
    if (typeof d !== 'object' || d === null) throw new ErroreFormato('Un blocco non è leggibile.');
    const v = d as Record<string, unknown>;
    if (++totale > MAX_BLOCCHI) throw new ErroreFormato('Il programma ha troppi blocchi.');
    const id = v.id;
    if (typeof id !== 'string' || !/^b[0-9]{1,6}$/.test(id) || visti.has(id)) {
      throw new ErroreFormato('Un blocco ha un identificativo non valido.');
    }
    visti.add(id);
    const tipo = v.tipo as TipoBlocco;
    if (!TIPI_BLOCCO.includes(tipo)) throw new ErroreFormato('Un blocco è di tipo sconosciuto.');
    if (!ammessi.includes(tipo)) throw new ErroreFormato('Un blocco non è disponibile in quella missione.');
    switch (tipo) {
      case 'ripeti': {
        const volte = v.volte;
        if (typeof volte !== 'number' || !Number.isInteger(volte) || volte < 1 || volte > MAX_VOLTE) {
          throw new ErroreFormato('Un blocco Ripeti ha un numero di volte non valido.');
        }
        return { id, tipo, volte, corpo: lista(v.corpo, livello + 1) };
      }
      case 'finoAlPorto':
        return { id, tipo, corpo: lista(v.corpo, livello + 1) };
      case 'se':
        return { id, tipo, colore: colore(v.colore), allora: lista(v.allora, livello + 1) };
      case 'seAltrimenti':
        return {
          id, tipo, colore: colore(v.colore),
          allora: lista(v.allora, livello + 1),
          altrimenti: lista(v.altrimenti, livello + 1),
        };
      default:
        return { id, tipo };
    }
  };
  const colore = (c: unknown): Colore => {
    if (!COLORI.includes(c as Colore)) throw new ErroreFormato('Un blocco Se ha un colore non valido.');
    return c as Colore;
  };
  return lista(dato, 0);
}
