import type { Missione } from '../campagna/catalogo.ts';
import { ARCIPELAGHI, MISSIONI, missionePerId } from '../campagna/catalogo.ts';
import type { Dati, Preferenze } from '../dati/salvataggio.ts';
import { leggiDati, riepilogo } from '../dati/salvataggio.ts';
import type { Archivio } from '../dati/archivio.ts';
import type { Programma } from '../nucleo/programma.ts';
import { contaBlocchi, impronta } from '../nucleo/programma.ts';
import { programmaFermo } from './blocchi.ts';
import { avviso, conferma, finestra } from './dialoghi.ts';
import { bottone, h, icona, svg } from './dom.ts';
import { ONDA, SALVAGENTE } from './figure.ts';
import { medagliere } from './gioco.ts';
import { miniatura } from './miniatura.ts';
import { plurale } from './testi.ts';

export interface Navigazione {
  readonly archivio: Archivio;
  casa(): void;
  missioni(): void;
  opzioni(): void;
  apri(id: string): void;
  rivedi(m: Missione, p: Programma): void;
  carica(m: Missione, p: Programma, nome: string): void;
  preferenze(p: Partial<Preferenze>): void;
  /** Progressi sostituiti: tutto va riletto. */
  ricarica(): void;
}

const TESTI_PROBLEMA = {
  illeggibile: 'I progressi salvati in questo browser non si leggono. Non li ho toccati. Puoi giocare, ma quello che fai ora è temporaneo.',
  futura: 'I progressi salvati vengono da una versione più nuova del gioco. Non li ho toccati. Puoi giocare, ma quello che fai ora è temporaneo.',
  nonDisponibile: 'Questo browser non permette di salvare. Puoi giocare, ma chiudendo la pagina i progressi si perdono.',
  piena: 'La memoria del browser è piena. Da ora i progressi sono temporanei.',
} as const;

