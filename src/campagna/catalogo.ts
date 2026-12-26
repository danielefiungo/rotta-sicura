import type { Blocco, Programma, TipoBlocco } from '../nucleo/programma.ts';
import type { Sfida } from '../nucleo/sfide.ts';
import type { Colore, Mappa } from '../nucleo/tipi.ts';
import { boa, disegna } from './costruttore.ts';
import { MAPPE } from './mappe.ts';

export type IdArcipelago = 'scuola' | 'baia' | 'chiuse' | 'segnali' | 'aperto';

export interface Arcipelago {
  readonly id: IdArcipelago;
  readonly nome: string;
  readonly descrizione: string;
}

export const ARCIPELAGHI: readonly Arcipelago[] = [
  { id: 'baia', nome: 'Baia dei principianti', descrizione: 'Acqua chiara, palme e spiagge. Qui si impara a tenere la rotta.' },
  { id: 'chiuse', nome: 'Isole delle chiuse', descrizione: 'Pini, scogli e fari. Alcuni passaggi vanno aperti.' },
  { id: 'segnali', nome: 'Arcipelago dei segnali', descrizione: 'Vulcani e stazioni radio. Le boe dicono che cosa fare.' },
  { id: 'aperto', nome: 'Mare aperto', descrizione: 'Isole lontane e correnti. Serve una regola che valga ovunque.' },
];

/** Esempio illustrato: una piccola mappa diversa dalla missione, con un programma che la percorre. */
export interface Esempio {
  readonly mappa: Mappa;
  readonly programma: Programma;
  readonly didascalia: string;
}

export interface Missione {
  readonly id: string;
  readonly numero: number;
  readonly titolo: string;
  readonly arcipelago: IdArcipelago;
  readonly mappe: readonly Mappa[];
  readonly blocchi: readonly TipoBlocco[];
  /** Colori selezionabili nelle condizioni: solo quelli presenti sulle mappe. */
  readonly colori: readonly Colore[];
  readonly compito: string;
  readonly novita: string;
  readonly esempio: Esempio;
  readonly indizi: readonly [string, string, string];
  readonly limiteBlocchi?: number;
  /** Soglia ⭐, in blocchi. */
  readonly soglia: number;
  readonly sfida: { readonly regola: Sfida; readonly testo: string };
}

/* ---------------------------------------------------------------- esempi */

let contatore = 0;
const id = (): string => `b${++contatore}`;
const semplice = (tipo: 'avanza' | 'sinistra' | 'destra' | 'cerca'): Blocco => ({ id: id(), tipo });
const A = (n = 1): Blocco[] => Array.from({ length: n }, () => semplice('avanza'));
const S = (): Blocco => semplice('sinistra');
const D = (): Blocco => semplice('destra');
const C = (): Blocco => semplice('cerca');
const ripeti = (volte: number, ...corpo: Blocco[]): Blocco => ({ id: id(), tipo: 'ripeti', volte, corpo });
const fino = (...corpo: Blocco[]): Blocco => ({ id: id(), tipo: 'finoAlPorto', corpo });
const se = (colore: Colore, ...allora: Blocco[]): Blocco => ({ id: id(), tipo: 'se', colore, allora });
const seAltrimenti = (colore: Colore, allora: Blocco[], altrimenti: Blocco[]): Blocco =>
  ({ id: id(), tipo: 'seAltrimenti', colore, allora, altrimenti });

const B = boa('blu-1', 'blu');
const G = boa('gialla-1', 'gialla');

const mini = (nome: string, righe: string[], voci: Parameters<typeof disegna>[0]['voci'] = { B, G }, sequenza?: Colore[]): Mappa =>
  disegna({ id: `esempio-${nome}`, righe, voci, ...(sequenza ? { sequenza } : {}) });

/* -------------------------------------------------------------- missioni */

const BASE: readonly TipoBlocco[] = ['avanza', 'sinistra', 'destra'];

