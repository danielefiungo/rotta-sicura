import type { Blocco, Programma } from './programma.ts';
import type { Boa, Cella, Colore, Corrente, Direzione, Mappa } from './tipi.ts';
import { DURATA_SCUDO, VETTORI, limiteOperazioni, ruota, stessaCella } from './tipi.ts';

/* ------------------------------------------------------------------ stato */

export interface SpintaPendente {
  readonly corrente: string;
  readonly verso: Direzione;
  /** Numero progressivo dell'evento che ha portato la barca sulla corrente. */
  readonly origine: number;
}

/** Istantanea completa del mondo simulato. Immutabile: ogni passo ne produce una nuova. */
export interface Stato {
  readonly x: number;
  readonly y: number;
  readonly prua: Direzione;
  readonly avanzamenti: number;
  readonly operazioni: number;
  readonly tappe: readonly string[];
  readonly portoAperto: boolean;
  readonly barriereAperte: readonly string[];
  /** Passi protetti ancora disponibili, per sommergibile. Zero o assente: sonar attivo. */
  readonly scudi: Readonly<Record<string, number>>;
  /** Boe il cui effetto è già stato consumato in questo tentativo. */
  readonly usate: readonly string[];
  readonly correntiInvertite: readonly string[];
  readonly spinta: SpintaPendente | null;
  readonly affondata: boolean;
  readonly arrivata: boolean;
}

export type Cambiamento =
  | { readonly tipo: 'tappa'; readonly boa: string }
  | { readonly tipo: 'portoAperto' }
  | { readonly tipo: 'barriera'; readonly barriera: string; readonly boa: string }
  | { readonly tipo: 'scudoAcceso'; readonly sommergibile: string; readonly boa: string }
  | { readonly tipo: 'scudoConsumato'; readonly sommergibile: string; readonly restano: number }
  | { readonly tipo: 'allarme'; readonly sommergibile: string; readonly boa: string }
  | { readonly tipo: 'inversione'; readonly correnti: readonly string[]; readonly boa: string }
  | { readonly tipo: 'corrente'; readonly corrente: string; readonly verso: Direzione };

export type TipoEsito =
  | 'arrivo'
  | 'bordo'
  | 'ostacolo'
  | 'barriera'
  | 'attacco'
  | 'ordine'
  | 'portoChiuso'
  | 'esaurito'
  | 'limite';

export interface Esito {
  readonly tipo: TipoEsito;
  /** Casella critica. Per il bordo è la casella fuori mappa. */
  readonly cella: Cella;
  readonly atteso?: Colore;
  readonly trovato?: Colore;
  readonly mancanti?: readonly string[];
  readonly sommergibile?: string;
}

/* ----------------------------------------------------------------- traccia */

export interface GiroAttivo {
  readonly blocco: string;
  readonly giro: number;
  /** null per Ripeti fino al porto: il totale non esiste. */
  readonly totale: number | null;
}

export interface Lettura {
  readonly boa: Colore | null;
  readonly atteso: Colore;
  readonly vera: boolean;
  readonly ramo: 'allora' | 'altrimenti' | 'oltre';
}

export type TipoAzione = 'avanza' | 'cerca' | 'spinta' | 'gira' | 'condizione' | 'ciclo' | 'fine' | 'limite';

export interface Posa extends Cella {
  readonly prua: Direzione;
}

export interface Evento {
  readonly mappa: string;
  readonly numero: number;
  readonly blocco: string;
  readonly giri: readonly GiroAttivo[];
  readonly azione: TipoAzione;
  readonly prima: Posa;
  readonly dopo: Posa;
  readonly lettura?: Lettura;
  /** Per le spinte: evento che ha portato la barca sulla corrente. */
  readonly origine?: number;
  readonly cambiamenti: readonly Cambiamento[];
  readonly esito?: Esito;
  /** Stato completo dopo l'evento. */
  readonly stato: Stato;
}

export interface Traccia {
  readonly mappa: string;
  readonly iniziale: Stato;
  readonly eventi: readonly Evento[];
  readonly esito: Esito;
}

