import type { Programma } from '../nucleo/programma.ts';

/** Ciò che la guida osserva. Non inserisce blocchi e non impedisce strade diverse. */
export interface Situazione {
  readonly programma: Programma;
  readonly inProva: boolean;
  readonly passi: number;
  readonly tornatoIndietro: boolean;
  readonly portoVisto: boolean;
}

export interface PassoGuida {
  readonly testo: string;
  /** Selettore dell'elemento da mettere in evidenza. */
  readonly bersaglio?: string;
  readonly fatto: (s: Situazione) => boolean;
}

const AVANZA = '.palette [data-tipo="avanza"]';
const svolta = (p: Programma): boolean => p.some((b) => b.tipo === 'sinistra' || b.tipo === 'destra');
const avanza = (p: Programma): number => p.filter((b) => b.tipo === 'avanza').length;

/** Addestramento: primo blocco, passo avanti e indietro, porto che si apre, scelta della svolta. */
const SCUOLA: readonly PassoGuida[] = [
  { testo: 'La barca va dove punta la prua arancione. Tocca Avanza per aggiungere il primo blocco.', bersaglio: AVANZA, fatto: (s) => avanza(s.programma) >= 1 },
  { testo: 'La boa blu è due caselle davanti alla prua. Quanti blocchi Avanza servono?', bersaglio: AVANZA, fatto: (s) => avanza(s.programma) >= 2 },
  { testo: 'Tocca Un passo e guarda la barca eseguire un solo blocco.', bersaglio: '[data-comando="passo"]', fatto: (s) => s.inProva && s.passi >= 1 },
  { testo: 'Ora tocca Passo indietro: la barca torna dov’era.', bersaglio: '[data-comando="indietro"]', fatto: (s) => s.tornatoIndietro },
  { testo: 'Tocca Riprendi e tieni d’occhio il lucchetto sul molo.', bersaglio: '[data-comando="marcia"]', fatto: (s) => s.portoVisto },
  { testo: 'La boa ha aperto il porto! Tocca Riprova per continuare il programma.', bersaglio: '[data-comando="riprova"]', fatto: (s) => s.portoVisto && !s.inProva },
  { testo: 'Il molo è più in alto. Da che parte deve girare la prua, a sinistra o a destra? Prova una svolta.', bersaglio: '.palette', fatto: (s) => svolta(s.programma) },
  { testo: 'Controlla con Un passo se la prua guarda verso il molo. Poi completa il programma e tocca Salpa.', bersaglio: '[data-comando="salpa"]', fatto: () => false },
];

/** Per chi salta la scuola: aggiungere un blocco e girare rispetto alla prua. */
const PRIMA_MISSIONE: readonly PassoGuida[] = [
  { testo: 'La barca va dove punta la prua arancione. Tocca Avanza per aggiungere un blocco.', bersaglio: AVANZA, fatto: (s) => avanza(s.programma) >= 1 },
  { testo: 'Sinistra e destra si contano dalla prua, come se fossi al timone. Aggiungi una svolta quando ti serve.', bersaglio: '.palette', fatto: (s) => svolta(s.programma) },
  { testo: 'Tocca Un passo per provare un blocco alla volta, oppure Salpa per partire.', bersaglio: '[data-comando="passo"]', fatto: (s) => s.inProva },
];

export const guidaPer = (missione: string, scuolaFatta: boolean): readonly PassoGuida[] =>
  missione === 'm00' ? SCUOLA : missione === 'm01' && !scuolaFatta ? PRIMA_MISSIONE : [];