/** Missione in cui ogni comando compare per la prima volta. */
export const SCOPERTA: Readonly<Record<TipoBlocco, number>> = {
  avanza: 0, sinistra: 0, destra: 0, ripeti: 3, cerca: 10, se: 11, seAltrimenti: 12, finoAlPorto: 14,
};

const blocchiPer = (n: number): TipoBlocco[] => [
  ...BASE,
  ...(['ripeti', 'cerca', 'se', 'seAltrimenti', 'finoAlPorto'] as const).filter((t) => SCOPERTA[t] <= n),
];

type Bozza = Omit<Missione, 'id' | 'numero' | 'mappe' | 'blocchi' | 'colori' | 'arcipelago'>;

function missione(numero: number, b: Bozza): Missione {
  const codice = `m${String(numero).padStart(2, '0')}` as keyof typeof MAPPE;
  const mappe: readonly Mappa[] = MAPPE[codice];
  const presenti = new Set(mappe.flatMap((m) => m.boe.map((x) => x.colore)));
  const ordine: Colore[] = ['blu', 'gialla', 'verde', 'rossa', 'viola'];
  const arcipelago: IdArcipelago =
    numero === 0 ? 'scuola' : numero <= 4 ? 'baia' : numero <= 8 ? 'chiuse' : numero <= 12 ? 'segnali' : 'aperto';
  return { ...b, id: codice, numero, mappe, blocchi: blocchiPer(numero), colori: ordine.filter((c) => presenti.has(c)), arcipelago };
}

