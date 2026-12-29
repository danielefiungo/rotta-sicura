import type { NomeIcona } from '../grafica/icone.ts';
import { boaSvg } from '../grafica/icone.ts';
import type { Blocco, Programma, TipoBlocco } from '../nucleo/programma.ts';
import { MAX_VOLTE, numeri, ramiDi } from '../nucleo/programma.ts';
import type { Colore } from '../nucleo/tipi.ts';
import { h, icona, svg } from './dom.ts';

export type Famiglia = 'movimento' | 'svolta' | 'ciclo' | 'decisione';
export const FAMIGLIA: Readonly<Record<TipoBlocco, Famiglia>> = {
  avanza: 'movimento', cerca: 'movimento', sinistra: 'svolta', destra: 'svolta',
  ripeti: 'ciclo', finoAlPorto: 'ciclo', se: 'decisione', seAltrimenti: 'decisione',
};
export const ICONA_BLOCCO: Readonly<Record<TipoBlocco, NomeIcona>> = {
  avanza: 'avanza', sinistra: 'sinistra', destra: 'destra', ripeti: 'ripeti', cerca: 'cerca', se: 'se', seAltrimenti: 'se', finoAlPorto: 'finoAlPorto',
};
const NOMI_PALETTE: Readonly<Record<TipoBlocco, string>> = {
  avanza: 'Avanza', sinistra: 'Gira a sinistra', destra: 'Gira a destra', ripeti: 'Ripeti … volte', cerca: 'Avanza fino a boa o porto',
  se: 'Se la boa è\u00a0…', seAltrimenti: 'Se … Altrimenti', finoAlPorto: 'Ripeti fino al porto',
};
export const nomePalette = (t: TipoBlocco): string => NOMI_PALETTE[t];
/** La parola che sta dentro un tassello. Il nome intero compare toccandolo. */
const PAROLE: Readonly<Record<TipoBlocco, string>> = {
  avanza: 'Avanza', sinistra: 'Sinistra', destra: 'Destra', cerca: 'Fino a boa', ripeti: 'Ripeti', finoAlPorto: 'Al porto', se: 'Se', seAltrimenti: 'Se',
};

const segno = (n: NomeIcona, classe = ''): Node => icona(n, classe) as unknown as Node;
const dati = (b: Blocco, n?: number): Record<string, string> => ({ blocco: b.id, ...(n ? { numero: String(n) } : {}) });
const ordine = (da: number, a = da): Node => h('span.ordine', { 'aria-hidden': 'true' }, a > da ? `${da}–${a}` : String(da));
export const segnoBoa = (c: Colore, classe = ''): Node => svg(boaSvg(c, classe));

/** Mosse uguali di fila: nel foglio stanno in una pila sola. */
export interface Tratto { readonly da: number; readonly blocchi: Programma }
export function tratti(p: Programma): Tratto[] {
  const fila: { da: number; blocchi: Blocco[] }[] = [];
  p.forEach((b, i) => {
    const t = fila.at(-1);
    if (t && t.blocchi[0]!.tipo === b.tipo && !ramiDi(b).length) t.blocchi.push(b);
    else fila.push({ da: i, blocchi: [b] });
  });
  return fila;
}

/* ------------------------------------------------------------- forme chiuse */

/** Una mossa: numero, icona e parola. */
export const tassello = (b: Blocco, n: number): HTMLElement =>
  h(`div.blocco.tassello.${FAMIGLIA[b.tipo]}`, { dati: dati(b, n) }, ordine(n), h('span.segni', null, segno(ICONA_BLOCCO[b.tipo])), h('span.parola-mossa', null, PAROLE[b.tipo]));

/** Più mosse uguali impilate: ogni icona è un blocco, che costa come gli altri. */
export const pila = (p: Programma, n: number): HTMLElement =>
  h(`div.tassello.pila.${FAMIGLIA[p[0]!.tipo]}`, null, ordine(n, n + p.length - 1), segno('giu', 'freccia'), h('span.segni', null, p.map(figurina)), h('span.parola-mossa', null, PAROLE[p[0]!.tipo]));

/** Un blocco ridotto alla sua icona. Un contenitore dentro un altro diventa una targhetta con le sue icone. */
function figurina(b: Blocco): HTMLElement {
  if (!ramiDi(b).length) return h(`span.figurina.${FAMIGLIA[b.tipo]}`, { dati: dati(b) }, segno(ICONA_BLOCCO[b.tipo]));
  const nome = b.tipo === 'ripeti' ? `${b.volte}×` : 'colore' in b ? segnoBoa(b.colore) : segno('finoAlPorto');
  return h(`span.figurina.annidata.${FAMIGLIA[b.tipo]}`, { dati: dati(b) }, h('span.dicitura', null, nome), ...strisce(b, '/'));
}

