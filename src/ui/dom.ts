import type { NomeIcona } from '../grafica/icone.ts';
import { iconaSvg } from '../grafica/icone.ts';

type Figlio = Node | string | null | undefined | false;
type Attributi = Record<string, unknown>;

/** Crea un elemento: h('button.salpa', { onclick }, 'Salpa'). */
export function h(selettore: string, a: Attributi | null = null, ...figli: (Figlio | Figlio[])[]): HTMLElement {
  const [tag, ...classi] = selettore.split('.');
  const e = document.createElement(tag || 'div');
  if (classi.length) e.className = classi.join(' ');
  for (const [k, v] of Object.entries(a ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'html') e.innerHTML = String(v);
    else if (k === 'dati') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...figli.flat().filter((f): f is Node | string => f !== null && f !== undefined && f !== false));
  return e;
}

/** Frammento da markup SVG generato internamente. */
export function svg(markup: string): Element {
  const t = document.createElement('template');
  t.innerHTML = markup;
  return t.content.firstElementChild!;
}

export const icona = (n: NomeIcona, classe = ''): Element => svg(iconaSvg(n, classe));

interface OpzioniBottone {
  readonly icona?: NomeIcona;
  readonly etichetta?: string;
  readonly classe?: string;
  readonly disattivo?: boolean;
  readonly premuto?: boolean;
  readonly dati?: Record<string, string>;
}

/** Bottone con icona e testo. Se il testo manca serve un'etichetta per la tastiera e i lettori di schermo. */
export function bottone(testo: string | null, azione: () => void, o: OpzioniBottone = {}): HTMLButtonElement {
  // Il nome accessibile resta anche dove lo schermo stretto nasconde il testo e lascia l'icona.
  return h(`button.bottone${o.classe ? `.${o.classe.split(' ').join('.')}` : ''}`, {
    type: 'button', onclick: azione, disabled: o.disattivo, 'aria-label': o.etichetta ?? testo ?? undefined, title: testo ? undefined : o.etichetta,
    'aria-pressed': o.premuto === undefined ? undefined : String(o.premuto), dati: o.dati,
  }, o.icona ? icona(o.icona) as unknown as Node : null, testo ? h('span', null, testo) : null) as HTMLButtonElement;
}

export const svuota = (e: Element, ...figli: (Figlio | Figlio[])[]): void =>
  e.replaceChildren(...figli.flat().filter((f): f is Node | string => f !== null && f !== undefined && f !== false));

const padroni = new WeakMap<Element, unknown>();
/**
 * Come `svuota`, ma lascia dove sono i figli se non cambia niente: durante la corsa la schermata si ridisegna
 * a ogni passo, e un pulsante sostituito fra la pressione e il rilascio perde il clic.
 * `di` è l'oggetto a cui si riferiscono i pulsanti: se è un altro, si sostituisce comunque.
 */
export function rinnova(e: Element, di: unknown, ...figli: (Figlio | Figlio[])[]): void {
  const nuovo = document.createElement('div');
  svuota(nuovo, ...figli);
  if (padroni.get(e) === di && nuovo.innerHTML === e.innerHTML) return;
  padroni.set(e, di);
  e.replaceChildren(...nuovo.childNodes);
}
