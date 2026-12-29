import type { NomeEffetto, Suono } from '../audio/suono.ts';
import type { Missione } from '../campagna/catalogo.ts';
import { MISSIONI, SCOPERTA } from '../campagna/catalogo.ts';
import type { Archivio } from '../dati/archivio.ts';
import type { Guadagno, Premi } from '../dati/salvataggio.ts';
import { registraVittoria } from '../dati/salvataggio.ts';
import { Editor, listaIn } from '../editor/modello.ts';
import type { NomeIcona } from '../grafica/icone.ts';
import type { Evento, Stato } from '../nucleo/interprete.ts';
import { boaIn, esegui, prossimoAtteso, statoAl, statoIniziale } from '../nucleo/interprete.ts';
import type { Programma } from '../nucleo/programma.ts';
import { contaBlocchi, numeri, trovaBlocco } from '../nucleo/programma.ts';
import type { Cella, Colore, Mappa } from '../nucleo/tipi.ts';
import { DURATA_SCUDO } from '../nucleo/tipi.ts';
import { validaProgramma } from '../nucleo/validatore.ts';
import { ControlloProva } from '../prova/controllo.ts';
import type { Velocita } from '../prova/controllo.ts';
import { programmaFermo, segnoBoa } from './blocchi.ts';
import { avviso, conferma, finestra } from './dialoghi.ts';
import { bottone, h, icona, svg, rinnova, svuota } from './dom.ts';
import { CAPITANO, pavese } from './figure.ts';
import type { PassoGuida } from './guida.ts';
import { guidaPer } from './guida.ts';
import { miniatura } from './miniatura.ts';
import type { Palco } from './palco.ts';
import { PannelloEditor } from './pannelloEditor.ts';
import { nomeBlocco, plurale, racconta, spiegaEsito, testoGiro } from './testi.ts';

export interface Servizi {
  readonly archivio: Archivio;
  readonly suono: Suono;
  readonly palco: Palco;
  casa(): void;
  /** Torna alla scelta missione, con la missione indicata in vista. */
  missioni(id: string): void;
  apriMissione(id: string): void;
  audio(): void;
}

type Fase = 'pianifica' | 'prova' | 'esito' | 'rivedi' | 'revisione';

const PREMI: readonly { chiave: keyof Premi; nome: string; icona: NomeIcona }[] = [
  { chiave: 'capitano', nome: 'Capitano', icona: 'ancora' },
  { chiave: 'navigatore', nome: 'Navigatore', icona: 'stella' },
  { chiave: 'programmatore', nome: 'Programmatore', icona: 'trofeo' },
];

export const testoPremio = (m: Missione, k: keyof Premi): string =>
  k === 'capitano' ? 'Completa la missione.' : k === 'navigatore' ? `Vinci con al massimo ${m.soglia} blocchi.` : m.sfida.testo;

export function medagliere(m: Missione, premi: Premi, nuovi: readonly (keyof Premi)[] = [], testi = true): HTMLElement {
  return h('ul.premi', null, PREMI.map((p) => h(`li.${p.chiave}${premi[p.chiave] ? '.preso' : ''}${nuovi.includes(p.chiave) ? '.nuovo' : ''}`, testi ? null : { 'aria-label': `${p.nome}: ${premi[p.chiave] ? 'ottenuto' : 'da ottenere'}`, title: p.nome },
    h('span.medaglia', null, icona(p.icona)),
    testi ? h('span', null, h('strong', null, p.nome, premi[p.chiave] ? h('small', null, nuovi.includes(p.chiave) ? 'appena ottenuto' : 'ottenuto') : null), h('span.criterio', null, testoPremio(m, p.chiave))) : null)));
}

/** Schermata di gioco: pianificazione, prova, esito e revisione della stessa missione. */
export class Gioco {
  readonly radice = h('section.gioco', { dati: { mare: '' } });
  private readonly s: Servizi;
  private missione: Missione = MISSIONI[1]!;
  private editor!: Editor;
  private readonly pannello: PannelloEditor;
  private fase: Fase = 'pianifica';
  private controllo: ControlloProva | null = null;
  /** Ultima prova conclusa: resta consultabile fino alla prima modifica. */
  private conclusa: ControlloProva | null = null;
  private guadagno: Guadagno | null = null;
  private vista = 0;
  private indiziVisti = new Map<string, number>();
  private radioAperta = false;
  private legendaAperta = false;
  private guida: readonly PassoGuida[] = [];
  private passoGuida = 0;
  private tornatoIndietro = false;
  private portoVisto = false;
  private sporco = true;
  private ultimaVelocita: Velocita = 1;
  private problemaGenerale = '';
  /** Sul telefono il programma può prendere tutto lo schermo: si ricorda a parte per la stesura e per la prova. */
  private readonly intero = { stesura: false, prova: false };

  private readonly barra = h('header.barra');
  private readonly obiettivi = h('div.obiettivi');
  private readonly cima = h('div.cima');
  private readonly carte = h('div.carte');
  private readonly racconto = h('div.racconto', { role: 'status', 'aria-live': 'polite' });
  private readonly angolo = h('div.angolo');
  private readonly festa = h('div.festa');
  private readonly alto = h('div.alto');
  private readonly intestazione = h('div.intestazione');
  private readonly voce = h('p');
  private readonly tasti = h('div.tasti');
  private readonly dettaglio = h('div.dettaglio', null, this.voce, this.tasti);
  private readonly basso = h('div.basso');

  constructor(s: Servizi) {
    this.s = s;
    this.pannello = new PannelloEditor(() => this.editor, () => s.suono.effetto('incastro'), () => this.disegnaIntestazione());
    this.radice.append(
      this.barra,
      // I comandi stanno sull'acqua, sotto la mappa; durante la prova al loro posto c'è il racconto.
      h('div.mare', null, this.obiettivi, h('div.scena', null, this.cima, this.festa, this.carte), h('div.banco', null, this.pannello.palette, this.racconto)),
      h('aside.plancia', { 'aria-label': 'Postazione di comando' }, h('h2.nascosto', null, 'Il tuo programma'), this.alto, this.pannello.foglio, this.intestazione, this.basso),
    );
  }

  /* ------------------------------------------------------------ apertura */

