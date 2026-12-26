import type { Missione } from '../campagna/catalogo.ts';
import { MISSIONI } from '../campagna/catalogo.ts';
import { esegui } from '../nucleo/interprete.ts';
import type { Traccia } from '../nucleo/interprete.ts';
import type { Programma } from '../nucleo/programma.ts';
import { ErroreFormato, contaBlocchi, leggiProgramma } from '../nucleo/programma.ts';
import { sfidaSuperata } from '../nucleo/sfide.ts';
import { validaProgramma } from '../nucleo/validatore.ts';

export const VERSIONE = 1;
export const MAX_DIMENSIONE = 512 * 1024;

export interface Soluzione {
  readonly programma: Programma;
  readonly costo: number;
}

export interface Premi {
  readonly capitano: boolean;
  readonly navigatore: boolean;
  readonly programmatore: boolean;
}

export interface StatoMissione {
  readonly sbloccata: boolean;
  readonly completata: boolean;
  readonly premi: Premi;
  /** Lavoro in corso, anche incompleto. */
  readonly bozza: Programma | null;
  /** Si aggiorna a ogni vittoria completa. */
  readonly ultima: Soluzione | null;
  /** Cambia solo con un costo strettamente inferiore. */
  readonly migliore: Soluzione | null;
}

export interface Preferenze {
  readonly muto: boolean;
  readonly musica: number;
  readonly effetti: number;
  readonly griglia: boolean;
}

export interface Dati {
  readonly gioco: 'rotta-sicura';
  readonly versione: number;
  readonly ultimaMissione: string | null;
  readonly tutorial: readonly string[];
  readonly preferenze: Preferenze;
  readonly missioni: Readonly<Record<string, StatoMissione>>;
}

const SENZA_PREMI: Premi = { capitano: false, navigatore: false, programmatore: false };
export const PREFERENZE_INIZIALI: Preferenze = { muto: false, musica: 0.6, effetti: 0.8, griglia: true };

/** L'addestramento e la missione 1 sono aperti dall'inizio. */
const apertaDaSubito = (m: Missione): boolean => m.numero <= 1;

const missioneIniziale = (m: Missione): StatoMissione =>
  ({ sbloccata: apertaDaSubito(m), completata: false, premi: SENZA_PREMI, bozza: null, ultima: null, migliore: null });

export function datiIniziali(preferenze: Preferenze = PREFERENZE_INIZIALI): Dati {
  return {
    gioco: 'rotta-sicura', versione: VERSIONE, ultimaMissione: null, tutorial: [], preferenze,
    missioni: Object.fromEntries(MISSIONI.map((m) => [m.id, missioneIniziale(m)])),
  };
}

/* ------------------------------------------------------------- vittorie */

export interface Guadagno {
  readonly dati: Dati;
  readonly nuoviPremi: readonly (keyof Premi)[];
  readonly primato: boolean;
  readonly sbloccata: string | null;
}

export function valutaPremi(m: Missione, p: Programma, tracce: readonly Traccia[]): Premi {
  return {
    capitano: true,
    navigatore: contaBlocchi(p) <= m.soglia,
    programmatore: sfidaSuperata(m.sfida.regola, p, tracce),
  };
}

/** Registra una vittoria completa. I premi già ottenuti non si perdono mai. */
export function registraVittoria(d: Dati, m: Missione, p: Programma, tracce: readonly Traccia[]): Guadagno {
  const prima = d.missioni[m.id]!;
  const ora = valutaPremi(m, p, tracce);
  const premi: Premi = {
    capitano: true,
    navigatore: prima.premi.navigatore || ora.navigatore,
    programmatore: prima.premi.programmatore || ora.programmatore,
  };
  const soluzione: Soluzione = { programma: p, costo: contaBlocchi(p) };
  const primato = !prima.migliore || soluzione.costo < prima.migliore.costo;
  const seguente = m.numero >= 1 ? MISSIONI[m.numero + 1] : undefined;
  const missioni = {
    ...d.missioni,
    [m.id]: { ...prima, completata: true, premi, ultima: soluzione, migliore: primato ? soluzione : prima.migliore },
  };
  let sbloccata: string | null = null;
  if (seguente && !missioni[seguente.id]!.sbloccata) {
    missioni[seguente.id] = { ...missioni[seguente.id]!, sbloccata: true };
    sbloccata = seguente.id;
  }
  return {
    dati: { ...d, missioni },
    nuoviPremi: (['capitano', 'navigatore', 'programmatore'] as const).filter((k) => premi[k] && !prima.premi[k]),
    primato, sbloccata,
  };
}

/* -------------------------------------------------------------- lettura */

export class VersioneFutura extends Error {}

const errore = (t: string): never => { throw new ErroreFormato(t); };
const oggetto = (v: unknown, cosa: string): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : errore(`${cosa} non è leggibile.`);
const logico = (v: unknown, cosa: string): boolean => (typeof v === 'boolean' ? v : errore(`${cosa} non è leggibile.`));
const volume = (v: unknown): number =>
  typeof v === 'number' && v >= 0 && v <= 1 ? v : errore('Il volume salvato non è valido.');

