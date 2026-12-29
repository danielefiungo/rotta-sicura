import type { Preferenze } from '../dati/salvataggio.ts';

export type NomeEffetto =
  | 'incastro' | 'boa' | 'errore' | 'porto' | 'sonar' | 'scudo' | 'allarme' | 'chiusa' | 'corrente' | 'siluro' | 'spruzzo' | 'vittoria';
type Strato = 'tema' | 'ritmo';

const EFFETTI: readonly NomeEffetto[] = [
  'incastro', 'boa', 'errore', 'porto', 'sonar', 'scudo', 'allarme', 'chiusa', 'corrente', 'siluro', 'spruzzo', 'vittoria',
];
/** Correzioni di livello misurate: nessun effetto deve spiccare sugli altri all'improvviso. */
const LIVELLO: Partial<Record<NomeEffetto, number>> = { allarme: 0.55, siluro: 0.65 };
/** I file contengono un tratto in più prima e dopo: giri e giunte restano esatti anche con il ritardo della codifica. */
export const ANTICIPO = 0.25;
/** Tempo della musica: lo usa anche strumenti/genera-audio.ts, così file e giunte coincidono. */
export const BPM = 126;
/** Il brano intero, decodificato, peserebbe 150 MB: è diviso in parti e in memoria ne restano una o due. */
export const PARTI = 9;
export const BATTUTE_PARTE = 24;
export const BATTUTE = PARTI * BATTUTE_PARTE;
/** Battute di 6/8, due movimenti ciascuna. */
export const DURATA_PARTE = (BATTUTE_PARTE * 2 * 60) / BPM;
export const DURATA_MUSICA = PARTI * DURATA_PARTE;
const DURATA_MOTORE = 4;
const STRATI: readonly Strato[] = ['tema', 'ritmo'];
/** Fra una parte e l'altra le due copie dello stesso suono si incrociano per un attimo: nessuno scatto. */
const GIUNTA = 0.03;
/** Secondi prima della fine di una parte in cui si prepara la successiva. */
const SCORTA = 8;

/**
 * Musica ed effetti. Parte solo dopo un gesto del giocatore. Se l'audio è bloccato o un file manca
 * il gioco continua in silenzio: ogni suono ha un equivalente visivo.
 */
export class Suono {
  private contesto: AudioContext | null = null;
  private busMusica!: GainNode;
  private busEffetti!: GainNode;
  private readonly risorse = new Map<string, AudioBuffer>();
  /** Parti della musica già scaricate, ancora compresse: dal secondo giro non serve la rete. */
  private readonly scaricate = new Map<string, ArrayBuffer>();
  private readonly livelli = new Map<Strato | 'motore', GainNode>();
  private readonly attivi = new Set<{ nodo: AudioBufferSourceNode; volume: GainNode }>();
  private preferenze: Preferenze;
  private readonly base: string;
  private inTraversata = false;
  private nascosta = false;
  /** Risorse che non è stato possibile caricare. */
  readonly mancanti = new Set<string>();
  avviato = false;

  constructor(base: string, preferenze: Preferenze) {
    this.base = base;
    this.preferenze = preferenze;
  }

  /** Da chiamare al primo gesto esplicito. Ripeterla non ha effetti. */
  attiva(): void {
    if (this.avviato) {
      this.riprendi();
      return;
    }
    this.avviato = true;
    try {
      this.contesto = new AudioContext();
    } catch {
      this.mancanti.add('audio');
      return;
    }
    const c = this.contesto;
    const limite = c.createDynamicsCompressor();
    limite.threshold.value = -10;
    limite.connect(c.destination);
    this.busMusica = c.createGain();
    this.busEffetti = c.createGain();
    this.busMusica.connect(limite);
    this.busEffetti.connect(limite);
    this.applicaVolumi(true);
    this.riprendi();
    for (const n of [...STRATI, 'motore'] as const) {
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(n === 'motore' ? this.busEffetti : this.busMusica);
      this.livelli.set(n, g);
    }
    for (const n of EFFETTI) void this.carica(n);
    void this.parte(0, 0);
    void this.carica('motore').then(() => this.giraMotore());
  }

  private async carica(nome: string): Promise<void> {
    const b = await this.leggi(nome);
    if (b) this.risorse.set(nome, b);
  }

  private async leggi(nome: string, conserva = false): Promise<AudioBuffer | null> {
    try {
      let dati = this.scaricate.get(nome);
      if (!dati) {
        const r = await fetch(`${this.base}audio/${nome}.mp3`);
        if (!r.ok) throw new Error(String(r.status));
        dati = await r.arrayBuffer();
        if (conserva) this.scaricate.set(nome, dati);
      }
      // La decodifica consuma i dati: di quelli da conservare le si dà una copia.
      const b = await this.contesto!.decodeAudioData(conserva ? dati.slice(0) : dati);
      this.mancanti.delete(nome);
      return b;
    } catch {
      this.mancanti.add(nome);
      return null;
    }
  }