  apri(m: Missione): void {
    this.prepara(m);
    const salvata = this.s.archivio.dati.missioni[m.id]!;
    this.editor = new Editor(salvata.bozza ?? [], m.colori, (modificato) => this.editorCambiato(modificato));
    this.s.archivio.aggiorna((d) => ({ ...d, ultimaMissione: m.id }));
    this.fase = 'pianifica';
    this.guida = this.s.archivio.dati.tutorial.includes(`guida-${m.id}`) ? [] : guidaPer(m.id, this.s.archivio.dati.tutorial.includes('guida-m00'));
    this.passoGuida = 0;
    this.tuttoNuovo();
    if (!this.s.archivio.dati.tutorial.includes(`novita-${m.id}`)) this.spiegazione();
  }

  /** Rigenera le tracce da una soluzione salvata, in sola lettura. */
  apriRevisione(m: Missione, p: Programma): void {
    this.prepara(m);
    this.editor = new Editor(p, m.colori);
    this.guida = [];
    this.controllo = new ControlloProva(m, p, { cambiato: () => this.provaCambiata() }, true);
    this.fase = 'revisione';
    this.tuttoNuovo();
  }

  private prepara(m: Missione): void {
    this.fermaTutto();
    this.missione = m;
    this.conclusa = null;
    this.guadagno = null;
    this.vista = 0;
    this.radioAperta = false;
    this.legendaAperta = false;
    this.portoVisto = false;
    this.tornatoIndietro = false;
    this.problemaGenerale = '';
    this.intero.stesura = this.intero.prova = false;
    this.pannello.ricomincia();
    this.pannello.problemi = [];
    this.pannello.colori = m.colori;
  }

  chiudi(): void { this.fermaTutto(); }

  private fermaTutto(): void {
    const c = this.controllo;
    this.controllo = null;
    // Una prova conclusa resta consultabile; una interrotta non può più produrre effetti.
    if (c?.finita) c.pausa();
    else c?.chiudi();
    this.s.suono.fermaProva();
    this.s.suono.traversata(false);
    svuota(this.festa);
  }

  /** La scheda è stata nascosta: la prova si ferma e attende una ripresa esplicita. */
  nascosta(): void { this.controllo?.pausa(); }

  ridisegnaBarra(): void { this.disegnaBarra(); }

  /* ----------------------------------------------------------- fotogramma */

  /** Vero mentre la barca si muove: solo allora servono tutti i fotogrammi. */
  get inMoto(): boolean { return this.controllo !== null && (this.controllo.inMoto || this.controllo.animazione !== null); }

  fotogramma(dt: number): void {
    const c = this.controllo;
    if (c) {
      c.avanzaTempo(dt);
      this.suonaDurante(c);
    }
    if (this.controllo?.animazione) {
      const a = this.controllo.animazione;
      this.s.palco.anima(a.evento, a.prima, a.trascorso / a.durata, this.scia(this.controllo));
      this.sporco = true;
    } else if (this.sporco) {
      this.sporco = false;
      this.mostraScena(false);
    }
  }

  private scia(c: ControlloProva): Cella[] {
    const m = c.mappa;
    return [m.partenza, ...c.traccia.eventi.slice(0, c.cursore).filter((e) => e.esito?.tipo !== 'attacco' && (e.prima.x !== e.dopo.x || e.prima.y !== e.dopo.y)).map((e) => e.dopo)];
  }

  private mostraScena(brusco: boolean): void {
    const c = this.controllo;
    const m = this.mappaVista;
    this.s.palco.carica(m, this.missione.arcipelago);
    if (c) this.s.palco.mostra({ stato: c.stato, scia: this.scia(c), evento: c.traccia.eventi[c.cursore - 1] ?? null, inPartenza: c.cursore === 0 }, brusco);
    else this.s.palco.mostra({ stato: statoIniziale(m), scia: [m.partenza], evento: null, inPartenza: true }, brusco);
  }

  private get mappaVista(): Mappa { return this.controllo?.mappa ?? this.missione.mappe[this.vista]!; }
  private get statoVisto(): Stato {
    const c = this.controllo;
    if (!c) return statoIniziale(this.mappaVista);
    const a = c.animazione;
    // Il pannello cambia insieme alla scena: la conseguenza si vede quando la barca è quasi arrivata.
    return a ? (a.trascorso / a.durata > 0.72 ? a.evento.stato : a.prima) : c.stato;
  }

  /* ---------------------------------------------------------------- suoni */

  private suonate = new Set<string>();

  private suonaDurante(c: ControlloProva): void {
    const a = c.animazione;
    const colpita = a?.evento.esito?.tipo === 'attacco' || a?.evento.esito?.tipo === 'bordo';
    const muove = a !== null && ['avanza', 'cerca', 'spinta'].includes(a.evento.azione) && (!colpita || a.trascorso / a.durata < 0.26);
    this.s.suono.motore(muove && !c.revisione ? 1 : 0);
    if (!a) return;
    const t = a.trascorso / a.durata;
    if (t > 0.72 && !this.pannelloAllineato) {
      this.pannelloAllineato = true;
      this.disegnaObiettivi();
    }
    if (!a.nuovo) return;
    if (colpita) {
      if (t > 0.22) this.unaVolta(c, a.evento, 'siluro');
      if (t > 0.57) this.unaVolta(c, a.evento, 'spruzzo');
    }
    if (t > 0.72) this.conseguenze(c, a.evento);
  }
  private pannelloAllineato = false;

  private unaVolta(c: ControlloProva, e: Evento, nome: NomeEffetto): void {
    const k = `${c.indice}:${e.numero}:${nome}`;
    if (this.suonate.has(k)) return;
    this.suonate.add(k);
    this.s.suono.effetto(nome);
  }

  private conseguenze(c: ControlloProva, e: Evento): void {
    const suona = (n: NomeEffetto): void => this.unaVolta(c, e, n);
    for (const x of e.cambiamenti) {
      if (x.tipo === 'portoAperto') suona('porto');
      else if (x.tipo === 'tappa' && !e.stato.portoAperto) suona('boa');
      else if (x.tipo === 'barriera') suona('chiusa');
      else if (x.tipo === 'scudoAcceso') suona('scudo');
      else if (x.tipo === 'scudoConsumato' && x.restano === 0) suona('sonar');
      else if (x.tipo === 'allarme') suona('allarme');
      else if (x.tipo === 'corrente' || x.tipo === 'inversione') suona('corrente');
    }
    if (e.esito?.tipo === 'arrivo') suona(c.ultimaMappa && c.vittoria ? 'vittoria' : 'boa');
    else if (e.esito) suona('errore');
  }

  /* ---------------------------------------------------------------- prova */

