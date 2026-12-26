import type { Evento, GiroAttivo, Stato } from '../nucleo/interprete.ts';
import type { Blocco, Programma, TipoBlocco } from '../nucleo/programma.ts';
import { trovaBlocco } from '../nucleo/programma.ts';
import type { Colore, Mappa } from '../nucleo/tipi.ts';
import { NOMI_DIREZIONE } from '../nucleo/tipi.ts';

export const NOME_BLOCCO: Readonly<Record<TipoBlocco, string>> = {
  avanza: 'Avanza', sinistra: 'Gira a sinistra', destra: 'Gira a destra', ripeti: 'Ripeti … volte',
  cerca: 'Avanza fino a boa o porto', se: 'Se la boa è …', seAltrimenti: 'Se la boa è … / Altrimenti', finoAlPorto: 'Ripeti fino al porto',
};

export function nomeBlocco(b: Blocco): string {
  if (b.tipo === 'ripeti') return `Ripeti ${b.volte} ${b.volte === 1 ? 'volta' : 'volte'}`;
  if (b.tipo === 'se') return `Se la boa è ${b.colore}`;
  if (b.tipo === 'seAltrimenti') return `Se la boa è ${b.colore} / Altrimenti`;
  return NOME_BLOCCO[b.tipo];
}

export const plurale = (n: number, uno: string, molti: string): string => `${n} ${n === 1 ? uno : molti}`;

export const testoGiro = (g: GiroAttivo): string => (g.totale === null ? `Giro ${g.giro}` : `Giro ${g.giro} di ${g.totale}`);

export interface Racconto {
  readonly titolo: string;
  readonly note: readonly string[];
}

/** Che cosa è appena successo, con parole concrete e solo le informazioni che servono. */
export function racconta(e: Evento, p: Programma): Racconto {
  const note: string[] = [];
  let titolo = '';
  switch (e.azione) {
    case 'avanza': titolo = 'Avanza di una casella.'; break;
    case 'cerca': titolo = 'Avanza e cerca una boa o il porto.'; break;
    case 'gira': titolo = `Gira sul posto. Ora la prua guarda a ${NOMI_DIREZIONE[e.dopo.prua]}.`; break;
    case 'spinta': titolo = 'La corrente spinge la barca. La prua non cambia.'; break;
    case 'ciclo': titolo = e.giri.at(-1)?.totale === null ? 'Non è ancora al porto: si ripete.' : 'Comincia un nuovo giro.'; break;
    case 'condizione': {
      const l = e.lettura!;
      titolo = l.boa === null ? `La boa è ${l.atteso}? Qui non c’è nessuna boa.` : `La boa è ${l.atteso}? ${l.vera ? 'Sì.' : `No, è ${l.boa}.`}`;
      note.push(l.vera ? 'Condizione vera' : 'Condizione falsa');
      note.push(l.ramo === 'oltre' ? 'Salta i blocchi del Se' : l.ramo === 'altrimenti' ? 'Esegue Altrimenti' : 'Esegue i blocchi del Se');
      break;
    }
    case 'fine': titolo = 'I blocchi sono finiti.'; break;
    case 'limite': titolo = 'La barca si ferma: troppe mosse.'; break;
  }
  for (const c of e.cambiamenti) {
    switch (c.tipo) {
      case 'tappa': note.push('Boa convalidata'); break;
      case 'portoAperto': note.push('Il porto si apre'); break;
      case 'barriera': note.push('La chiusa si apre'); break;
      case 'scudoAcceso': note.push('Sonar spento per 3 passi'); break;
      case 'scudoConsumato': note.push(c.restano ? `Protezione per ${c.restano === 1 ? 'ancora 1 passo' : `altri ${c.restano} passi`}` : 'Protezione finita: sonar attivo'); break;
      case 'allarme': note.push('Sirena! La protezione è annullata'); break;
      case 'inversione': note.push('Le correnti cambiano verso'); break;
      case 'corrente': note.push(`Prossima mossa: la corrente spinge verso ${NOMI_DIREZIONE[c.verso]}`); break;
    }
  }
  const giri = e.giri.filter((g) => trovaBlocco(p, g.blocco)).map(testoGiro);
  if (giri.length) note.unshift(giri.join(', '));
  return { titolo, note };
}

