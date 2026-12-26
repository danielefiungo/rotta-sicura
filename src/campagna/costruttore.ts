import type { Barriera, Boa, Cella, Colore, Corrente, Direzione, EffettoBoa, Mappa, Obiettivo, Sommergibile } from '../nucleo/tipi.ts';

/**
 * Le mappe si scrivono come disegni: la prima riga è il nord. Un simbolo per cella.
 *
 *   .  mare libero     #  isola
 *   ^ > v <  partenza con la prua      P  molo
 *   S  sommergibile dentro la propria zona      !  altra cella sorvegliata
 *   U  sommergibile su una cella sicura
 *   altre lettere: oggetti descritti in `voci`
 */
export type Voce =
  | { readonly tipo: 'boa'; readonly id: string; readonly colore: Colore; readonly tappa?: boolean; readonly effetto?: EffettoBoa }
  | { readonly tipo: 'barriera'; readonly id: string }
  | { readonly tipo: 'corrente'; readonly id: string; readonly verso: Direzione };

export interface Disegno {
  readonly id: string;
  readonly nome?: string;
  readonly righe: readonly string[];
  readonly voci: Readonly<Record<string, Voce>>;
  readonly sequenza?: readonly Colore[];
}

const PRUE: Readonly<Record<string, Direzione>> = { '^': 0, '>': 1, v: 2, '<': 3 };
export const SOMMERGIBILE = 'sub';

export function disegna(d: Disegno): Mappa {
  const altezza = d.righe.length;
  const larghezza = d.righe[0]!.replaceAll(' ', '').length;
  const isole: Cella[] = [];
  const boe: Boa[] = [];
  const barriere: Barriera[] = [];
  const correnti: Corrente[] = [];
  const zona: Cella[] = [];
  let sub: Cella | null = null;
  let partenza: Mappa['partenza'] | null = null;
  let molo: Cella | null = null;

  d.righe.forEach((riga, i) => {
    const y = altezza - 1 - i;
    const simboli = [...riga.replaceAll(' ', '')];
    if (simboli.length !== larghezza) throw new Error(`${d.id}: la riga y=${y} non è lunga ${larghezza}`);
    simboli.forEach((s, x) => {
      const c = { x, y };
      if (s === '.') return;
      if (s === '#') isole.push(c);
      else if (s in PRUE) partenza = { ...c, prua: PRUE[s]! };
      else if (s === 'P') molo = c;
      else if (s === '!') zona.push(c);
      else if (s === 'S') { sub = c; zona.push(c); }
      else if (s === 'U') sub = c;
      else {
        const v = d.voci[s];
        if (!v) throw new Error(`${d.id}: simbolo sconosciuto ${s}`);
        if (v.tipo === 'boa') boe.push({ ...c, id: v.id, colore: v.colore, tappa: v.tappa ?? true, ...(v.effetto ? { effetto: v.effetto } : {}) });
        else if (v.tipo === 'barriera') barriere.push({ ...c, id: v.id });
        else correnti.push({ ...c, id: v.id, verso: v.verso });
      }
    });
  });
  if (!partenza || !molo) throw new Error(`${d.id}: mancano partenza o molo`);
  const sommergibili: Sommergibile[] = sub ? [{ ...(sub as Cella), id: SOMMERGIBILE, zona }] : [];
  const obiettivo: Obiettivo = d.sequenza ? { tipo: 'sequenza', colori: d.sequenza } : { tipo: 'libero' };
  return { id: d.id, nome: d.nome ?? '', larghezza, altezza, partenza, molo, isole, boe, barriere, sommergibili, correnti, obiettivo };
}

export const boa = (id: string, colore: Colore, effetto?: EffettoBoa, tappa = !effetto): Voce =>
  ({ tipo: 'boa', id, colore, tappa, ...(effetto ? { effetto } : {}) });