  private salpa(soloUnPasso: boolean): void {
    const problemi = validaProgramma(this.editor.programma, this.missione);
    this.pannello.problemi = problemi;
    this.problemaGenerale = problemi.filter((p) => p.blocco === null).map((p) => p.testo).join(' ') || (problemi.length ? 'Un blocco va sistemato prima di partire. È segnato in rosso.' : '');
    if (problemi.length) {
      for (const p of problemi) this.pannello.scopri(p.blocco ?? '');
      this.editor.seleziona(null);
      this.disegnaPlancia();
      const primo = problemi.find((p) => p.blocco !== null);
      if (primo) {
        this.pannello.mostra(primo.blocco!);
        this.pannello.mostraProblema();
      }
      return;
    }
    this.fermaTutto();
    this.conclusa = null;
    this.guadagno = null;
    this.suonate.clear();
    this.s.archivio.completa();
    this.controllo = new ControlloProva(this.missione, this.editor.programma, {
      cambiato: () => this.provaCambiata(),
      compiuto: (e) => this.controllo && this.conseguenze(this.controllo, e),
      conclusa: (v) => this.provaConclusa(v),
    });
    this.controllo.velocita = this.ultimaVelocita;
    this.vista = 0;
    this.fase = 'prova';
    // Alla partenza si guarda la barca.
    this.intero.prova = false;
    this.s.suono.traversata(true);
    this.mostraScena(true);
    this.tuttoNuovo();
    if (soloUnPasso) this.controllo.passo();
    else this.controllo.riprendi();
  }

  private provaCambiata(): void {
    const c = this.controllo;
    if (!c) return;
    this.sporco = true;
    this.pannelloAllineato = false;
    if (this.vista !== c.indice) {
      this.vista = c.indice;
      this.mostraScena(true);
    }
    if (c.stato.portoAperto) this.portoVisto = true;
    this.disegnaCorsa();
  }

  private provaConclusa(vittoria: boolean): void {
    const c = this.controllo!;
    this.conclusa = c;
    this.fase = 'esito';
    this.s.suono.traversata(false);
    this.s.suono.motore(0);
    if (vittoria) {
      const g = registraVittoria(this.s.archivio.dati, this.missione, c.programma, c.tracce);
      const visti = this.missione.numero <= 1 ? [...new Set([...g.dati.tutorial, `guida-${this.missione.id}`])] : g.dati.tutorial;
      this.s.archivio.aggiorna(() => ({ ...g.dati, tutorial: visti }));
      this.guadagno = g;
      this.guida = [];
      this.festa.innerHTML = pavese();
    }
    this.tuttoNuovo();
  }

  /** Torna alla pianificazione con lo stesso programma e la simulazione azzerata. */
  private pianifica(blocco: string | null = null): void {
    const c = this.controllo;
    this.vista = c?.indice ?? this.vista;
    this.fermaTutto();
    this.fase = 'pianifica';
    this.guadagno = null;
    if (blocco && trovaBlocco(this.editor.programma, blocco)) {
      // Se è un contenitore si apre: di solito il numero di volte o ciò che contiene è proprio la cosa da correggere.
      this.pannello.scopri(blocco);
      this.editor.seleziona(blocco);
    }
    this.mostraScena(true);
    this.tuttoNuovo();
    if (blocco) this.pannello.mostra(blocco);
  }

  private rivedi(indice: number, daFine: boolean): void {
    const c = this.conclusa;
    if (!c) return;
    this.controllo = c;
    svuota(this.festa);
    this.fase = 'rivedi';
    this.intero.prova = false;
    this.vista = indice;
    c.apriRevisione(indice, daFine);
    this.mostraScena(true);
    this.tuttoNuovo();
  }

  private tornaAlRisultato(): void {
    const c = this.controllo!;
    this.fase = 'esito';
    c.scegliMappa(c.indice, true);
    this.mostraScena(true);
    this.tuttoNuovo();
  }

  private editorCambiato(modificato: boolean): void {
    if (modificato) {
      // Qualsiasi modifica invalida gli esiti parziali, anche se poi viene annullata.
      this.conclusa = null;
      this.pannello.problemi = [];
      this.problemaGenerale = '';
      const { id } = this.missione;
      const bozza = this.editor.programma;
      this.s.archivio.aggiorna((d) => ({ ...d, missioni: { ...d.missioni, [id]: { ...d.missioni[id]!, bozza } } }), 'traPoco');
      this.disegnaCarte();
    }
    this.disegnaPlancia();
    this.avanzaGuida();
  }

  /** Porta una soluzione salvata nell'editor. Si può annullare. */
  async caricaSoluzione(p: Programma, nome: string): Promise<void> {
    if (this.editor.programma.length && contaBlocchi(this.editor.programma) && JSON.stringify(this.editor.programma) !== JSON.stringify(p)) {
      const ok = await conferma('Caricare la soluzione?', [h('p', null, `Al posto del programma che stai scrivendo metterò ${nome}.`), h('p', null, 'Se cambi idea, tocca Annulla nell’editor.')], 'Carica');
      if (!ok) return;
    }
    if (this.editor.sostituisci(p)) avviso(`Hai caricato ${nome}. Per tornare al programma di prima tocca Annulla.`);
  }

  /* ------------------------------------------------------------- disegno */

  private tuttoNuovo(): void {
    this.radice.dataset.fase = this.fase;
    this.radice.classList.toggle('intero', this.programmaIntero);
    this.disegnaBarra();
    this.disegnaCarte();
    this.disegnaObiettivi();
    this.disegnaPlancia();
    this.disegnaAngolo();
    this.disegnaRacconto();
    // Per ultima: la mappa si misura quando ciò che la circonda ha già preso posto.
    this.disegnaCima();
    this.sporco = true;
    this.avanzaGuida();
  }

  private get programmaIntero(): boolean {
    return this.fase === 'pianifica' ? this.intero.stesura : this.fase !== 'esito' && this.intero.prova;
  }

  /** Solo sul telefono, dove mappa e programma non stanno interi nella stessa schermata. */
  private tastoIntero(): Node {
    const si = this.programmaIntero;
    return bottone(si ? 'Mappa' : 'Vedi tutto', () => {
      this.intero[this.fase === 'pianifica' ? 'stesura' : 'prova'] = !si;
      this.tuttoNuovo();
      this.pannello.ritrova();
    }, { icona: si ? 'carta' : 'intero', etichetta: si ? 'Torna alla mappa' : 'Vedi tutto il programma', classe: 'solo-telefono', dati: { comando: 'intero' } });
  }