const LATO = (m: Mappa, x: number, y: number): string => (y >= m.altezza ? 'nord' : y < 0 ? 'sud' : x < 0 ? 'ovest' : 'est');
const elenco = (v: string[]): string => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} e ${v.at(-1)}`);

/** «manca una boa blu», «mancano 2 boe blu e una boa gialla». */
export function boeMancanti(m: Mappa, ids: readonly string[]): string {
  const conta = new Map<Colore, number>();
  for (const id of ids) {
    const c = m.boe.find((b) => b.id === id)!.colore;
    conta.set(c, (conta.get(c) ?? 0) + 1);
  }
  const plur: Record<Colore, string> = { blu: 'blu', gialla: 'gialle', verde: 'verdi', rossa: 'rosse', viola: 'viola' };
  return `${ids.length === 1 ? 'manca' : 'mancano'} ancora ` + elenco([...conta].map(([c, n]) => (n === 1 ? `una boa ${c}` : `${n} boe ${plur[c]}`)));
}

export interface Spiegazione {
  readonly titolo: string;
  readonly testo: string;
}

/** Perché la prova si è fermata. Descrive la causa, non la correzione. */
export function spiegaEsito(e: Evento, prima: Stato, m: Mappa, p: Programma): Spiegazione {
  const s = e.esito!;
  switch (s.tipo) {
    case 'arrivo': return { titolo: 'Attracco riuscito', testo: `La barca è al molo dopo ${plurale(e.stato.avanzamenti, 'avanzamento', 'avanzamenti')}.` };
    case 'bordo': return { titolo: 'Affondata al largo', testo: `${e.azione === 'spinta' ? 'La corrente ha spinto la barca fuori' : 'La barca è uscita'} dalla mappa, verso ${LATO(m, s.cella.x, s.cella.y)}. Lì ci sono i sommergibili, e uno l’ha colpita.` };
    case 'ostacolo': return { titolo: 'Contro un’isola', testo: e.azione === 'spinta' ? 'La corrente ha spinto la barca contro la terra.' : 'La casella davanti alla prua era terra, non mare.' };
    case 'barriera': return { titolo: 'Chiusa sbarrata', testo: 'La barca ha trovato le porte chiuse. Le apre la boa con la chiave.' };
    case 'attacco': {
      const finita = prima.usate.some((id) => m.boe.find((b) => b.id === id)?.effetto?.tipo === 'scudo');
      const sirena = prima.usate.some((id) => m.boe.find((b) => b.id === id)?.effetto?.tipo === 'allarme');
      return {
        titolo: 'Colpita dal sommergibile',
        testo: sirena ? 'La sirena aveva annullato la protezione, e la barca è entrata nella zona sorvegliata.'
          : finita ? 'I 3 passi protetti erano finiti, e la barca è entrata in un’altra casella sorvegliata.'
            : 'La barca è entrata nella zona tratteggiata con il sonar attivo.',
      };
    }
    case 'ordine': {
      const seconda = prima.tappe.some((id) => m.boe.find((b) => b.id === id)?.colore === s.trovato);
      return { titolo: 'Boa fuori ordine', testo: `Aspettavi una boa ${s.atteso}. Hai toccato una ${seconda ? 'seconda ' : ''}${s.trovato}.` };
    }
    case 'portoChiuso': return { titolo: 'Porto ancora chiuso', testo: `La barca è al molo, ma ${boeMancanti(m, s.mancanti!)}.` };
    case 'esaurito':
      return s.mancanti?.length
        ? { titolo: 'I blocchi sono finiti', testo: `La barca si è fermata in mare e ${boeMancanti(m, s.mancanti)}.` }
        : { titolo: 'I blocchi sono finiti', testo: 'Il porto è aperto, ma la barca si è fermata prima di arrivare al molo.' };
    case 'limite': {
      const b = trovaBlocco(p, e.blocco);
      return { titolo: 'Troppe mosse', testo: `«${b ? nomeBlocco(b) : 'Il programma'}» continua a ripetere senza portare la barca al molo.` };
    }
  }
}