/* ----------------------------------------------------------------- regole */

export function statoIniziale(m: Mappa): Stato {
  return {
    x: m.partenza.x, y: m.partenza.y, prua: m.partenza.prua,
    avanzamenti: 0, operazioni: 0,
    tappe: [], portoAperto: false, barriereAperte: [], scudi: {}, usate: [],
    correntiInvertite: [], spinta: null, affondata: false, arrivata: false,
  };
}

export const boaIn = (m: Mappa, c: Cella): Boa | null => m.boe.find((b) => stessaCella(b, c)) ?? null;

export const versoCorrente = (c: Corrente, s: Stato): Direzione =>
  s.correntiInvertite.includes(c.id) ? ruota(c.verso, 2) : c.verso;

export function tappeMancanti(m: Mappa, s: Stato): string[] {
  return m.boe.filter((b) => b.tappa && !s.tappe.includes(b.id)).map((b) => b.id);
}

/** Prossimo colore atteso in una sequenza, null se l'ordine è libero o è già tutto convalidato. */
export function prossimoAtteso(m: Mappa, s: Stato): Colore | null {
  return m.obiettivo.tipo === 'sequenza' ? (m.obiettivo.colori[s.tappe.length] ?? null) : null;
}

export interface EsitoSpostamento {
  readonly stato: Stato;
  readonly cambiamenti: readonly Cambiamento[];
  readonly esito?: Esito;
}

/**
 * Risolve un singolo spostamento di una cella, nell'ordine fissato dalle regole:
 * passaggio, sommergibile, posizione e protezione, boa ed effetti, porto, corrente.
 * `numero` è il progressivo dell'evento, usato per collegare l'eventuale spinta.
 */
export function sposta(m: Mappa, s: Stato, verso: Direzione, numero = 0): EsitoSpostamento {
  const v = VETTORI[verso]!;
  const cella: Cella = { x: s.x + v.x, y: s.y + v.y };
  const base = { ...s, operazioni: s.operazioni + 1, spinta: null };

  // 1. Il passaggio è possibile?
  if (cella.x < 0 || cella.y < 0 || cella.x >= m.larghezza || cella.y >= m.altezza) {
    return { stato: base, cambiamenti: [], esito: { tipo: 'bordo', cella } };
  }
  if (m.isole.some((i) => stessaCella(i, cella))) {
    return { stato: base, cambiamenti: [], esito: { tipo: 'ostacolo', cella } };
  }
  if (m.barriere.some((b) => stessaCella(b, cella) && !s.barriereAperte.includes(b.id))) {
    return { stato: base, cambiamenti: [], esito: { tipo: 'barriera', cella } };
  }

  // 2. Il sommergibile spara prima dell'ingresso, se la protezione è finita.
  for (const sub of m.sommergibili) {
    if ((s.scudi[sub.id] ?? 0) === 0 && sub.zona.some((z) => stessaCella(z, cella))) {
      return {
        stato: { ...base, x: cella.x, y: cella.y, avanzamenti: s.avanzamenti + 1, affondata: true },
        cambiamenti: [],
        esito: { tipo: 'attacco', cella, sommergibile: sub.id },
      };
    }
  }

  // 3. Nuova posizione. Solo la protezione già attiva perde un passo.
  const cambiamenti: Cambiamento[] = [];
  const scudi: Record<string, number> = { ...s.scudi };
  for (const id of Object.keys(scudi)) {
    if (scudi[id]! > 0) {
      scudi[id] = scudi[id]! - 1;
      cambiamenti.push({ tipo: 'scudoConsumato', sommergibile: id, restano: scudi[id]! });
    }
  }
  let nuovo: Stato = { ...base, x: cella.x, y: cella.y, avanzamenti: s.avanzamenti + 1, scudi };

  // 4. Boa: ordine, tappa, effetto.
  const boa = boaIn(m, cella);
  if (boa) {
    if (boa.tappa && !nuovo.tappe.includes(boa.id)) {
      const atteso = prossimoAtteso(m, nuovo);
      if (atteso !== null && atteso !== boa.colore) {
        return { stato: nuovo, cambiamenti, esito: { tipo: 'ordine', cella, atteso, trovato: boa.colore } };
      }
      nuovo = { ...nuovo, tappe: [...nuovo.tappe, boa.id] };
      cambiamenti.push({ tipo: 'tappa', boa: boa.id });
      if (tappeMancanti(m, nuovo).length === 0) {
        nuovo = { ...nuovo, portoAperto: true };
        cambiamenti.push({ tipo: 'portoAperto' });
      }
    }
    if (boa.effetto && !nuovo.usate.includes(boa.id)) {
      nuovo = applicaEffetto(nuovo, boa, cambiamenti);
    }
  }

  if (stessaCella(m.molo, cella)) {
    return nuovo.portoAperto
      ? { stato: { ...nuovo, arrivata: true }, cambiamenti, esito: { tipo: 'arrivo', cella } }
      : { stato: nuovo, cambiamenti, esito: { tipo: 'portoChiuso', cella, mancanti: tappeMancanti(m, nuovo) } };
  }

  // 5. La corrente annuncia una spinta, che sarà uno spostamento distinto.
  const corrente = m.correnti.find((c) => stessaCella(c, cella));
  if (corrente) {
    const versoSpinta = versoCorrente(corrente, nuovo);
    nuovo = { ...nuovo, spinta: { corrente: corrente.id, verso: versoSpinta, origine: numero } };
    cambiamenti.push({ tipo: 'corrente', corrente: corrente.id, verso: versoSpinta });
  }
  return { stato: nuovo, cambiamenti };
}