  private disegnaCorsa(): void {
    this.disegnaObiettivi();
    this.disegnaCarte();
    this.disegnaRacconto();
    this.segnaAttivo();
    this.disegnaDettaglio();
    this.disegnaAlto();
    this.disegnaBasso();
    this.avanzaGuida();
  }

  private disegnaBarra(): void {
    const m = this.missione;
    const { griglia, muto } = this.s.archivio.dati.preferenze;
    const fuoco = this.barra.contains(document.activeElement) ? document.activeElement!.getAttribute('aria-label') : null;
    svuota(this.barra,
      h('div.targa', null,
        bottone(null, () => this.esci(), { icona: 'casa', etichetta: 'Torna al menu', classe: 'casa' }),
        h('div.titolo', null, h('h1', null, m.numero ? h('span.numero', null, String(m.numero)) : null, m.titolo), h('p', null, m.compito))),
      h('nav.strumenti', { 'aria-label': 'Strumenti' },
        this.fase === 'revisione' ? null : bottone('Chiedi aiuto', () => this.radio(), { icona: 'salvagente', classe: 'radio', premuto: this.radioAperta }),
        h('div.capsula', null,
          bottone(null, () => this.spiegazione(), { icona: 'domanda', etichetta: 'Spiegazione' }),
          bottone(null, () => this.legenda(), { icona: 'carta', etichetta: 'Legenda', premuto: this.legendaAperta }),
          bottone(null, () => this.griglia(), { icona: 'griglia', etichetta: 'Griglia', premuto: griglia }),
          bottone(null, () => this.s.audio(), { icona: muto ? 'muto' : 'volume', etichetta: 'Audio' }))),
      this.angolo);
    if (fuoco) this.barra.querySelector<HTMLElement>(`[aria-label="${fuoco}"]`)?.focus({ preventScroll: true });
  }

  private esci(): void {
    if (this.fase === 'revisione') this.s.missioni(this.missione.id);
    else this.s.casa();
  }

  private griglia(): void {
    const p = this.s.archivio.dati.preferenze;
    this.s.archivio.aggiorna((d) => ({ ...d, preferenze: { ...p, griglia: !p.griglia } }));
    this.s.palco.griglia(!p.griglia);
    this.disegnaBarra();
  }

  private disegnaObiettivi(): void {
    const m = this.mappaVista;
    const s = this.statoVisto;
    const tappa = (c: Colore, fatta: boolean, prossima: boolean): Node =>
      h(`li${fatta ? '.fatta' : ''}${prossima ? '.prossima' : ''}`, { 'aria-label': `Boa ${c}${fatta ? ', convalidata' : prossima ? ', è la prossima' : ', da toccare'}` }, segnoBoa(c), fatta ? icona('spunta', 'ok') : null);
    let elenco: Node[];
    if (m.obiettivo.tipo === 'sequenza') {
      const attesa = prossimoAtteso(m, s) === null ? -1 : s.tappe.length;
      elenco = m.obiettivo.colori.map((c, i) => tappa(c, i < s.tappe.length, i === attesa));
    } else elenco = m.boe.filter((b) => b.tappa).map((b) => tappa(b.colore, s.tappe.includes(b.id), false));
    const effetti: Node[] = [];
    for (const sub of m.sommergibili) {
      const n = s.scudi[sub.id] ?? 0;
      const scudi = m.boe.some((b) => b.effetto?.tipo === 'scudo');
      effetti.push(h(`div.effetto.${n ? 'protetto' : 'sonar'}`, null, icona(n ? 'sonarSpento' : 'sonar'),
        scudi ? h('span.scudi', { 'aria-hidden': 'true' }, Array.from({ length: DURATA_SCUDO }, (_, i) => h(`i${i < n ? '.acceso' : ''}`, null, icona('scudo')))) : null,
        h('span', null, n ? `Protezione: ${plurale(n, 'passo', 'passi')}` : 'Sonar attivo')));
    }
    for (const b of m.barriere) {
      const aperta = s.barriereAperte.includes(b.id);
      effetti.push(h(`div.effetto${aperta ? '.aperta' : ''}`, null, icona(aperta ? 'spunta' : 'chiave'), h('span', null, aperta ? 'Chiusa aperta' : 'Chiusa sbarrata')));
    }
    if (m.correnti.length) effetti.push(h('div.effetto', null, icona('inversione'), h('span', null, s.correntiInvertite.length ? 'Correnti invertite' : 'Correnti: verso iniziale')));
    if (this.controllo) {
      const b = boaIn(m, s);
      effetti.push(h('div.effetto.lettura', null, b ? segnoBoa(b.colore) : icona('occhio'), h('span', null, h('span.prefisso', null, 'Sotto la barca: '), b ? `boa ${b.colore}` : 'mare')));
    }
    svuota(this.obiettivi, h('div.percorso', null,
      h(`ol.tappe${m.obiettivo.tipo === 'sequenza' ? '.fila' : ''}${elenco.length > 7 ? '.molte' : ''}`, { 'aria-label': m.obiettivo.tipo === 'sequenza' ? 'Tappe da toccare in quest’ordine' : 'Tappe da toccare in qualsiasi ordine' }, elenco),
      h(`div.porto${s.portoAperto ? '.aperto' : ''}`, null, icona(s.portoAperto ? 'spunta' : 'lucchetto'), h('span', null, s.arrivata ? 'Barca al molo' : s.portoAperto ? 'Porto aperto' : 'Porto chiuso'))),
    ...effetti);
  }

  private disegnaCima(): void {
    if (this.s.palco.elemento.parentElement !== this.cima) this.cima.replaceChildren(this.s.palco.elemento);
    this.s.palco.adatta();
  }

  /** Miniature delle mappe per le missioni con un programma comune. */
  private disegnaCarte(): void {
    const { mappe } = this.missione;
    this.radice.classList.toggle('piu-mappe', mappe.length > 1);
    if (mappe.length < 2) {
      svuota(this.carte);
      return;
    }
    const prova = this.controllo ?? this.conclusa;
    rinnova(this.carte, this.controllo, mappe.map((m, i) => {
      const esito = this.fase === 'revisione' ? prova?.tracce[i]!.esito : prova?.esitoMostrato(i);
      const inCorso = this.controllo ? this.controllo.indice === i : this.vista === i;
      const libera = this.fase !== 'prova';
      const segno = esito ? h(`span.segno.${esito.tipo === 'arrivo' ? 'ok' : 'no'}`, null, icona(esito.tipo === 'arrivo' ? 'spunta' : 'croce')) : null;
      return h(`button.carta${inCorso ? '.scelta' : ''}`, {
        type: 'button', disabled: !libera, 'aria-pressed': String(inCorso), dati: { carta: String(i) },
        'aria-label': `${m.nome}${esito ? (esito.tipo === 'arrivo' ? ', riuscita' : ', non riuscita') : ''}. ${this.fase === 'pianifica' ? 'Guarda in grande' : 'Rivedi'}`,
        onclick: () => this.scegliCarta(i),
      }, svg(miniatura(m, { titolo: m.nome })), h('span.nome-carta', null, h('span', null, m.nome.replace(/\S+$/, '')), m.nome.split(' ').at(-1)!), segno);
    }));
  }