/** Riesegue una soluzione su tutte le mappe della missione. */
export function soluzioneValida(m: Missione, p: Programma): boolean {
  return validaProgramma(p, m).length === 0 && m.mappe.every((x) => esegui(x, p).esito.tipo === 'arrivo');
}

/**
 * Controlla dati esterni prima di usarli: versione, struttura, missioni, blocchi e profondità.
 * Le bozze possono essere incomplete; le soluzioni vengono rieseguite.
 */
export function leggiDati(testo: string): Dati {
  if (testo.length > MAX_DIMENSIONE) errore('Il file è troppo grande per essere un salvataggio.');
  let grezzo: unknown;
  try {
    grezzo = JSON.parse(testo);
  } catch {
    errore('Il file non è un salvataggio leggibile.');
  }
  const d = oggetto(grezzo, 'Il salvataggio');
  if (d.gioco !== 'rotta-sicura') errore('Il file non appartiene a Rotta sicura.');
  if (typeof d.versione !== 'number' || !Number.isInteger(d.versione) || d.versione < 1) errore('La versione del salvataggio non è valida.');
  if ((d.versione as number) > VERSIONE) throw new VersioneFutura('Il salvataggio viene da una versione più recente del gioco.');

  const pref = oggetto(d.preferenze, 'La sezione delle preferenze');
  const preferenze: Preferenze = {
    muto: logico(pref.muto, 'La scelta del muto'), musica: volume(pref.musica), effetti: volume(pref.effetti),
    griglia: logico(pref.griglia, 'La scelta della griglia'),
  };
  const elenco = oggetto(d.missioni, 'L’elenco delle missioni');
  for (const k of Object.keys(elenco)) if (!MISSIONI.some((m) => m.id === k)) errore(`La missione «${k.slice(0, 20)}» non esiste.`);

  const missioni: Record<string, StatoMissione> = {};
  for (const m of MISSIONI) missioni[m.id] = leggiMissione(m, elenco[m.id]);
  for (const m of MISSIONI) {
    const precedente = MISSIONI[m.numero - 1];
    const dovuta = apertaDaSubito(m) || (precedente !== undefined && missioni[precedente.id]!.completata);
    if (missioni[m.id]!.sbloccata !== dovuta) errore(`Lo sblocco della missione ${m.numero} non corrisponde ai progressi.`);
    if (missioni[m.id]!.completata && !dovuta) errore(`La missione ${m.numero} risulta completata ma non è aperta.`);
  }
  const ultima = d.ultimaMissione;
  if (ultima !== null && (typeof ultima !== 'string' || !missioni[ultima]?.sbloccata)) errore('L’ultima missione aperta non è valida.');
  const visti = d.tutorial;
  if (!Array.isArray(visti) || visti.length > 100 || visti.some((t) => typeof t !== 'string' || t.length > 40)) errore('L’elenco delle spiegazioni viste non è valido.');
  return { gioco: 'rotta-sicura', versione: VERSIONE, ultimaMissione: ultima as string | null, tutorial: [...new Set(visti as string[])], preferenze, missioni };
}

function leggiMissione(m: Missione, v: unknown): StatoMissione {
  if (v === undefined) return missioneIniziale(m);
  const nome = `La missione ${m.numero}`;
  const o = oggetto(v, nome);
  const pr = oggetto(o.premi, nome);
  const premi: Premi = {
    capitano: logico(pr.capitano, nome), navigatore: logico(pr.navigatore, nome), programmatore: logico(pr.programmatore, nome),
  };
  const completata = logico(o.completata, nome);
  const soluzione = (s: unknown): Soluzione | null => {
    if (s === null) return null;
    const x = oggetto(s, nome);
    const programma = leggiProgramma(x.programma, m.blocchi);
    if (x.costo !== contaBlocchi(programma)) errore(`${nome} ha una soluzione con un costo sbagliato.`);
    if (!soluzioneValida(m, programma)) errore(`${nome} contiene una soluzione che non porta la barca al molo.`);
    return { programma, costo: x.costo as number };
  };
  const ultima = soluzione(o.ultima);
  const migliore = soluzione(o.migliore);
  if (completata !== premi.capitano || completata !== (ultima !== null) || completata !== (migliore !== null)) errore(`${nome} ha progressi che non tornano.`);
  if (!completata && (premi.navigatore || premi.programmatore)) errore(`${nome} ha premi senza una vittoria.`);
  if (ultima && migliore && migliore.costo > ultima.costo) errore(`${nome} ha un primato che non torna.`);
  return {
    sbloccata: logico(o.sbloccata, nome), completata, premi, ultima, migliore,
    bozza: o.bozza === null ? null : leggiProgramma(o.bozza, m.blocchi),
  };
}

export interface Riepilogo {
  readonly completate: number;
  readonly premi: number;
  readonly bozze: number;
}

/** L'addestramento resta fuori dal conteggio di missioni e premi. */
export function riepilogo(d: Dati): Riepilogo {
  const s = MISSIONI.filter((m) => m.numero > 0).map((m) => d.missioni[m.id]!);
  return {
    completate: s.filter((x) => x.completata).length,
    premi: s.reduce((n, x) => n + Object.values(x.premi).filter(Boolean).length, 0),
    bozze: MISSIONI.filter((m) => d.missioni[m.id]!.bozza?.length).length,
  };
}