export const MISSIONI: readonly Missione[] = [
  missione(0, {
    titolo: 'Scuola di bordo',
    compito: 'Passa dalla boa blu, poi attracca al molo.',
    novita: 'La barca segue i blocchi dall’alto verso il basso, uno alla volta.',
    esempio: {
      mappa: mini('00', ['. . . .', '> . . .', '. . B P']),
      programma: [...A(1), D()],
      didascalia: 'Avanza sposta la barca di una casella. Gira la fa ruotare sul posto.',
    },
    indizi: [
      'Guarda la punta arancione della barca. È la prua, e la barca va sempre da quella parte.',
      'La boa è dritta davanti a te. Conta le caselle.',
      'Dopo la boa il molo è più in alto. Da che parte deve guardare la prua?',
    ],
    soglia: 5,
    sfida: { regola: { tipo: 'avanzamenti', massimo: 4 }, testo: 'Arriva in 4 avanzamenti.' },
  }),
  missione(1, {
    titolo: 'La deviazione',
    compito: 'Tocca la boa blu per aprire il porto, poi attracca.',
    novita: 'Il porto è chiuso con un lucchetto. Si apre quando hai toccato tutte le boe con l’anello.',
    esempio: {
      mappa: mini('01', ['. B . .', '. . . .', '> . . P']),
      programma: [...A(1), S(), ...A(2)],
      didascalia: 'Appena la barca tocca la boa blu, il lucchetto sul molo si apre.',
    },
    indizi: [
      'Guarda il lucchetto sul porto. Che cosa potrebbe aprirlo?',
      'La boa blu è una casella più in alto del porto.',
      'Prova ad arrivare solo alla boa. Guarda cosa succede al lucchetto, poi pensa al ritorno verso il molo.',
    ],
    soglia: 13,
    sfida: { regola: { tipo: 'avanzamenti', massimo: 8 }, testo: 'Arriva in 8 avanzamenti.' },
  }),
  missione(2, {
    titolo: 'Due scali',
    compito: 'Tocca la boa blu e la boa gialla, nell’ordine che vuoi. Poi attracca.',
    novita: 'Le boe da toccare sono due e l’ordine lo scegli tu. Una strada può essere più corta dell’altra.',
    esempio: {
      mappa: mini('02', ['. . G .', '. . . .', '> B . P']),
      programma: [...A(2), S(), ...A(2)],
      didascalia: 'Qui la barca tocca prima la blu e poi la gialla. Andrebbe bene anche il contrario.',
    },
    indizi: [
      'Le due boe sembrano alla stessa distanza. E il molo, da quale boa si raggiunge meglio?',
      'L’isolotto sta proprio tra una delle boe e il molo.',
      'Conta le caselle dalla boa blu al molo, poi quelle dalla boa gialla al molo. Quale boa conviene lasciare per ultima?',
    ],
    soglia: 16,
    sfida: { regola: { tipo: 'avanzamenti', massimo: 8 }, testo: 'Scegli l’ordine migliore e arriva in 8 avanzamenti.' },
  }),
  missione(3, {
    titolo: 'Tre lati',
    compito: 'Tocca le tre boe blu girando intorno al sommergibile, poi attracca.',
    novita: 'Ripeti esegue più volte i blocchi che metti al suo interno.',
    esempio: {
      mappa: mini('03', ['. . . . .', '> . . . B', '. . . . P']),
      programma: [ripeti(4, ...A(1))],
      didascalia: 'Due blocchi bastano per quattro caselle: Ripeti 4 volte, con dentro Avanza.',
    },
    indizi: [
      'Guarda le tre boe. Che figura disegnano intorno al sommergibile?',
      'Il tratto fino alla prima boa e quello fino alla seconda si somigliano molto.',
      'Scrivi solo il primo lato e la svolta che lo chiude. Fermati lì e guarda da che parte punta la prua.',
    ],
    soglia: 7,
    sfida: { regola: { tipo: 'cicliAnnidati' }, testo: 'Vinci usando un Ripeti dentro un altro Ripeti.' },
  }),
  missione(4, {
    titolo: 'Prima il blu',
    compito: 'Tocca prima la boa blu e poi la gialla. Poi attracca.',
    novita: 'Quando i simboli sono in fila, l’ordine conta. La boa sbagliata ferma la prova.',
    esempio: {
      mappa: mini('04', ['. B . .', '. . . .', '> . G P'], { B, G }, ['blu', 'gialla']),
      programma: [...A(1), S(), ...A(2)],
      didascalia: 'La fila chiede prima il cilindro blu. La barca gira prima di arrivare al cono giallo.',
    },
    indizi: [
      'Quale simbolo è sottolineato nella fila degli obiettivi?',
      'La boa gialla è la più vicina, ma è la seconda della fila.',
      'Prova ad andare solo fino alla boa blu, girando prima di arrivare alla gialla. Poi pensa a come tornare.',
    ],
    soglia: 14,
    sfida: { regola: { tipo: 'avanzamenti', massimo: 14 }, testo: 'Arriva in 14 avanzamenti.' },
  }),
  missione(5, {
    titolo: 'Due gemelle',
    compito: 'Tocca una boa blu, la gialla e poi l’altra boa blu. Poi attracca.',
    novita: 'Due boe dello stesso colore sono due boe diverse. Ognuna vale una volta sola.',
    esempio: {
      mappa: mini('05', ['B . . C', '. . . .', '^ . . P'], { B, C: boa('blu-2', 'blu') }),
      programma: [...A(2), D(), ...A(3)],
      didascalia: 'La prima blu ha la spunta. Per la seconda blu serve l’altra boa.',
    },
    indizi: [
      'Quante boe blu ci sono sulla mappa? E quante ne chiede la fila?',
      'Dopo la gialla, una delle blu ha già la spunta.',
      'Prova a tornare sulla boa con la spunta e guarda se la fila cambia.',
    ],
    soglia: 16,
    sfida: { regola: { tipo: 'avanzamenti', massimo: 14 }, testo: 'Arriva in 14 avanzamenti.' },
  }),
  missione(6, {
    titolo: 'Lo stretto',
    compito: 'Tocca blu, gialla, blu e rossa in ordine, con non più di 11 blocchi. Poi attracca.',
    novita: 'Qui i blocchi sono contati: al massimo 11. Quando una manovra si ripete, mettila dentro un Ripeti.',
    esempio: {
      mappa: mini('06', ['. . B .', '. . . .', '^ . P .']),
      programma: [ripeti(2, ...A(2), D())],
      didascalia: 'Sei mosse con quattro blocchi: Ripeti conta uno, più i tre che ha dentro.',
    },
    indizi: [
      'Segui il canale con il dito, dalla prima boa alla rossa. Senti un ritmo?',
      'Fra la boa blu e la gialla fai le stesse mosse che fai fra la gialla e la blu.',
      'Scrivi le mosse per un solo gradino e controlla la prua alla fine. È uguale a com’era all’inizio?',
    ],
    limiteBlocchi: 11,
    soglia: 9,
    sfida: { regola: { tipo: 'alMassimo', blocco: 'ripeti', quanti: 1 }, testo: 'Vinci con un solo blocco Ripeti.' },
  }),
  missione(7, {
    titolo: 'La chiusa',
    compito: 'Apri la chiusa, tocca la boa blu e attracca.',
    novita: 'La boa con la chiave apre la chiusa collegata. Resta aperta fino alla fine della prova.',
    esempio: {
      mappa: mini('07', ['K . # .', '. . # .', '^ . X P', '. . # B'], {
        K: boa('gialla-1', 'gialla', { tipo: 'chiave', barriera: 'c' }), X: { tipo: 'barriera', id: 'c' }, B,
      }),
      programma: [...A(2)],
      didascalia: 'La barca tocca la boa con la chiave e le porte della chiusa si aprono.',
    },
    indizi: [
      'Che cosa c’è disegnato sopra la chiusa? Lo stesso segno è anche da un’altra parte.',
      'La boa con la chiave non ha l’anello: non è una tappa, ma fa succedere qualcosa.',
      'Fai un viaggio corto fino alla chiave e guarda la chiusa. Poi decidi la strada per attraversarla.',
    ],
    soglia: 18,
    sfida: { regola: { tipo: 'avanzamenti', massimo: 15 }, testo: 'Arriva in 15 avanzamenti.' },
  }),
  missione(8, {
    titolo: 'Silenzio sonar',
    compito: 'Attraversa la zona del sommergibile, tocca la boa blu e attracca.',
    novita: 'La boa con lo scudo spegne il sonar per 3 passi. Girare sul posto non consuma passi.',
    esempio: {
      mappa: mini('08', ['. . . ! . .', '> . V ! . P', '. . . S . B'], {
        V: boa('verde-1', 'verde', { tipo: 'scudo', sommergibile: 'sub' }), B,
      }),
      programma: [...A(4)],
      didascalia: 'Dopo la boa verde la barca ha 3 passi sicuri. Qui per uscire dalla zona ne bastano 2.',
    },
    indizi: [
      'Quante colonne è larga la zona tratteggiata?',
      'Lo scudo dura 3 passi, contati dopo la boa verde.',
      'Prova ad andare dritto dopo la boa verde e guarda dove si spegne l’ultimo scudo. Se giri prima, quanti passi ti servono?',
    ],
    soglia: 14,
    sfida: { regola: { tipo: 'avanzamenti', massimo: 14 }, testo: 'Arriva in 14 avanzamenti.' },
  }),
  missione(9, {
    titolo: 'Falso allarme',
    compito: 'Tocca la boa blu, supera la zona del sommergibile e attracca.',
    novita: 'La boa con la sirena spegne subito lo scudo e riaccende il sonar.',
    esempio: {
      mappa: mini('09', ['. . . . . .', '> V R . ! P', '. . . . S B'], {
        V: boa('verde-1', 'verde', { tipo: 'scudo', sommergibile: 'sub' }),
        R: boa('rossa-1', 'rossa', { tipo: 'allarme', sommergibile: 'sub' }), B,
      }),
      programma: [...A(2)],
      didascalia: 'Un passo dopo lo scudo la barca tocca la sirena. I passi sicuri tornano a zero.',
    },
    indizi: [
      'La boa verde è vicinissima. Ma ti serve subito?',
      'Dalla boa verde partono due strade verso la zona. Su una c’è la sirena.',
      'Tocca per prima la boa blu e tieni lo scudo per dopo. Poi conta i passi dalla boa verde fino all’acqua sicura.',
    ],
    soglia: 20,
    sfida: { regola: { tipo: 'avanzamenti', massimo: 15 }, testo: 'Arriva in 15 avanzamenti.' },
  }),
  missione(10, {
    titolo: 'Da boa a boa',
    compito: 'Tocca le cinque boe della spirale e attracca.',
    novita: 'Avanza fino a boa o porto va dritto da solo e si ferma alla prima boa che incontra.',
    esempio: {
      mappa: mini('10', ['. . . . . .', '> . . . B .', '. . . . . P']),
      programma: [C()],
      didascalia: 'Un blocco solo. La barca parte e si ferma sulla boa, senza contare le caselle.',
    },
    indizi: [
      'I tratti hanno lunghezze diverse. Ti serve proprio contarle?',
      'A ogni boa la barca gira sempre dalla stessa parte.',
      'Prova un solo tratto con il blocco nuovo, poi aggiungi la svolta. Ora che cosa vedi davanti alla prua?',
    ],
    soglia: 4,
    sfida: { regola: { tipo: 'senza', blocchi: ['avanza'] }, testo: 'Vinci senza usare il blocco Avanza semplice.' },
  }),
  missione(11, {
    titolo: 'Il bivio',
    compito: 'Scrivi un solo programma che porta la barca al molo su tutte e due le mappe.',
    novita: 'Se legge la boa sotto la barca. Se il colore è quello giusto esegue i blocchi all’interno, altrimenti li salta.',
    esempio: {
      mappa: mini('11', ['. . . .', '> . G P', '. . . .']),
      programma: [...A(2), se('blu', S()), ...A(1)],
      didascalia: 'La boa è gialla, non blu. La barca salta la svolta e va avanti dritta.',
    },
    indizi: [
      'Le due mappe cominciano allo stesso modo. Che cosa cambia alla prima boa?',
      'Su una mappa la boa dove si gira è la prima, sull’altra è la seconda. Che cosa hanno in comune?',
      'Prova un programma che vince solo sulla mappa A. Poi guarda in quale punto la mappa B avrebbe bisogno di un’altra mossa.',
    ],
    soglia: 5,
    sfida: { regola: { tipo: 'veroEFalso' }, testo: 'Fai rispondere allo stesso Se una volta «vero» e una volta «falso».' },
  }),
  missione(12, {
    titolo: 'A destra o a sinistra',
    compito: 'Un solo programma per due mappe: alle boe si gira sempre, ma non sempre dalla stessa parte.',
    novita: 'Con Altrimenti la barca ha sempre qualcosa da fare: o la prima parte, o la seconda. Mai tutte e due.',
    esempio: {
      mappa: mini('12', ['. . . .', '> . G .', '. . P .']),
      programma: [...A(2), seAltrimenti('blu', A(1), [D()])],
      didascalia: 'La boa non è blu, quindi la barca esegue solo la parte Altrimenti e gira.',
    },
    indizi: [
      'Metti a confronto le due mappe. Da che parte si gira sulla boa blu? E sulla gialla?',
      'A ogni boa la scelta è fra due svolte. Ne serve sempre una.',
      'Prova la tua regola su una boa sola e guarda dove punta la prua, prima su una mappa e poi sull’altra.',
    ],
    soglia: 6,
    sfida: { regola: { tipo: 'entrambiRami' }, testo: 'Fai percorrere tutte e due le parti allo stesso blocco Se / Altrimenti.' },
  }),
  missione(13, {
    titolo: 'Controcorrente',
    compito: 'Supera lo stretto con la corrente, tocca la boa blu e attracca.',
    novita: 'Una freccia sull’acqua spinge la barca di una casella, senza girare la prua. La boa con le due frecce inverte le correnti.',
    esempio: {
      mappa: mini('13', ['. . . . P', '> . n . .', '. . . . B'], { n: { tipo: 'corrente', id: 'c', verso: 0 }, B }),
      programma: [...A(3)],
      didascalia: 'Sulla freccia la barca viene spinta verso l’alto. La prua resta com’era.',
    },
    indizi: [
      'Guarda le frecce sull’acqua. Da che parte ti spingerebbero adesso?',
      'La boa viola è collegata alle frecce da una linea tratteggiata.',
      'Entra nello stretto senza toccare la boa viola e guarda dove finisci. Poi prova dopo averla toccata.',
    ],
    soglia: 18,
    sfida: { regola: { tipo: 'avanzamenti', massimo: 18 }, testo: 'Arriva in 18 avanzamenti, contando anche le spinte.' },
  }),
  missione(14, {
    titolo: 'In cerca del porto',
    compito: 'Un solo programma per due mappe: una rotta è breve, l’altra è molto lunga.',
    novita: 'Ripeti fino al porto continua a ripetere finché la barca non attracca. Non devi scegliere quante volte.',
    esempio: {
      mappa: mini('14', ['. . . . .', '> . B . P', '. . . . .']),
      programma: [fino(...A(1))],
      didascalia: 'La barca ripete Avanza finché arriva al molo. Il numero di giri non serve saperlo.',
    },
    indizi: [
      'Quante svolte ci sono sulla prima mappa? E sulla seconda?',
      'I tratti sono tanti, ma a ogni boa succede sempre la stessa cosa.',
      'Prova a ripetere la manovra 9 volte e guarda dove si ferma la barca sulla mappa B.',
    ],
    soglia: 4,
    sfida: { regola: { tipo: 'usa', blocco: 'finoAlPorto' }, testo: 'Vinci usando Ripeti fino al porto.' },
  }),
  missione(15, {
    titolo: 'Il navigatore',
    compito: 'Tocca le sette boe e attracca. Ogni colore ha il suo significato.',
    novita: 'Puoi mettere più decisioni una dopo l’altra. Così la barca legge ogni boa e sceglie da sola.',
    esempio: {
      mappa: mini('15', ['. . . . B', '. . . . .', '> . G . P', '. . . . .'], { B, G }),
      programma: [C(), se('blu', S()), se('gialla', ...A(1))],
      didascalia: 'Due domande in fila sulla stessa boa. Qui solo la seconda risposta è «vero».',
    },
    indizi: [
      'Segui la rotta con il dito e di’ ad alta voce che cosa fai a ogni boa.',
      'Le boe blu chiedono tutte la stessa cosa, e anche le gialle. E la rossa?',
      'Scrivi una regola per un colore solo e guarda a quale boa la barca sbaglia. Quella boa ti dice che cosa manca.',
    ],
    soglia: 6,
    sfida: { regola: { tipo: 'svolteSoloNeiRami' }, testo: 'Vinci mettendo ogni svolta dentro un Se.' },
  }),
  missione(16, {
    titolo: 'Tre arcipelaghi',
    compito: 'Scrivi una sola regola che porta la barca al molo in tutti e tre gli arcipelaghi.',
    novita: 'Tre mappe diverse, un programma solo. Cerca quello che non cambia mai.',
    esempio: {
      mappa: mini('16', ['. . . . . .', '> . B . G P', '. . . . . .']),
      programma: [fino(C())],
      didascalia: 'Questo programma non sa quante boe troverà. Funziona anche se la mappa si allunga.',
    },
    indizi: [
      'Su ogni mappa parti da un punto diverso. Che cosa vedi sempre davanti alla prua?',
      'Scegli una boa blu qualunque e guarda da che parte si gira. Poi cercane un’altra.',
      'Prova la tua regola sulla mappa più corta. Se funziona, guarda a quale boa si ferma sulle altre.',
    ],
    soglia: 5,
    sfida: {
      regola: { tipo: 'entrambiRami', dentroFinoAlPorto: true },
      testo: 'Fai percorrere tutte e due le parti a un Se / Altrimenti dentro Ripeti fino al porto.',
    },
  }),
];

export const missionePerId = (codice: string): Missione | undefined => MISSIONI.find((m) => m.id === codice);
export const missioneNumero = (n: number): Missione => MISSIONI[n]!;
export const ULTIMA_MISSIONE = MISSIONI.length - 1;