  private scegliCarta(i: number): void {
    if (this.fase === 'pianifica') {
      this.vista = i;
      this.mostraScena(true);
      this.disegnaCarte();
      this.disegnaObiettivi();
      this.disegnaRacconto();
      this.disegnaAngolo();
    } else if (this.fase === 'esito') this.rivedi(i, this.conclusa!.tracce[i]!.esito.tipo !== 'arrivo');
    else if (this.fase === 'rivedi' || this.fase === 'revisione') {
      this.vista = i;
      this.controllo!.scegliMappa(i);
      this.mostraScena(true);
      this.disegnaCorsa();
    }
  }

  private disegnaRacconto(): void {
    const c = this.controllo;
    if (!c) {
      const nome = this.missione.mappe.length > 1 ? `${this.mappaVista.nome}. ` : '';
      svuota(this.racconto, h('p', null, `${nome}Guarda la mappa, poi scrivi il programma.`));
      return;
    }
    const e = c.eventoCorrente;
    const dove = c.mappe.length > 1 ? h('strong.dove', null, c.mappa.nome) : null;
    if (!e) {
      svuota(this.racconto, dove, h('p', null, c.inMoto ? 'Si parte!' : 'La barca è alla partenza.'));
      return;
    }
    const r = racconta(e, c.programma);
    const passo = this.fase === 'rivedi' || this.fase === 'revisione' ? `Passo ${c.cursore + (c.animazione ? 1 : 0)} di ${c.traccia.eventi.length}` : null;
    const n = numeri(c.programma).get(e.blocco);
    // Finché l'azione è in corso le conseguenze non si anticipano.
    const inCorso = c.animazione !== null && (e.cambiamenti.length > 0 || e.esito !== undefined);
    const note = inCorso ? e.giri.map(testoGiro).slice(0, 1) : r.note;
    const titolo = !inCorso && e.esito && e.esito.tipo !== 'esaurito' && e.esito.tipo !== 'limite'
      ? `${spiegaEsito(e, statoAl(c.traccia, e.numero), c.mappa, c.programma).titolo}.` : r.titolo;
    svuota(this.racconto, dove, h('p', null, n ? h('span.mossa', null, `${n}.`) : null, n ? ` ${titolo}` : titolo), note.length ? h('ul', null, note.map((x) => h('li', null, x))) : null, passo ? h('span.passo', null, passo) : null);
  }

  private segnaAttivo(): void {
    const c = this.controllo;
    const e = c?.eventoCorrente;
    const errore = e?.esito !== undefined && e.esito.tipo !== 'arrivo' && !c?.animazione;
    this.pannello.segna(e?.blocco ? { id: e.blocco, errore, giri: e.giri } : null);
    // Lo stesso numero sta sul blocco, nel racconto e sopra la barca.
    this.s.palco.segna(e?.blocco ? numeri(c!.programma).get(e.blocco) ?? null : null, errore);
  }

  private disegnaPlancia(): void {
    this.pannello.bloccato = this.fase !== 'pianifica';
    this.disegnaAlto();
    this.pannello.disegna();
    this.disegnaIntestazione();
    this.disegnaBasso();
    this.segnaAttivo();
  }

  private disegnaAlto(): void {
    this.alto.className = `alto ${this.fase}`;
    if (this.fase === 'pianifica') {
      const n = this.missione.numero;
      this.pannello.disegnaPalette(this.missione.blocchi, this.missione.blocchi.filter((t) => n > 0 && SCOPERTA[t] === n));
      // Dove la targa non ha posto per il compito, lo dice il foglio ancora vuoto.
      const compito = this.guida[this.passoGuida] || this.editor.programma.length ? null : h('p.compito.solo-telefono', null, this.missione.compito);
      rinnova(this.alto, this.controllo, this.riquadroGuida(), compito);
    } else if (this.fase === 'esito') rinnova(this.alto, this.controllo, this.riquadroGuida(), this.risultato());
    else rinnova(this.alto, this.controllo, this.riquadroGuida());
  }

  private riquadroGuida(): Node | null {
    const p = this.guida[this.passoGuida];
    if (!p) return null;
    return h('div.guida', { role: 'status' }, svg(CAPITANO), h('p', null, p.testo), bottone('Salta la guida', () => this.chiudiGuida(), { classe: 'piatto' }));
  }

  private chiudiGuida(): void {
    this.guida = [];
    const id = `guida-${this.missione.id}`;
    this.s.archivio.aggiorna((d) => ({ ...d, tutorial: [...new Set([...d.tutorial, id])] }));
    this.tuttoNuovo();
  }

  private avanzaGuida(): void {
    for (const x of this.radice.querySelectorAll('.indicato')) x.classList.remove('indicato');
    if (!this.guida.length) return;
    const situazione = {
      programma: this.editor.programma, inProva: this.fase !== 'pianifica', passi: this.controllo?.cursore ?? 0,
      tornatoIndietro: this.tornatoIndietro, portoVisto: this.portoVisto,
    };
    const prima = this.passoGuida;
    while (this.guida[this.passoGuida]?.fatto(situazione)) this.passoGuida++;
    if (prima !== this.passoGuida) this.disegnaAlto();
    const b = this.guida[this.passoGuida]?.bersaglio;
    if (b) this.radice.querySelector(b)?.classList.add('indicato');
  }