const strisce = (b: Blocco, oppure: string): HTMLElement[] => ramiDi(b).flatMap((r, i) => [
  ...(i > 0 ? [h('span.oppure', null, oppure)] : []),
  h('span.striscia', null, r.lista.length ? r.lista.map(figurina) : h('span.niente', null, 'vuoto')),
]);

/** Un contenitore chiuso: che cosa fa e le icone di ciò che ha dentro. */
export const chiuso = (b: Blocco, n: number): HTMLElement =>
  h(`div.blocco.chiuso.${FAMIGLIA[b.tipo]}`, { dati: dati(b, n) },
    h('span.capo', null, ordine(n), h('span.titolo-capo', null, segno(ICONA_BLOCCO[b.tipo]), h('span.dicitura', null,
      b.tipo === 'ripeti' ? [h('span.esteso', null, 'Ripeti'), `${b.volte}×`] : 'colore' in b ? ['Se', segnoBoa(b.colore)] : h('span.esteso', null, 'Fino al porto')))),
    ...strisce(b, 'altrimenti'), segno('giu', 'freccia'));

/* ------------------------------------------------------------- forma aperta */

/** Un contenitore aperto: testata a tutta larghezza e, sotto, i suoi rami. */
export const aperto = (b: Blocco, n: number, testa: readonly Node[], rami: readonly HTMLElement[]): HTMLElement =>
  h(`div.blocco.contenitore.${FAMIGLIA[b.tipo]}`, { dati: dati(b, n) },
    h('div.testa', null, ordine(n), ...testa),
    rami.flatMap((r, i) => [...(i > 0 ? [h('div.altrimenti', null, 'Altrimenti')] : []), h('div.ramo', null, r)]));

/** Parametri modificabili. Se mancano, il blocco viene disegnato in sola lettura. */
export interface Modifiche {
  volte(id: string, n: number): void;
  colore(id: string, c: Colore): void;
  readonly colori: readonly Colore[];
}

/** Testata di un contenitore aperto: icona, nome e parametri. */
export function testata(b: Blocco, m: Modifiche | null): Node[] {
  const icon = segno(ICONA_BLOCCO[b.tipo]);
  const nome = (t: string, coda = false): Node => h(`span.nome${coda ? '.coda' : ''}`, null, t);
  const dicitura = (...x: Node[]): Node => h('span.dicitura', null, x);
  switch (b.tipo) {
    case 'ripeti': {
      const n = h('output.volte', null, String(b.volte));
      const volte = nome(b.volte === 1 ? 'volta' : 'volte', true);
      if (!m) return [icon, dicitura(nome('Ripeti'), n, volte)];
      const tasto = (delta: 1 | -1): Node => h('button.passo-volte', {
        type: 'button', 'aria-label': delta > 0 ? 'Una volta in più' : 'Una volta in meno',
        disabled: b.volte + delta < 1 || b.volte + delta > MAX_VOLTE, dati: { fuoco: `${b.id}:${delta}` },
        onclick: (e: Event) => { e.stopPropagation(); m.volte(b.id, b.volte + delta); },
      }, segno(delta > 0 ? 'piu' : 'meno'));
      return [icon, dicitura(nome('Ripeti'), h('span.contatore', null, tasto(-1), n, tasto(1)), volte)];
    }
    case 'se':
    case 'seAltrimenti': {
      const contenuto = [segnoBoa(b.colore), h('span', null, b.colore)];
      if (!m) return [icon, dicitura(nome('Se la boa è'), h('span.colore', null, ...contenuto))];
      const prossimo = m.colori[(m.colori.indexOf(b.colore) + 1) % m.colori.length]!;
      return [icon, dicitura(nome('Se la boa è'), h('button.colore', {
        type: 'button', 'aria-label': `Colore ${b.colore}. Tocca per passare a ${prossimo}`, dati: { fuoco: `${b.id}:colore` },
        disabled: m.colori.length < 2, onclick: (e: Event) => { e.stopPropagation(); m.colore(b.id, prossimo); },
      }, ...contenuto, segno('ripristina', 'cambia')))];
    }
    default:
      return [icon, dicitura(nome(NOMI_PALETTE[b.tipo]))];
  }
}

/** Programma in sola lettura, per esempi e soluzioni salvate: tutto aperto. */
export function programmaFermo(p: Programma): HTMLElement {
  const n = numeri(p);
  const lista = (l: Programma): HTMLElement => h('div.lista', null, l.map((b) => {
    const rami = ramiDi(b);
    return h(`div.posto${rami.length ? '.steso' : ''}`, null,
      rami.length ? aperto(b, n.get(b.id)!, testata(b, null), rami.map((r) => lista(r.lista))) : tassello(b, n.get(b.id)!));
  }));
  return h('div.fermo', null, lista(p));
}
