import type { Blocco, NomeRamo, Programma, TipoBlocco } from './programma.ts';
import { MAX_BLOCCHI, MAX_PROFONDITA, MAX_VOLTE, contaBlocchi, profondita, ramiDi, visita } from './programma.ts';
import type { Cella, Colore, Mappa } from './tipi.ts';
import { VETTORI, chiave, ruota } from './tipi.ts';

/* ---------------------------------------------------------------- mappe */

/** Controlla la coerenza formale di una mappa. La risolvibilità si dimostra a parte, eseguendo una soluzione. */
export function validaMappa(m: Mappa): string[] {
  const errori: string[] = [];
  const err = (t: string): void => void errori.push(`${m.id}: ${t}`);
  const dentro = (c: Cella): boolean =>
    Number.isInteger(c.x) && Number.isInteger(c.y) && c.x >= 0 && c.y >= 0 && c.x < m.larghezza && c.y < m.altezza;

  const occupate = new Map<string, string>();
  const occupa = (c: Cella, nome: string): void => {
    if (!dentro(c)) err(`${nome} è fuori mappa in (${chiave(c)})`);
    const altro = occupate.get(chiave(c));
    if (altro) err(`${nome} e ${altro} occupano la stessa cella (${chiave(c)})`);
    occupate.set(chiave(c), nome);
  };

  occupa(m.partenza, 'partenza');
  occupa(m.molo, 'molo');
  m.isole.forEach((c) => occupa(c, 'isola'));
  m.barriere.forEach((b) => occupa(b, `barriera ${b.id}`));
  m.boe.forEach((b) => occupa(b, `boa ${b.id}`));
  m.correnti.forEach((c) => occupa(c, `corrente ${c.id}`));

  const zone = new Set<string>();
  for (const s of m.sommergibili) {
    if (!dentro(s)) err(`sommergibile ${s.id} fuori mappa`);
    if (!s.zona.length) err(`sommergibile ${s.id} senza zona`);
    // Il sommergibile può stare nella propria zona, ma non su altri oggetti.
    if (occupate.has(chiave(s))) err(`sommergibile ${s.id} sopra ${occupate.get(chiave(s))}`);
    for (const z of s.zona) {
      if (!dentro(z)) err(`zona di ${s.id} fuori mappa in (${chiave(z)})`);
      if (occupate.has(chiave(z))) err(`zona di ${s.id} sopra ${occupate.get(chiave(z))}`);
      zone.add(chiave(z));
    }
  }

  const ids = [...m.boe, ...m.barriere, ...m.sommergibili, ...m.correnti].map((o) => o.id);
  if (new Set(ids).size !== ids.length) err('identificativi ripetuti');

  for (const b of m.boe) {
    const e = b.effetto;
    if (!e) continue;
    if (e.tipo === 'chiave' && !m.barriere.some((x) => x.id === e.barriera)) err(`boa ${b.id}: barriera inesistente`);
    if ((e.tipo === 'scudo' || e.tipo === 'allarme') && !m.sommergibili.some((x) => x.id === e.sommergibile)) {
      err(`boa ${b.id}: sommergibile inesistente`);
    }
    if (e.tipo === 'inversione' && (!e.correnti.length || e.correnti.some((c) => !m.correnti.some((x) => x.id === c)))) {
      err(`boa ${b.id}: correnti inesistenti`);
    }
  }

  // Nessuna catena di correnti, in nessuno dei due versi.
  const celleCorrenti = new Set(m.correnti.map(chiave));
  for (const c of m.correnti) {
    for (const verso of [c.verso, ruota(c.verso, 2)]) {
      const v = VETTORI[verso]!;
      if (celleCorrenti.has(chiave({ x: c.x + v.x, y: c.y + v.y }))) err(`corrente ${c.id}: la spinta finisce su un'altra corrente`);
    }
  }

  const tappe = m.boe.filter((b) => b.tappa);
  if (!tappe.length) err('nessuna tappa obbligatoria');
  if (m.obiettivo.tipo === 'sequenza') {
    const serve = new Map<Colore, number>();
    for (const c of m.obiettivo.colori) serve.set(c, (serve.get(c) ?? 0) + 1);
    if (m.obiettivo.colori.length !== tappe.length) err('la sequenza non coincide con il numero di tappe');
    for (const [c, n] of serve) {
      if (tappe.filter((b) => b.colore === c).length < n) err(`servono ${n} boe distinte di colore ${c}`);
    }
  }
  return errori;
}

/* ------------------------------------------------------------ programmi */

export type CodiceProblema =
  | 'vuoto' | 'ramoVuoto' | 'volte' | 'nonDisponibile' | 'colore' | 'limite' | 'troppi' | 'profondo';

export interface Problema {
  readonly codice: CodiceProblema;
  readonly blocco: string | null;
  readonly ramo?: NomeRamo;
  readonly testo: string;
}

export interface RegoleProgramma {
  readonly blocchi: readonly TipoBlocco[];
  readonly limiteBlocchi?: number;
}

/** Controlla tutto l'albero, compresi i rami che potrebbero non essere mai percorsi. */
export function validaProgramma(p: Programma, regole: RegoleProgramma): Problema[] {
  const problemi: Problema[] = [];
  if (!p.length) {
    problemi.push({ codice: 'vuoto', blocco: null, testo: 'Il programma è vuoto. Aggiungi almeno un blocco.' });
    return problemi;
  }
  for (const b of visita(p)) {
    if (!regole.blocchi.includes(b.tipo)) {
      problemi.push({ codice: 'nonDisponibile', blocco: b.id, testo: 'Questo comando non è disponibile in questa missione.' });
    }
    if (b.tipo === 'ripeti' && (!Number.isInteger(b.volte) || b.volte < 1 || b.volte > MAX_VOLTE)) {
      problemi.push({ codice: 'volte', blocco: b.id, testo: `Scegli un numero di volte da 1 a ${MAX_VOLTE}.` });
    }
    for (const r of ramiDi(b)) {
      if (!r.lista.length) problemi.push({ codice: 'ramoVuoto', blocco: b.id, ramo: r.nome, testo: testoRamoVuoto(b, r.nome) });
    }
  }
  const costo = contaBlocchi(p);
  if (regole.limiteBlocchi !== undefined && costo > regole.limiteBlocchi) {
    problemi.push({
      codice: 'limite', blocco: null,
      testo: `Hai usato ${costo} blocchi, ma qui il massimo è ${regole.limiteBlocchi}. Cerca una parte che si ripete e mettila dentro un Ripeti.`,
    });
  }
  if (costo > MAX_BLOCCHI) problemi.push({ codice: 'troppi', blocco: null, testo: `Un programma può avere al massimo ${MAX_BLOCCHI} blocchi.` });
  if (profondita(p) > MAX_PROFONDITA) {
    problemi.push({ codice: 'profondo', blocco: null, testo: `Puoi mettere al massimo ${MAX_PROFONDITA} contenitori uno dentro l’altro.` });
  }
  return problemi;
}

function testoRamoVuoto(b: Blocco, ramo: NomeRamo): string {
  if (b.tipo === 'seAltrimenti') {
    return ramo === 'allora' ? 'La prima parte del Se è vuota. Metti almeno un blocco.' : 'La parte Altrimenti è vuota. Metti almeno un blocco.';
  }
  return b.tipo === 'se' ? 'Il Se è vuoto. Metti almeno un blocco al suo interno.' : 'Il Ripeti è vuoto. Metti almeno un blocco al suo interno.';
}
