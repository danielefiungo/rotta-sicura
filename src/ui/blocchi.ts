import type { NomeIcona } from '../grafica/icone.ts';
import { boaSvg } from '../grafica/icone.ts';
import type { Blocco, Programma, TipoBlocco } from '../nucleo/programma.ts';
import { MAX_VOLTE, ramiDi } from '../nucleo/programma.ts';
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

export const segnoBoa = (c: Colore, classe = ''): Node => svg(boaSvg(c, classe));

/** Parametri modificabili. Se mancano, il blocco viene disegnato in sola lettura. */
export interface Modifiche {
  volte(id: string, n: number): void;
  colore(id: string, c: Colore): void;
  readonly colori: readonly Colore[];
}

/** Contenuto della testata: icona, nome e parametri. */
export function testata(b: Blocco, m: Modifiche | null): Node[] {
  const icon = icona(ICONA_BLOCCO[b.tipo]) as unknown as Node;
  const nome = (t: string): Node => h('span.nome', null, t);
  switch (b.tipo) {
    case 'ripeti': {
      const n = h('output.volte', null, String(b.volte));
      if (!m) return [icon, nome('Ripeti'), n, nome(b.volte === 1 ? 'volta' : 'volte')];
      const tasto = (delta: 1 | -1): Node => h('button.passo-volte', {
        type: 'button', 'aria-label': delta > 0 ? 'Una volta in più' : 'Una volta in meno',
        disabled: b.volte + delta < 1 || b.volte + delta > MAX_VOLTE, dati: { fuoco: `${b.id}:${delta}` },
        onclick: (e: Event) => { e.stopPropagation(); m.volte(b.id, b.volte + delta); },
      }, icona(delta > 0 ? 'piu' : 'meno') as unknown as Node);
      return [icon, nome('Ripeti'), h('span.contatore', null, tasto(-1), n, tasto(1)), nome(b.volte === 1 ? 'volta' : 'volte')];
    }
    case 'se':
    case 'seAltrimenti': {
      const contenuto = [segnoBoa(b.colore), h('span', null, b.colore)];
      if (!m) return [icon, nome('Se la boa è'), h('span.colore', null, ...contenuto)];
      const prossimo = m.colori[(m.colori.indexOf(b.colore) + 1) % m.colori.length]!;
      return [icon, nome('Se la boa è'), h('button.colore', {
        type: 'button', 'aria-label': `Colore ${b.colore}. Tocca per passare a ${prossimo}`, dati: { fuoco: `${b.id}:colore` },
        disabled: m.colori.length < 2, onclick: (e: Event) => { e.stopPropagation(); m.colore(b.id, prossimo); },
      }, ...contenuto, icona('ripristina', 'cambia') as unknown as Node)];
    }
    default:
      return [icon, nome(NOMI_PALETTE[b.tipo])];
  }
}

/** Programma in sola lettura, per esempi, soluzioni salvate e prove. */
export function programmaFermo(p: Programma): HTMLElement {
  const lista = (l: Programma): HTMLElement => h('div.lista', null, l.map((b) => {
    const rami = ramiDi(b);
    return h(`div.blocco.${FAMIGLIA[b.tipo]}${rami.length ? '.contenitore' : ''}`, { dati: { blocco: b.id } },
      h('div.testa', null, ...testata(b, null)),
      rami.map((r, i) => [i > 0 ? h('div.altrimenti', null, 'Altrimenti') : null, h('div.ramo', null, lista(r.lista))]).flat(),
      rami.length ? h('div.piede') : null);
  }));
  const e = lista(p);
  e.classList.add('fermo');
  return e;
}