function applicaEffetto(s: Stato, boa: Boa, cambiamenti: Cambiamento[]): Stato {
  const e = boa.effetto!;
  const usate = [...s.usate, boa.id];
  switch (e.tipo) {
    case 'chiave':
      cambiamenti.push({ tipo: 'barriera', barriera: e.barriera, boa: boa.id });
      return { ...s, usate, barriereAperte: [...s.barriereAperte, e.barriera] };
    case 'scudo':
      cambiamenti.push({ tipo: 'scudoAcceso', sommergibile: e.sommergibile, boa: boa.id });
      return { ...s, usate, scudi: { ...s.scudi, [e.sommergibile]: DURATA_SCUDO } };
    case 'allarme':
      // Con il sonar già attivo la sirena non ha nulla da annullare e resta carica.
      if ((s.scudi[e.sommergibile] ?? 0) === 0) return s;
      cambiamenti.push({ tipo: 'allarme', sommergibile: e.sommergibile, boa: boa.id });
      return { ...s, usate, scudi: { ...s.scudi, [e.sommergibile]: 0 } };
    case 'inversione': {
      const invertite = new Set(s.correntiInvertite);
      for (const c of e.correnti) if (!invertite.delete(c)) invertite.add(c);
      cambiamenti.push({ tipo: 'inversione', correnti: e.correnti, boa: boa.id });
      return { ...s, usate, correntiInvertite: [...invertite] };
    }
  }
}

/* ------------------------------------------------------------- interprete */

/**
 * Esegue il programma su una mappa e restituisce la traccia ordinata.
 * È una funzione pura: stesso programma e stessa mappa, stessa traccia.
 */