  /**
   * Mette in coda la parte `k` della musica all'istante `quando` e, poco prima che finisca, passa alla successiva.
   * Tema e ritmo partono sempre insieme: restano sincronizzati per tutta la sessione.
   */
  private async parte(k: number, quando: number, fallite = 0): Promise<void> {
    const c = this.contesto!;
    const strati = await Promise.all(STRATI.map((n) => this.leggi(`${n}-${k + 1}`, true)));
    const dopo = (k + 1) % PARTI;
    if (!strati.some(Boolean)) {
      if (fallite + 1 < PARTI) void this.parte(dopo, quando, fallite + 1);
      return;
    }
    if (!quando) {
      this.sfuma('tema', 1, 0.6);
      this.sfuma('ritmo', this.inTraversata ? 1 : 0, 0.6);
    }
    // Con una rete lenta la parte arriva tardi: comincia appena può.
    const inizio = Math.max(quando, c.currentTime + 0.1);
    const fine = inizio + DURATA_PARTE;
    strati.forEach((b, i) => { if (b) this.suonaParte(b, this.livelli.get(STRATI[i]!)!, inizio, fine); });
    strati.length = 0;
    // Il tempo del contesto si ferma con la scheda nascosta o i suoni spenti: si ricontrolla finché non è ora.
    for (let manca; (manca = fine - SCORTA - c.currentTime) > 0;) await new Promise((r) => { setTimeout(r, Math.max(1, manca) * 1000); });
    void this.parte(dopo, fine);
  }

  private suonaParte(b: AudioBuffer, uscita: GainNode, inizio: number, fine: number): void {
    const c = this.contesto!;
    const s = c.createBufferSource();
    const g = c.createGain();
    s.buffer = b;
    g.gain.setValueAtTime(0, inizio);
    g.gain.linearRampToValueAtTime(1, inizio + GIUNTA);
    g.gain.setValueAtTime(1, fine);
    g.gain.linearRampToValueAtTime(0, fine + GIUNTA);
    s.connect(g).connect(uscita);
    s.onended = () => g.disconnect();
    s.start(inizio, ANTICIPO, DURATA_PARTE + GIUNTA);
  }

  private giraMotore(): void {
    const b = this.risorse.get('motore');
    if (!b) return;
    const s = this.contesto!.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.loopStart = ANTICIPO;
    s.loopEnd = ANTICIPO + DURATA_MOTORE;
    s.connect(this.livelli.get('motore')!);
    s.start(0, ANTICIPO);
  }

  private sfuma(nome: Strato | 'motore', livello: number, tempo: number): void {
    const g = this.livelli.get(nome);
    if (g && this.contesto) g.gain.setTargetAtTime(livello, this.contesto.currentTime, tempo);
  }

  private applicaVolumi(subito = false): void {
    if (!this.contesto) return;
    const { muto, musica, effetti } = this.preferenze;
    // Curva quadratica: il cursore a metà suona davvero come metà volume.
    for (const [bus, v] of [[this.busMusica, musica ** 2 * 0.9], [this.busEffetti, effetti ** 2]] as const) {
      if (subito) bus.gain.value = muto ? 0 : v;
      else bus.gain.setTargetAtTime(muto ? 0 : v, this.contesto.currentTime, 0.08);
    }
  }

  imposta(p: Preferenze): void {
    this.preferenze = p;
    this.applicaVolumi();
    this.riprendi();
    // A suoni spenti, finita la dissolvenza, anche il motore audio si ferma e non consuma più.
    if (p.muto) setTimeout(() => { if (this.preferenze.muto) this.sospendi(); }, 700);
  }

  effetto(nome: NomeEffetto): void {
    const b = this.risorse.get(nome);
    if (!this.contesto || !b || this.nascosta || this.preferenze.muto) return;
    const nodo = this.contesto.createBufferSource();
    const volume = this.contesto.createGain();
    nodo.buffer = b;
    volume.gain.value = LIVELLO[nome] ?? 1;
    nodo.connect(volume).connect(this.busEffetti);
    const voce = { nodo, volume };
    this.attivi.add(voce);
    nodo.onended = () => this.attivi.delete(voce);
    nodo.start();
  }

  /** Aggiunge o toglie il livello ritmico, con una dissolvenza breve. */
  traversata(attiva: boolean): void {
    if (attiva === this.inTraversata) return;
    this.inTraversata = attiva;
    this.sfuma('ritmo', attiva ? 1 : 0, attiva ? 0.35 : 0.8);
  }

  motore(livello: number): void { this.sfuma('motore', livello * 0.6, livello ? 0.08 : 0.16); }

  /** Zittisce ciò che resta della prova precedente. */
  fermaProva(): void {
    this.motore(0);
    if (!this.contesto) return;
    const t = this.contesto.currentTime;
    for (const v of this.attivi) {
      v.volume.gain.setTargetAtTime(0, t, 0.03);
      v.nodo.stop(t + 0.15);
    }
    this.attivi.clear();
  }

  visibile(si: boolean): void {
    this.nascosta = !si;
    if (si) this.riprendi();
    else this.sospendi();
  }

  private sospendi(): void { void this.contesto?.suspend().catch(() => {}); }

  private riprendi(): void {
    if (this.preferenze.muto) { if (this.contesto?.currentTime === 0) this.sospendi(); }
    else if (!this.nascosta) void this.contesto?.resume().catch(() => {});
  }
}
