import type { Mappa } from '../nucleo/tipi.ts';
import type { Voce } from './costruttore.ts';
import { SOMMERGIBILE, boa, disegna } from './costruttore.ts';

/* Ogni mappa è un disegno: la prima riga è il nord. Legenda dei simboli in costruttore.ts. */

const m00 = disegna({
  id: 'm00-a',
  righe: [
    '. . P .',
    '. . . .',
    '> . B .',
    '. . . .',
  ],
  voci: { B: boa('blu-1', 'blu') },
});

const m01 = disegna({
  id: 'm01-a',
  righe: [
    '. . . . # . .',
    '. # # B . . #',
    '. . . . . P #',
    '# . . . . . .',
    '. > . . S ! .',
    '. . # . ! . .',
  ],
  voci: { B: boa('blu-1', 'blu') },
});

const m02 = disegna({
  id: 'm02-a',
  righe: [
    '. . . . . #',
    '. B # P . .',
    '. . # . . .',
    '. ^ . G . .',
    '. . . . . .',
  ],
  voci: { B: boa('blu-1', 'blu'), G: boa('gialla-1', 'gialla') },
});

const m03 = disegna({
  id: 'm03-a',
  righe: [
    '# . . . . . #',
    '. B . . C . .',
    '. . ! ! . . .',
    '. . S ! . . #',
    '. ^ P . D . .',
    '. . . . . . .',
  ],
  voci: { B: boa('blu-1', 'blu'), C: boa('blu-2', 'blu'), D: boa('blu-3', 'blu') },
});

const m04 = disegna({
  id: 'm04-a',
  sequenza: ['blu', 'gialla'],
  righe: [
    '. . . # . . .',
    '. B . # . P .',
    '. . . . . . .',
    '# . . . . . .',
    '> . . G . . .',
    '. . . . . # #',
  ],
  voci: { B: boa('blu-1', 'blu'), G: boa('gialla-1', 'gialla') },
});

const m05 = disegna({
  id: 'm05-a',
  sequenza: ['blu', 'gialla', 'blu'],
  righe: [
    '# . . . . . .',
    '. . . . G . .',
    '. . B . # . .',
    '. . . . . . C',
    '^ . . . P . #',
  ],
  voci: { B: boa('blu-1', 'blu'), G: boa('gialla-1', 'gialla'), C: boa('blu-2', 'blu') },
});

const m06 = disegna({
  id: 'm06-a',
  sequenza: ['blu', 'gialla', 'blu', 'rossa'],
  righe: [
    '. . . . . # . P',
    '. # . . . . # .',
    '. . . . . # . R',
    '. . . . # . C #',
    '. . . # . G # .',
    '> . . . B # . .',
    '. # . . . . . .',
  ],
  voci: { B: boa('blu-1', 'blu'), G: boa('gialla-1', 'gialla'), C: boa('blu-2', 'blu'), R: boa('rossa-1', 'rossa') },
});

const m07 = disegna({
  id: 'm07-a',
  righe: [
    '. K . # . B .',
    '. . . # . . .',
    '> . . X . . .',
    '. . . # . . #',
    '. # . # . P .',
  ],
  voci: {
    K: boa('gialla-1', 'gialla', { tipo: 'chiave', barriera: 'chiusa-1' }),
    X: { tipo: 'barriera', id: 'chiusa-1' },
    B: boa('blu-1', 'blu'),
  },
});

const m08 = disegna({
  id: 'm08-a',
  righe: [
    '. . . ! ! ! . .',
    '. # . ! ! ! . B',
    '. . V ! ! ! . .',
    '. . . ! S ! . .',
    '> . . ! ! ! # .',
    '. . # ! ! ! . P',
  ],
  voci: { V: boa('verde-1', 'verde', { tipo: 'scudo', sommergibile: SOMMERGIBILE }), B: boa('blu-1', 'blu') },
});

const m09 = disegna({
  id: 'm09-a',
  righe: [
    '. . . # . . .',
    'B . ! ! . . #',
    '. V R ! S . .',
    '. . . # . . .',
    '. ^ . # . . P',
    '# . . # # . .',
  ],
  voci: {
    B: boa('blu-1', 'blu'),
    V: boa('verde-1', 'verde', { tipo: 'scudo', sommergibile: SOMMERGIBILE }),
    R: boa('rossa-1', 'rossa', { tipo: 'allarme', sommergibile: SOMMERGIBILE }),
  },
});

const m10 = disegna({
  id: 'm10-a',
  righe: [
    'v . . . . . . . .',
    '. . d . . . . . c',
    '. . . . # # . . .',
    '. . . . . # . . .',
    '. . e . . . P . .',
    '. . . . . . . . .',
    'a . . . . . . . b',
  ],
  voci: {
    a: boa('blu-1', 'blu'), b: boa('gialla-1', 'gialla'), c: boa('blu-2', 'blu'),
    d: boa('gialla-2', 'gialla'), e: boa('blu-3', 'blu'),
  },
});

const BG: Record<string, Voce> = { B: boa('blu-1', 'blu'), G: boa('gialla-1', 'gialla') };