export function esegui(m: Mappa, programma: Programma, limite = limiteOperazioni(m)): Traccia {
  const iniziale = statoIniziale(m);
  const eventi: Evento[] = [];
  let stato = iniziale;
  let esito: Esito | null = null;
  let giri: readonly GiroAttivo[] = [];
  let ultimoBlocco = programma[0]?.id ?? '';

  const posa = (s: Stato): Posa => ({ x: s.x, y: s.y, prua: s.prua });

  const registra = (
    blocco: string, azione: TipoAzione, dopo: Stato,
    extra: Partial<Pick<Evento, 'lettura' | 'origine' | 'cambiamenti' | 'esito'>> = {},
  ): void => {
    eventi.push({
      mappa: m.id, numero: eventi.length, blocco, giri, azione,
      prima: posa(stato), dopo: posa(dopo), cambiamenti: [], ...extra, stato: dopo,
    });
    stato = dopo;
    ultimoBlocco = blocco;
    if (extra.esito) esito = extra.esito;
  };

  /** Falso se la soglia tecnica è stata raggiunta: la prova si chiude in modo controllato. */
  const consenti = (blocco: string): boolean => {
    if (stato.operazioni < limite) return true;
    registra(giri.at(-1)?.blocco ?? blocco, 'limite', stato, {
      esito: { tipo: 'limite', cella: { x: stato.x, y: stato.y } },
    });
    return false;
  };

  /** Uno spostamento e le spinte che ne derivano. */
  const muovi = (blocco: string, azione: 'avanza' | 'cerca'): void => {
    if (!consenti(blocco)) return;
    const r = sposta(m, stato, stato.prua, eventi.length);
    registra(blocco, azione, r.stato, { cambiamenti: r.cambiamenti, ...(r.esito ? { esito: r.esito } : {}) });
    while (!esito && stato.spinta) {
      if (!consenti(blocco)) return;
      const { verso, origine } = stato.spinta;
      const p = sposta(m, stato, verso, eventi.length);
      registra(blocco, 'spinta', p.stato, {
        origine, cambiamenti: p.cambiamenti, ...(p.esito ? { esito: p.esito } : {}),
      });
    }
  };

  const conOperazione = (s: Stato): Stato => ({ ...s, operazioni: s.operazioni + 1 });

  const giro = (b: Blocco, corpo: Programma, n: number, totale: number | null): void => {
    const esterni = giri;
    giri = [...esterni, { blocco: b.id, giro: n, totale }];
    if (consenti(b.id)) {
      registra(b.id, 'ciclo', conOperazione(stato));
      lista(corpo);
    }
    giri = esterni;
  };

  const lista = (p: Programma): void => {
    for (const b of p) {
      if (esito) return;
      blocco(b);
    }
  };

  const blocco = (b: Blocco): void => {
    switch (b.tipo) {
      case 'avanza':
        muovi(b.id, 'avanza');
        return;
      case 'cerca':
        do muovi(b.id, 'cerca');
        while (!esito && !boaIn(m, stato));
        return;
      case 'sinistra':
      case 'destra':
        if (consenti(b.id)) {
          registra(b.id, 'gira', { ...conOperazione(stato), prua: ruota(stato.prua, b.tipo === 'destra' ? 1 : -1) });
        }
        return;
      case 'ripeti':
        for (let n = 1; n <= b.volte && !esito; n++) giro(b, b.corpo, n, b.volte);
        return;
      case 'finoAlPorto':
        for (let n = 1; !esito; n++) giro(b, b.corpo, n, null);
        return;
      case 'se':
      case 'seAltrimenti': {
        if (!consenti(b.id)) return;
        const letto = boaIn(m, stato)?.colore ?? null;
        const vera = letto === b.colore;
        const ramo = vera ? 'allora' : b.tipo === 'seAltrimenti' ? 'altrimenti' : 'oltre';
        registra(b.id, 'condizione', conOperazione(stato), { lettura: { boa: letto, atteso: b.colore, vera, ramo } });
        if (vera) lista(b.allora);
        else if (b.tipo === 'seAltrimenti') lista(b.altrimenti);
        return;
      }
    }
  };

  lista(programma);
  if (!esito) {
    registra(ultimoBlocco, 'fine', stato, {
      esito: { tipo: 'esaurito', cella: { x: stato.x, y: stato.y }, mancanti: tappeMancanti(m, stato) },
    });
  }
  return { mappa: m.id, iniziale, eventi, esito: esito! };
}

/** Stato visibile con il cursore a `n`: zero è l'inizio, `n` significa dopo l'evento n−1. */
export const statoAl = (t: Traccia, n: number): Stato => (n <= 0 ? t.iniziale : t.eventi[Math.min(n, t.eventi.length) - 1]!.stato);