  private disegnaIntestazione(): void {
    const p = this.editor.programma;
    const costo = contaBlocchi(p);
    const { limiteBlocchi: limite, soglia } = this.missione;
    const oltre = limite !== undefined && costo > limite;
    const e = this.editor;
    // Annulla resta sotto il dito anche quando la riga si ridisegna.
    const fuoco = this.intestazione.contains(document.activeElement) ? document.activeElement!.getAttribute('aria-label') : null;
    this.intestazione.classList.toggle('con-scelta', this.fase === 'pianifica' && e.selezionato !== null);
    this.disegnaDettaglio();
    svuota(this.intestazione,
      oltre ? h('p.avviso-limite', null, 'Per recuperare spazio cerca blocchi uguali in fila: un Ripeti con dentro il gruppo costa meno.') : null,
      this.dettaglio,
      h('div.costo', null,
        h(`span.conta${oltre ? '.oltre' : ''}`, { 'aria-live': 'polite' }, limite !== undefined ? [`${costo} di ${limite}`, h('span.parola', null, ' blocchi')] : plurale(costo, 'blocco', 'blocchi')),
        h(`span.traguardo${costo > 0 && costo <= soglia ? '.dentro' : ''}`, { title: 'Soglia per il riconoscimento Navigatore' }, icona('stella'), `max ${soglia}`)),
      this.fase === 'pianifica' ? h('div.attrezzi', { role: 'toolbar', 'aria-label': 'Modifica il programma' },
        this.tastoTutto('solo-telefono'),
        bottone(null, () => void e.annulla(), { icona: 'annulla', etichetta: 'Annulla', disattivo: !e.puoAnnullare }),
        bottone(null, () => void e.ripristina(), { icona: 'ripristina', etichetta: 'Ripristina', disattivo: !e.puoRipristinare }),
        bottone('Svuota', () => void e.svuota(), { disattivo: !p.length, classe: 'piatto' })) : null);
    if (fuoco) this.intestazione.querySelector<HTMLElement>(`[aria-label="${fuoco}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }

  /** Apre o chiude insieme pile e contenitori. Non c'è se il programma non ne ha. */
  private tastoTutto(classe = ''): Node | null {
    const aperto = this.pannello.tuttoAperto;
    if (aperto === null) return null;
    return bottone(aperto ? 'Chiudi tutto' : 'Apri tutto', () => (aperto ? this.pannello.chiudiTutto() : this.pannello.apriTutto()), { classe: `piatto ${classe}`.trim() });
  }

  /** Quale blocco è scelto e che cosa se ne può fare, dove andrà il prossimo oppure quale è in corso. */
  private disegnaDettaglio(): void {
    const e = this.editor;
    const p = e.programma;
    const n = numeri(p);
    const scelto = this.fase === 'pianifica' ? e.selezionato : null;
    let testo: [string, string];
    if (this.fase !== 'pianifica') {
      const x = this.controllo?.eventoCorrente;
      const b = x && trovaBlocco(p, x.blocco);
      testo = b ? [`${n.get(b.id)}. ${nomeBlocco(b)}`, x.giri.map((g) => (g.blocco === b.id ? '' : `ripeti ${n.get(g.blocco)}: `) + testoGiro(g).toLowerCase()).join(', ') || 'blocco in corso'] : ['Alla partenza', 'il blocco in corso si accende'];
    } else if (scelto) testo = [`${n.get(scelto)}. ${nomeBlocco(trovaBlocco(p, scelto)!)}`, 'il prossimo va dopo'];
    else if (!p.length) testo = ['Il foglio è vuoto', 'tocca un comando per cominciare'];
    else {
      const { genitore, ramo, indice } = e.punto;
      const seguente = listaIn(p, genitore, ramo)?.[indice];
      const dentro = genitore && trovaBlocco(p, genitore);
      testo = seguente ? [`Aggiungi prima del blocco ${n.get(seguente.id)}`, 'o tocca un blocco per cambiarlo']
        : dentro ? [`Aggiungi dentro il blocco ${n.get(dentro.id)}`, ramo === 'altrimenti' ? 'nella parte Altrimenti' : nomeBlocco(dentro).replace(/ \/.*/, '')]
          : ['Aggiungi in fondo', 'o tocca un blocco per cambiarlo'];
    }
    // Il testo cambia a ogni passo della prova, i tasti no: un clic a metà non va perso.
    svuota(this.voce, h('strong', null, testo[0]), h('span', null, testo[1]));
    rinnova(this.tasti, e, scelto ? h('div.attrezzi', { role: 'toolbar', 'aria-label': 'Modifica il blocco scelto' },
        bottone(null, () => void e.muovi(e.selezionato!, 'su'), { icona: 'prima', etichetta: 'Sposta prima, anche dentro e fuori dai contenitori', disattivo: !e.puoMuovere(scelto, 'su'), dati: { comando: 'su' } }),
        bottone(null, () => void e.muovi(e.selezionato!, 'giu'), { icona: 'dopo', etichetta: 'Sposta dopo, anche dentro e fuori dai contenitori', disattivo: !e.puoMuovere(scelto, 'giu'), dati: { comando: 'giu' } }),
        bottone(null, () => void e.elimina(e.selezionato!), { icona: 'cestino', etichetta: 'Elimina', classe: 'pericolo-lieve', dati: { comando: 'elimina' } })) : this.tastoTutto());
  }

  private disegnaBasso(): void {
    // Un comando appena premuto non deve perdere il fuoco quando la barra si ridisegna.
    const fuoco = (document.activeElement as HTMLElement | null)?.dataset?.comando;
    rinnova(this.basso, this.controllo, ...this.comandi());
    this.basso.className = `basso ${this.fase}`;
    if (fuoco) this.basso.querySelector<HTMLButtonElement>(`[data-comando="${fuoco}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }

  private comandi(): (Node | null)[] {
    const c = this.controllo;
    if (this.fase === 'pianifica') {
      return [
        this.problemaGenerale ? h('p.problema-generale', { role: 'alert' }, this.problemaGenerale) : null,
        this.conclusa ? bottone('Rivedi l’ultima prova', () => this.rivedi(this.vista, this.conclusa!.tracce[this.vista]!.esito.tipo !== 'arrivo'), { icona: 'occhio', classe: 'piatto' }) : null,
        h('div.riga', null,
          bottone('Un passo', () => this.salpa(true), { icona: 'passo', dati: { comando: 'passo' } }),
          this.tastoIntero(),
          bottone('Salpa', () => this.salpa(false), { icona: 'parti', classe: 'salpa', dati: { comando: 'salpa' } })),
      ];
    }
    if (this.fase === 'esito') {
      const vinta = this.guadagno !== null;
      const seguente = vinta ? MISSIONI[this.missione.numero + 1] : undefined;
      const daRivedere = Math.max(0, this.conclusa!.tracce.findIndex((t) => t.esito.tipo !== 'arrivo'));
      const avanti = seguente ? bottone(seguente.numero === 1 ? 'Vai alla missione 1' : 'Prossima missione', () => this.s.apriMissione(seguente.id), { icona: 'parti', classe: 'salpa', dati: { comando: 'prossima' } })
        : vinta ? bottone('Scelta missione', () => this.s.missioni(this.missione.id), { icona: 'carta', classe: 'salpa' }) : null;
      return [h('div.riga', null,
        bottone('Rivedi', () => this.rivedi(vinta ? 0 : daRivedere, !vinta), { icona: 'occhio', dati: { comando: 'rivedi' } }),
        bottone(vinta ? 'Migliora' : 'Riprova', () => this.pianifica(vinta ? null : this.bloccoResponsabile(daRivedere)), { icona: 'annulla', classe: vinta ? '' : 'primario', dati: { comando: 'riprova' } })), avanti];
    }
    if (!c) return [];
    const revisione = this.fase !== 'prova';
    const inMoto = c.inMoto;
    return [
      h('div.riga.trasporto', null,
        bottone('Inizio', () => { c.dallInizio(); }, { icona: 'inizio', etichetta: 'Dall’inizio', disattivo: !c.puoIndietro, dati: { comando: 'inizio' } }),
        bottone('Indietro', () => { this.tornatoIndietro = true; c.indietro(); }, { icona: 'indietro', etichetta: 'Passo indietro', disattivo: !c.puoIndietro, dati: { comando: 'indietro' } }),
        bottone(inMoto ? 'Pausa' : revisione ? 'Riproduci' : 'Riprendi', () => (c.inMoto ? c.pausa() : c.riprendi()), { icona: inMoto ? 'pausa' : 'parti', classe: 'primario', disattivo: !inMoto && revisione && c.aFineTraccia, dati: { comando: 'marcia' } }),
        bottone('Un passo', () => c.passo(), { icona: 'passo', disattivo: !c.puoPasso, dati: { comando: 'passo' } }),
        this.tastoIntero()),
      h('div.riga.sotto', null,
        h('div.velocita', { role: 'group', 'aria-label': 'Velocità' }, ([1, 2, 4] as const).map((v) => bottone(`${v}×`, () => { this.ultimaVelocita = v; c.impostaVelocita(v); }, { premuto: c.velocita === v, etichetta: `Velocità ${v} per`, dati: { comando: `v${v}` } }))),
        this.fase === 'prova' ? bottone('Interrompi', () => this.pianifica(), { icona: 'ferma', dati: { comando: 'interrompi' } })
          : this.fase === 'rivedi' ? [bottone('Torna al risultato', () => this.tornaAlRisultato(), { dati: { comando: 'risultato' } }), bottone('Correggi', () => this.pianifica(c.eventoCorrente?.blocco ?? null), { icona: 'annulla', dati: { comando: 'correggi' } })]
            : bottone('Torna alle missioni', () => this.s.missioni(this.missione.id), { icona: 'carta' })),
    ];
  }

  private bloccoResponsabile(i: number): string | null {
    const e = this.conclusa!.tracce[i]!.eventi.at(-1)!;
    return e.blocco || null;
  }

  /* --------------------------------------------------------------- esito */

  private risultato(): HTMLElement {
    const c = this.conclusa!;
    const m = this.missione;
    const righe = c.tracce.map((t, i) => {
      const e = t.eventi.at(-1)!;
      const x = spiegaEsito(e, statoAl(t, t.eventi.length - 1), c.mappe[i]!, c.programma);
      const b = trovaBlocco(c.programma, e.blocco);
      const ok = t.esito.tipo === 'arrivo';
      // Quando i blocchi finiscono i cicli sono già chiusi: il giro da mostrare è quello dell'ultima azione.
      const giri = (t.esito.tipo === 'esaurito' ? t.eventi.at(-2) ?? e : e).giri.filter((g) => g.blocco !== e.blocco || t.esito.tipo === 'limite').map(testoGiro).join(', ');
      const dove = t.esito.tipo === 'esaurito' ? 'L’ultimo blocco eseguito è il' : 'Si è fermata sul blocco';
      const colpevole = !ok && b ? h('p.colpevole', null, `${dove} ${numeri(c.programma).get(b.id)}: «${nomeBlocco(b)}»${giri ? `, ${giri.toLowerCase()}` : ''}.`) : null;
      return { nome: c.mappe[i]!.nome, ok, x, colpevole };
    });
    if (this.guadagno) {
      const g = this.guadagno;
      const totale = c.tracce.reduce((n, t) => n + t.eventi.at(-1)!.stato.avanzamenti, 0);
      const costo = contaBlocchi(c.programma);
      const nuova = g.sbloccata ? MISSIONI.find((x) => x.id === g.sbloccata)! : null;
      const ultima = m.numero === MISSIONI.length - 1;
      return h('div.risultato.vinto', { role: 'status' },
        h('h2', null, ultima ? 'Hai scritto una regola per tutti i mari!' : m.mappe.length > 1 ? `${m.mappe.length} su ${m.mappe.length}: rotta sicura!` : m.numero ? 'Rotta sicura!' : 'Ora sai guidare!'),
        h('p', null, `${plurale(costo, 'blocco', 'blocchi')}, ${plurale(totale, 'avanzamento', 'avanzamenti')}.${g.primato && m.numero ? ' È il tuo programma più corto.' : ''}`),
        m.numero ? medagliere(m, g.dati.missioni[m.id]!.premi, g.nuoviPremi) : h('p', null, 'La missione 1 ti aspetta. Lì la boa è fuori strada e c’è un sommergibile.'),
        nuova ? h('p.sblocco', null, icona('carta'), `Si apre la missione ${nuova.numero}: ${nuova.titolo}.`) : null);
    }
    const riuscite = righe.filter((r) => r.ok).length;
    return h('div.risultato.perso', { role: 'status' },
      righe.length > 1 ? h('h2', null, `${riuscite} su ${righe.length}`) : h('h2', null, righe[0]!.x.titolo),
      righe.length > 1
        ? h('ul.mappe-esito', null, righe.map((r, i) => h(`li${r.ok ? '.ok' : '.no'}`, null,
          h('span.segno', null, icona(r.ok ? 'spunta' : 'croce')),
          h('div', null, h('strong', null, `${r.nome}: ${r.x.titolo.toLowerCase()}`), r.ok ? null : h('p', null, r.x.testo), r.colpevole),
          bottone('Rivedi', () => this.rivedi(i, !r.ok), { classe: 'piatto', etichetta: `Rivedi ${r.nome}` }))))
        : [h('p', null, righe[0]!.x.testo), righe[0]!.colpevole ?? ''].flat(),
      h('p.incoraggia', null, righe.length > 1 ? 'Serve lo stesso programma su tutte le mappe, nella stessa prova.' : 'Il tuo programma è ancora qui. Rivedi la manovra o correggilo.'));
  }

  /* ----------------------------------------------- spiegazione, radio, legenda */

  spiegazione(): void {
    this.controllo?.pausa();
    const m = this.missione;
    const { esempio } = m;
    const mini = h('div.esempio-mappa', { html: miniatura(esempio.mappa) });
    const blocchi = programmaFermo(esempio.programma);
    const ferma = this.animaEsempio(m, mini, blocchi);
    const id = `novita-${m.id}`;
    finestra(m.numero ? `Missione ${m.numero}: ${m.titolo}` : m.titolo, [
      h('p.compito', null, m.compito),
      h('section.novita', null, h('p', null, m.novita), h('div.esempio', null, mini, h('div', null, blocchi, h('p.didascalia', null, esempio.didascalia)))),
      m.mappe.length > 1 ? h('p.comune', null, `Un solo programma per ${m.mappe.length} mappe. Devono riuscire tutte nella stessa prova.`) : '',
      m.limiteBlocchi ? h('p.comune', null, `Per salpare servono al massimo ${m.limiteBlocchi} blocchi.`) : '',
      m.numero ? h('section', null, h('h3', null, 'I tre riconoscimenti'), medagliere(m, this.s.archivio.dati.missioni[m.id]!.premi)) : '',
    ], {
      classe: 'spiegazione',
      pulsanti: (chiudi) => [bottone(this.fase === 'pianifica' ? 'Al timone' : 'Torna alla prova', chiudi, { classe: 'primario', icona: 'ancora' })],
      allaChiusura: () => {
        ferma();
        if (!this.s.archivio.dati.tutorial.includes(id)) this.s.archivio.aggiorna((d) => ({ ...d, tutorial: [...d.tutorial, id] }));
      },
    });
  }

  /** L'esempio usa lo stesso interprete del gioco e riparte da capo dopo una pausa. */
  private animaEsempio(m: Missione, mini: HTMLElement, blocchi: HTMLElement): () => void {
    const t = esegui(m.esempio.mappa, m.esempio.programma);
    let i = 0;
    const scatto = (): void => {
      const e = t.eventi[i - 1];
      const s = statoAl(t, i);
      const scia: Cella[] = [t.iniziale, ...t.eventi.slice(0, i).map((x) => x.dopo)];
      mini.innerHTML = miniatura(m.esempio.mappa, { stato: s, scia });
      for (const x of blocchi.querySelectorAll('.attivo')) x.classList.remove('attivo');
      if (e && e.azione !== 'fine') blocchi.querySelector(`[data-blocco="${e.blocco}"]`)?.classList.add('attivo');
      i = i >= t.eventi.length + 2 ? 0 : i + 1;
    };
    scatto();
    const timer = setInterval(scatto, 800);
    return () => clearInterval(timer);
  }

  private radio(): void {
    // Un aiuto aperto durante la prova la mette in pausa: riparte solo il giocatore.
    this.controllo?.pausa();
    this.radioAperta = !this.radioAperta;
    this.legendaAperta = false;
    if (this.radioAperta && !this.indiziVisti.has(this.missione.id)) this.indiziVisti.set(this.missione.id, 1);
    this.disegnaBarra();
    this.disegnaAngolo();
  }

  private legenda(): void {
    this.legendaAperta = !this.legendaAperta;
    this.radioAperta = false;
    this.disegnaBarra();
    this.disegnaAngolo();
  }

  /** Radio e legenda si aprono sotto i loro pulsanti: una alla volta. */
  private disegnaAngolo(): void {
    const m = this.missione;
    const visti = this.indiziVisti.get(m.id) ?? 0;
    svuota(this.angolo, this.radioAperta ? h('div.messaggi', { role: 'region', 'aria-label': 'Radio di bordo' },
      h('header', null, svg(CAPITANO), h('strong', null, 'Guardia costiera'), bottone(null, () => this.radio(), { icona: 'croce', etichetta: 'Chiudi la radio', classe: 'tondo' })),
      h('ol', { 'aria-live': 'polite' }, m.indizi.slice(0, visti).map((t) => h('li', null, t))),
      visti < 3 ? bottone(`Chiedi un altro indizio (${visti} di 3)`, () => { this.indiziVisti.set(m.id, visti + 1); this.disegnaAngolo(); }, { icona: 'radio' }) : h('p.fine-indizi', null, 'Sono tutti gli indizi. Ora tocca a te provare.'))
      : this.legendaAperta ? h('div.legenda', { role: 'region', 'aria-label': 'Legenda della mappa' }, this.voci()) : null);
    // L'ultimo indizio richiesto resta in vista anche quando il riquadro scorre.
    const riquadro = this.angolo.querySelector('.messaggi');
    if (riquadro) riquadro.scrollTop = riquadro.scrollHeight;
  }

  /** Solo gli elementi presenti sulla mappa mostrata. */
  private voci(): HTMLElement {
    const m = this.mappaVista;
    const v: [Node, string][] = [];
    const colori = new Set(m.boe.filter((b) => b.tappa).map((b) => b.colore));
    for (const c of colori) v.push([segnoBoa(c), `Boa ${c} da toccare: ha un anello alla base`]);
    v.push([icona('lucchetto'), 'Porto chiuso: mancano delle boe'], [icona('bandiera', 'verde'), 'Porto aperto: si può attraccare'], [icona('sonar'), 'Oltre la griglia: sommergibili di pattuglia che affondano chi esce']);
    for (const b of m.boe) {
      if (b.effetto?.tipo === 'chiave') v.push([icona('chiave'), 'Boa con la chiave e chiusa che apre']);
      if (b.effetto?.tipo === 'scudo') v.push([icona('scudo'), 'Boa con lo scudo: spegne il sonar per 3 passi']);
      if (b.effetto?.tipo === 'allarme') v.push([icona('sirena'), 'Boa con la sirena: annulla lo scudo']);
      if (b.effetto?.tipo === 'inversione') v.push([icona('inversione'), 'Boa che inverte le correnti collegate']);
    }
    if (m.sommergibili.length) v.push([h('i.campione-zona'), 'Zona sorvegliata dal sommergibile']);
    if (m.correnti.length) v.push([icona('su'), 'Corrente: spinge di una casella']);
    return h('ul', null, v.map(([n, t]) => h('li', null, n, h('span', null, t))));
  }
}
