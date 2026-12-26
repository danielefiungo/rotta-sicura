import { bottone, h } from './dom.ts';

/** Finestra modale nativa: il fuoco resta dentro, Esc la chiude. */
export function finestra(titolo: string, contenuto: (Node | string)[], o: { classe?: string; pulsanti?: (chiudi: () => void) => Node[]; allaChiusura?: () => void } = {}): () => void {
  const d = h(`dialog.finestra${o.classe ? `.${o.classe}` : ''}`, { 'aria-labelledby': 'titolo-finestra' }) as HTMLDialogElement;
  const chiudi = (): void => d.close();
  d.append(
    h('header', null, h('h2', { id: 'titolo-finestra' }, titolo), bottone(null, chiudi, { icona: 'croce', etichetta: 'Chiudi', classe: 'tondo' })),
    h('div.corpo-finestra', null, ...contenuto),
  );
  if (o.pulsanti) d.append(h('footer', null, ...o.pulsanti(chiudi)));
  d.addEventListener('close', () => {
    d.remove();
    o.allaChiusura?.();
  });
  document.body.append(d);
  d.showModal();
  return chiudi;
}

export function conferma(titolo: string, testo: (Node | string)[], si: string, no = 'Annulla', pericolo = false): Promise<boolean> {
  return new Promise((risolvi) => {
    let esito = false;
    finestra(titolo, testo, {
      classe: 'stretta',
      pulsanti: (chiudi) => [
        bottone(no, chiudi),
        bottone(si, () => { esito = true; chiudi(); }, { classe: pericolo ? 'pericolo' : 'primario' }),
      ],
      allaChiusura: () => risolvi(esito),
    });
  });
}

const zona = h('div.avvisi', { role: 'status', 'aria-live': 'polite' });
export function avviso(testo: string): void {
  if (!zona.isConnected) document.body.append(zona);
  const n = h('p.avviso', null, testo);
  zona.replaceChildren(n);
  setTimeout(() => n.remove(), 4200);
}