const m11a = disegna({
  id: 'm11-a', nome: 'Mappa A', voci: BG,
  righe: [
    '# # # # # # #',
    '# # # # # # #',
    '# # # # # # #',
    '# B . G . P #',
    '# . # # # # #',
    '# ^ # # # # #',
    '# # # # # # #',
  ],
});
const m11b = disegna({
  id: 'm11-b', nome: 'Mappa B', voci: BG,
  righe: [
    '# # # # # # #',
    '# B . P # # #',
    '# . # # # # #',
    '# G # # # # #',
    '# . # # # # #',
    '# ^ # # # # #',
    '# # # # # # #',
  ],
});
const m12a = disegna({
  id: 'm12-a', nome: 'Mappa A', voci: BG,
  righe: [
    '# # # # # # #',
    '# # # # # P #',
    '# # # # # . #',
    '# # # B . G #',
    '# # # . # # #',
    '# # # ^ # # #',
    '# # # # # # #',
  ],
});
const m12b = disegna({
  id: 'm12-b', nome: 'Mappa B', voci: BG,
  righe: [
    '# # # # # # #',
    '# P # # # # #',
    '# . # # # # #',
    '# B . G # # #',
    '# # # . # # #',
    '# # # ^ # # #',
    '# # # # # # #',
  ],
});

const m13 = disegna({
  id: 'm13-a',
  righe: [
    '. . # . . .',
    'B . # . . P',
    '. . e . . .',
    '# n # # # #',
    '> . . . V .',
    '. . . . . #',
  ],
  voci: {
    B: boa('blu-1', 'blu'),
    V: boa('viola-1', 'viola', { tipo: 'inversione', correnti: ['corrente-1', 'corrente-2'] }),
    n: { tipo: 'corrente', id: 'corrente-1', verso: 2 },
    e: { tipo: 'corrente', id: 'corrente-2', verso: 3 },
  },
});

const blu = (n: number): Voce => boa(`blu-${n}`, 'blu');

const m14a = disegna({
  id: 'm14-a', nome: 'Mappa A',
  righe: [
    'a . . . b',
    '. . . . .',
    '. . . . .',
    '. . . . .',
    '^ . . . P',
  ],
  voci: { a: blu(1), b: blu(2) },
});
const m14b = disegna({
  id: 'm14-b', nome: 'Mappa B',
  righe: [
    'a . . . . . . . b',
    '. . . . . . . . .',
    '. . e . . . f . .',
    '. . . . . . . . .',
    '. . . . i P . . .',
    '. . . . . . . . .',
    '. . . . h . g . .',
    '. . . . . . . . .',
    '^ . d . . . . . c',
  ],
  voci: { a: blu(1), b: blu(2), c: blu(3), d: blu(4), e: blu(5), f: blu(6), g: blu(7), h: blu(8), i: blu(9) },
});

const m15 = disegna({
  id: 'm15-a',
  righe: [
    '. . . . . . . . #',
    '. . b . r . . c .',
    '. . . . . # . . .',
    '# . . . e . . d .',
    '. . . . . . . . .',
    '> . a . f . . . P',
    '. . . # . . . . .',
  ],
  voci: {
    a: boa('gialla-1', 'gialla'), b: boa('blu-1', 'blu'), r: boa('rossa-1', 'rossa'), c: boa('blu-2', 'blu'),
    d: boa('blu-3', 'blu'), e: boa('gialla-2', 'gialla'), f: boa('gialla-3', 'gialla'),
  },
});

const m16a = disegna({
  id: 'm16-a', nome: 'Arcipelago A',
  righe: [
    '. . . . . . . .',
    '. # # . . . # .',
    '. # . . . . . .',
    '. . . B . . P .',
    '. . . . . # . .',
    '. . . . . # # .',
    '. > . G . . . .',
    '. . . . . . . .',
  ],
  voci: BG,
});
const m16b = disegna({
  id: 'm16-b', nome: 'Arcipelago B',
  righe: [
    '. . . . . . . .',
    '. . P . . G . .',
    '. . . . . . . .',
    '. . # # . . . #',
    '. B . . . H . .',
    '. . . . . . . .',
    '. ^ . . # . . .',
    '. . . . # # . .',
  ],
  voci: { B: boa('blu-1', 'blu'), G: boa('gialla-1', 'gialla'), H: boa('gialla-2', 'gialla') },
});
const m16c = disegna({
  id: 'm16-c', nome: 'Arcipelago C',
  righe: [
    '. . . . . . . .',
    '. v . . . # . .',
    '. G . . . B . .',
    '. . . # . . . .',
    '. . H . . C . .',
    '# . . . . . # .',
    '. . P . . . # .',
    '. . . . . . . .',
  ],
  voci: {
    G: boa('gialla-1', 'gialla'), B: boa('blu-1', 'blu'), C: boa('blu-2', 'blu'), H: boa('gialla-2', 'gialla'),
  },
});

export const MAPPE = {
  m00: [m00], m01: [m01], m02: [m02], m03: [m03], m04: [m04], m05: [m05], m06: [m06], m07: [m07],
  m08: [m08], m09: [m09], m10: [m10], m11: [m11a, m11b], m12: [m12a, m12b], m13: [m13],
  m14: [m14a, m14b], m15: [m15], m16: [m16a, m16b, m16c],
} as const satisfies Record<string, readonly Mappa[]>;