export function scarica(nome: string, testo: string): void {
  const url = URL.createObjectURL(new Blob([testo], { type: 'application/json' }));
  const a = h('a', { href: url, download: nome }) as HTMLAnchorElement;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const nomeFile = (): string => `rotta-sicura-${new Date().toISOString().slice(0, 10)}.json`;

/** Avviso di salvataggio temporaneo, con una via d'uscita concreta. */
export function avvisoSalvataggio(a: Archivio): HTMLElement | null {
  if (!a.problema) return null;
  return h('div.temporaneo', { role: 'status' }, h('p', null, TESTI_PROBLEMA[a.problema]),
    h('div', null,
      bottone('Esporta i progressi', () => scarica(nomeFile(), a.esporta()), { icona: 'scarica' }),
      a.originale !== null ? bottone('Scarica i dati originali', () => scarica('rotta-sicura-originale.json', a.originale!), { classe: 'piatto' }) : null));
}

/* ------------------------------------------------------------------ porto */

export function schermataCasa(n: Navigazione, palco: HTMLElement): HTMLElement {
  const d = n.archivio.dati;
  const nuovo = d.ultimaMissione === null;
  const ultima = d.ultimaMissione ? missionePerId(d.ultimaMissione)! : null;
  return h('section.casa', { dati: { mare: '' } },
    h('div.scena-casa', null, palco),
    h('h1.insegna', { 'aria-label': 'Rotta sicura' }, h('span', { 'aria-hidden': 'true' }, 'R', svg(SALVAGENTE), 'tta'), h('span', { 'aria-hidden': 'true' }, 'sicura'), svg(ONDA)),
    h('p.sottotitolo', null, 'Scrivi il programma, poi lascia andare la barca.'),
    h('div.invito', null,
      nuovo
        ? h('div.scelte', null,
          bottone('Impara a guidare', () => n.apri('m00'), { icona: 'ancora', classe: 'salpa' }),
          bottone('Vai alla missione 1', () => n.apri('m01'), { icona: 'parti' }),
          bottone('Impostazioni', () => n.opzioni(), { icona: 'opzioni' }))
        : h('div.scelte', null,
          bottone(`Continua:\n${ultima!.titolo}`, () => n.apri(ultima!.id), { icona: 'parti', classe: 'salpa', etichetta: `Continua: ${ultima!.titolo}` }),
          bottone('Scelta missione', () => n.missioni(), { icona: 'carta' }),
          bottone('Impostazioni', () => n.opzioni(), { icona: 'opzioni' })),
      nuovo ? null : totali(d),
      avvisoSalvataggio(n.archivio)));
}

function totali(d: Dati): HTMLElement {
  const { completate, premi } = riepilogo(d);
  return h('p.progresso', null, icona('trofeo'), h('span', null, `${plurale(completate, 'missione', 'missioni')} su 16, ${plurale(premi, 'riconoscimento', 'riconoscimenti')} su 48`));
}

const testa = (titolo: string, n: Navigazione, altro: Node | null = null): HTMLElement =>
  h('header.barra.semplice', null,
    h('div.targa', null, bottone('', () => n.casa(), { icona: 'casa', etichetta: 'Torna al menu', classe: 'casa' }), h('h1', null, titolo)),
    altro);

/* ------------------------------------------------------- scelta missione */

export function schermataMissioni(n: Navigazione): HTMLElement {
  const d = n.archivio.dati;
  const scuola = MISSIONI[0]!;
  return h('section.elenco', null, testa('Scelta missione', n, totali(d)),
    h('div.scorri', null,
      h('div.avvio', null,
        h('button.scuola', { type: 'button', onclick: () => n.apri(scuola.id), dati: { missione: scuola.id } },
          svg(miniatura(scuola.mappe[0]!, { titolo: '' })),
          h('span', null, h('strong', null, 'Scuola di bordo'), h('span', null, d.missioni.m00!.completata ? 'Completata. Puoi rifarla quando vuoi.' : 'Impara a guidare la barca in pochi minuti.'))),
        tastoSoluzioni(n, scuola, d)),
      ...ARCIPELAGHI.map((a) => h(`section.arcipelago.${a.id}`, null,
        h('header', null, h('h2', null, a.nome), h('p', null, a.descrizione)),
        h('ol.rotta', null, MISSIONI.filter((m) => m.arcipelago === a.id).map((m) => tappa(n, m, d)))))));
}

function tappa(n: Navigazione, m: Missione, d: Dati): HTMLElement {
  const s = d.missioni[m.id]!;
  const stato = s.completata ? 'completata' : s.sbloccata ? 'aperta' : 'chiusa';
  return h(`li.${stato}`, null,
    h('button.tappa', {
      type: 'button', disabled: !s.sbloccata, onclick: () => n.apri(m.id), dati: { missione: m.id },
      'aria-label': `Missione ${m.numero}, ${m.titolo}: ${stato}`,
    },
    h('span.vignetta', null, s.sbloccata ? svg(miniatura(m.mappe[0]!, { titolo: '' })) : icona('lucchetto'), h('b', null, String(m.numero))),
    h('strong', null, m.titolo),
    s.completata ? medagliere(m, s.premi, [], false) : h('span.stato', null, s.sbloccata ? 'Da completare' : `Si apre dopo la ${m.numero - 1}`)),
    tastoSoluzioni(n, m, d));
}

const tastoSoluzioni = (n: Navigazione, m: Missione, d: Dati): HTMLElement | null =>
  d.missioni[m.id]!.migliore ? bottone('Soluzioni', () => soluzioni(n, m, d), { icona: 'libro', classe: 'libro', etichetta: `Soluzioni: ${m.titolo}` }) : null;

/** Le soluzioni salvate di una missione: si rivedono in sola lettura o si riportano nell'editor. */
function soluzioni(n: Navigazione, m: Missione, d: Dati): void {
  const { migliore, ultima, bozza } = d.missioni[m.id]!;
  const diverse = impronta(migliore!.programma) !== impronta(ultima!.programma);
  const corpo = h('div.soluzioni');
  const chiudi = finestra(`Soluzioni: ${m.titolo}`, [
    corpo,
    bozza?.length ? h('p.nota', null, `Nell’editor c’è una bozza di ${plurale(contaBlocchi(bozza), 'blocco', 'blocchi')}.`) : '',
  ], { classe: 'spiegazione' });
  const opzione = (titolo: string, s: { programma: Programma; costo: number }, nome: string): HTMLElement =>
    h('div.soluzione', null, h('h3', null, titolo), h('p', null, plurale(s.costo, 'blocco', 'blocchi')), programmaFermo(s.programma),
      h('div.azioni', null,
        bottone('Rivedi la traversata', () => { chiudi(); n.rivedi(m, s.programma); }, { icona: 'occhio', classe: 'primario' }),
        bottone('Carica nell’editor', () => { chiudi(); n.carica(m, s.programma, nome); }, { icona: 'carica' })));
  corpo.append(opzione(diverse ? 'La migliore' : 'La tua soluzione', migliore!, 'la soluzione migliore'));
  if (diverse) corpo.append(opzione('L’ultima che ha vinto', ultima!, 'l’ultima soluzione'));
}

/* ----------------------------------------------------------- impostazioni */

export function finestraAudio(n: Navigazione, mancanti: ReadonlySet<string>): void {
  finestra('Audio', [pannelloAudio(n, mancanti)], { classe: 'stretta' });
}

function pannelloAudio(n: Navigazione, mancanti: ReadonlySet<string>): HTMLElement {
  const p = n.archivio.dati.preferenze;
  const cursore = (nome: string, chiave: 'musica' | 'effetti'): HTMLElement => {
    const uscita = h('output', null, `${Math.round(p[chiave] * 100)}%`);
    return h('label.cursore', null, h('span', null, nome), h('input', {
      type: 'range', min: 0, max: 100, step: 5, value: Math.round(p[chiave] * 100), name: chiave,
      oninput: (e: Event) => {
        const v = Number((e.target as HTMLInputElement).value);
        uscita.textContent = `${v}%`;
        n.preferenze({ [chiave]: v / 100 });
      },
    }), uscita);
  };
  return h('div.audio', null,
    h('label.interruttore', null, h('input', { type: 'checkbox', checked: !p.muto, name: 'suoni', onchange: (e: Event) => n.preferenze({ muto: !(e.target as HTMLInputElement).checked }) }), h('span', null, 'Suoni accesi')),
    cursore('Musica', 'musica'), cursore('Effetti', 'effetti'),
    mancanti.size ? h('p.nota', null, 'Alcuni suoni non sono disponibili. Il gioco funziona lo stesso: ogni suono ha anche un segno visibile.') : null);
}

export function finestraOpzioni(n: Navigazione, mancanti: ReadonlySet<string>): void {
  const a = n.archivio;
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, 'aria-label': 'File dei progressi da importare' }) as HTMLInputElement;
  let chiudi = (): void => {};
  file.addEventListener('change', () => {
    const f = file.files?.[0];
    file.value = '';
    if (f) void importa(n, f).then((fatto) => { if (fatto) chiudi(); });
  });
  chiudi = finestra('Impostazioni', [
    h('section', null, h('h3', null, 'Audio'), pannelloAudio(n, mancanti)),
    h('section', null, h('h3', null, 'Mappa'), h('label.interruttore', null, h('input', { type: 'checkbox', checked: a.dati.preferenze.griglia, onchange: (e: Event) => n.preferenze({ griglia: (e.target as HTMLInputElement).checked }) }), h('span', null, 'Mostra la griglia'))),
    h('section', null, h('h3', null, 'Progressi'),
      h('p', null, 'I progressi restano in questo browser, su questo dispositivo. Prima di cambiare dispositivo o indirizzo, o di cancellare i dati del browser, esporta una copia.'),
      avvisoSalvataggio(a),
      h('div.azioni', null,
        bottone('Esporta i progressi', () => { scarica(nomeFile(), a.esporta()); avviso('Copia dei progressi esportata.'); }, { icona: 'scarica' }),
        bottone('Importa i progressi', () => file.click(), { icona: 'carica' }), file,
        bottone('Azzera i progressi', () => void azzera(n).then((fatto) => { if (fatto) chiudi(); }), { icona: 'cestino', classe: 'pericolo-lieve' }))),
    h('section.crediti', null, h('h3', null, 'Rotta sicura'), h('p', null, 'Gioco libero, con licenza GNU GPL versione 3 e senza alcuna garanzia. Grafica, musica ed effetti sono originali. Caratteri Andika e Baloo 2, licenza SIL OFL. Scena 3D con Three.js, licenza MIT. ',
      h('a', { href: 'https://github.com/danielefiungo/rotta-sicura', target: '_blank', rel: 'noopener' }, 'Codice sorgente'), ', ',
      h('a', { href: `${import.meta.env.BASE_URL}licenze.txt`, target: '_blank', rel: 'noopener' }, 'testi delle licenze'), '.')),
  ], { classe: 'opzioni' });
}

