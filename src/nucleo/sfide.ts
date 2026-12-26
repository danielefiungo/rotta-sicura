import type { Evento, Traccia } from './interprete.ts';
import type { Programma, TipoBlocco } from './programma.ts';
import { ramiDi, trovaBlocco, visita } from './programma.ts';

/** Sfida 🏆 di una missione, verificabile dalla traccia o dal programma. */
export type Sfida =
  /** Somma degli avanzamenti su tutte le mappe entro il massimo. */
  | { readonly tipo: 'avanzamenti'; readonly massimo: number }
  /** Un ciclo ha girato dentro un altro ciclo. */
  | { readonly tipo: 'cicliAnnidati' }
  /** Il programma contiene al massimo un certo numero di blocchi di quel tipo, e almeno uno. */
  | { readonly tipo: 'alMassimo'; readonly blocco: TipoBlocco; readonly quanti: number }
  /** Quel tipo di blocco non compare. */
  | { readonly tipo: 'senza'; readonly blocchi: readonly TipoBlocco[] }
  /** Quel tipo di blocco è stato eseguito. */
  | { readonly tipo: 'usa'; readonly blocco: TipoBlocco }
  /** Lo stesso blocco condizione ha dato vero e falso nella stessa prova. */
  | { readonly tipo: 'veroEFalso' }
  /** Lo stesso Se/altrimenti ha percorso entrambi i rami, eventualmente dentro Ripeti fino al porto. */
  | { readonly tipo: 'entrambiRami'; readonly dentroFinoAlPorto?: boolean }
  /** Ogni svolta sta dentro un ramo di una condizione. */
  | { readonly tipo: 'svolteSoloNeiRami' };

export function sfidaSuperata(s: Sfida, p: Programma, tracce: readonly Traccia[]): boolean {
  const eventi: Evento[] = tracce.flatMap((t) => [...t.eventi]);
  switch (s.tipo) {
    case 'avanzamenti':
      return tracce.reduce((n, t) => n + (t.eventi.at(-1)?.stato.avanzamenti ?? 0), 0) <= s.massimo;
    case 'cicliAnnidati':
      return eventi.some((e) => e.giri.length >= 2);
    case 'alMassimo': {
      const n = [...visita(p)].filter((b) => b.tipo === s.blocco).length;
      return n >= 1 && n <= s.quanti;
    }
    case 'senza':
      return ![...visita(p)].some((b) => s.blocchi.includes(b.tipo));
    case 'usa':
      return eventi.some((e) => trovaBlocco(p, e.blocco)?.tipo === s.blocco);
    case 'veroEFalso':
      return conEntrambeLeLetture(eventi).length > 0;
    case 'entrambiRami':
      return conEntrambeLeLetture(
        s.dentroFinoAlPorto
          ? eventi.filter((e) => e.giri.some((g) => trovaBlocco(p, g.blocco)?.tipo === 'finoAlPorto'))
          : eventi,
      ).some((id) => trovaBlocco(p, id)?.tipo === 'seAltrimenti');
    case 'svolteSoloNeiRami':
      return contaSvolte(p, false) === 0;
  }
}

function conEntrambeLeLetture(eventi: readonly Evento[]): string[] {
  const visti = new Map<string, Set<boolean>>();
  for (const e of eventi) {
    if (!e.lettura) continue;
    const s = visti.get(e.blocco) ?? new Set();
    s.add(e.lettura.vera);
    visti.set(e.blocco, s);
  }
  return [...visti].filter(([, s]) => s.size === 2).map(([id]) => id);
}

function contaSvolte(p: Programma, inRamo: boolean): number {
  let n = 0;
  for (const b of p) {
    if ((b.tipo === 'destra' || b.tipo === 'sinistra') && !inRamo) n++;
    for (const r of ramiDi(b)) n += contaSvolte(r.lista, inRamo || r.nome !== 'corpo');
  }
  return n;
}