const descrivi = (d: Dati): string => {
  const r = riepilogo(d);
  return `${plurale(r.completate, 'missione completata', 'missioni completate')}, ${plurale(r.premi, 'riconoscimento', 'riconoscimenti')}, ${plurale(r.bozze, 'bozza', 'bozze')}`;
};

async function importa(n: Navigazione, f: File): Promise<boolean> {
  let nuovi: Dati;
  try {
    nuovi = leggiDati(await f.text());
  } catch (e) {
    finestra('File non importato', [h('p', null, (e as Error).message), h('p', null, 'I tuoi progressi non sono cambiati.')], { classe: 'stretta', pulsanti: (c) => [bottone('Va bene', c, { classe: 'primario' })] });
    return false;
  }
  const ok = await conferma('Sostituire i progressi?', [
    h('p', null, h('strong', null, 'Nel file: '), `${descrivi(nuovi)}.`),
    h('p', null, h('strong', null, 'Adesso: '), `${descrivi(n.archivio.dati)}.`),
    h('p', null, 'I progressi di adesso verranno sostituiti da quelli del file.'),
  ], 'Sostituisci');
  if (!ok) return false;
  n.archivio.sostituisci(nuovi);
  n.ricarica();
  avviso('Progressi importati.');
  return true;
}

async function azzera(n: Navigazione): Promise<boolean> {
  const ok = await conferma('Azzerare i progressi?', [
    h('p', null, `Perderai ${descrivi(n.archivio.dati)}.`),
    h('p', null, 'Le preferenze audio restano. Se vuoi conservare una copia, esportala prima.'),
  ], 'Azzera tutto', 'Annulla', true);
  if (!ok) return false;
  n.archivio.azzera();
  n.ricarica();
  avviso('Progressi azzerati.');
  return true;
}
