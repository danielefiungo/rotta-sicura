# Rotta sicura

Gioco 3D di navigazione e programmazione a blocchi, in italiano, per browser. Il giocatore scrive un programma, tocca **Salpa** e la barca lo esegue da sola. 16 missioni su 21 mappe, più una scuola di bordo facoltativa.

È un sito statico: niente account, server o plugin. Funziona alla radice di un dominio o sotto un percorso di progetto.

## Comandi

Serve Node 22.18 o successivo. Le prove nel browser usano Google Chrome installato sul computer.

| Comando | Che cosa fa |
|---|---|
| `npm install` | Installa le dipendenze |
| `npm run dev` | Avvia il gioco in sviluppo e mostra l’indirizzo |
| `npm run tipi` | Controlla i tipi |
| `npm test` | Esegue i test di regole, missioni, editor, prove e salvataggi (circa un secondo) |
| `npm run build` | Controlla i tipi, crea `dist/` e verifica che non contenga soluzioni |
| `npm run anteprima` | Serve `dist/` su `http://127.0.0.1:4173/rotta-sicura/` |
| `npm run anteprima -- / 8080` | Serve `dist/` alla radice, sulla porta 8080 |
| `npm run test:browser` | Gioca nella build con Chrome. Richiede una `npm run build` recente |
| `npm run collaudo` | Ricalcola i costi delle soluzioni e riscrive `collaudo/SCHEDE.md` (circa 40 secondi) |
| `npm run audio` | Rigenera musica ed effetti in circa 15 secondi. Richiede `ffmpeg` con `libmp3lame`; i file sono già inclusi. `npm run audio -- tema` rifà una voce sola: `tema`, `ritmo` o `effetti` |

Per dividere le prove nel browser in gruppi paralleli assegna a ciascuno una porta: `PORTA=4181 npx playwright test e2e/dati.spec.ts`. `OPERAI` fissa quanti browser usa ogni gruppo. Su un computer con 10 core non superare 6 browser in tutto: con 15 la grafica 3D rallenta e alcune prove scadono senza che ci sia un difetto.

## Com’è fatto

| Cartella | Contenuto |
|---|---|
| `src/nucleo` | Regole, programma, interprete, validatore. Nessuna dipendenza dal browser |
| `src/campagna` | Mappe, testi, indizi, soglie e sfide |
| `src/prova` | Cursore della prova: avanti, indietro, velocità, revisione, cambio mappa |
| `src/editor`, `src/dati` | Modifiche al programma con annullamento; salvataggi |
| `src/scena`, `src/audio`, `src/ui` | Three.js, Web Audio, interfaccia |
| `test`, `e2e` | Test automatici, prove nel browser |
| `collaudo` | Soluzioni, risolutore e schede. Mai importata da `src` |

L’interprete calcola l’intera traccia prima della partenza. Scena, suoni e pannelli la leggono soltanto: per questo esecuzione normale, veloce e a passi danno sempre lo stesso risultato. L’esito non viene mostrato finché la barca non ci arriva.

**Il foglio del programma.** Ogni blocco ha un numero, in ordine di lettura: lo stesso numero compare nel racconto e sopra la barca durante la prova. Le mosse uguali di fila si impilano da sole e i contenitori si possono chiudere, lasciando vedere le icone di ciò che hanno dentro. È solo un modo di guardare il programma: ogni blocco costa sempre uno, e pile e contenitori aperti non entrano nel salvataggio. Le forme sono in `src/ui/blocchi.ts`, il foglio in `src/ui/pannelloEditor.ts`, lo spostamento dei blocchi in `src/ui/trascinamento.ts`. Con il mouse si trascina subito; con il dito si tiene premuto un istante, così un gesto rapido fa scorrere il foglio. Le misure dei tasselli sono variabili di `.foglio` in `src/stile.css`, con valori più piccoli sul telefono accanto alla mappa.

**Fuori dalla mappa.** Il limite non è disegnato: si riconosce solo dalla griglia. Nelle regole l’esito resta `bordo`; la scena lo mostra come l’agguato di un sommergibile di pattuglia.

**Mare attorno alla mappa.** Vele, gabbiani, delfini, spiagge e case sono solo decorazione: stanno fuori dai passaggi e non cambiano le regole. Con l’opzione di sistema «riduci movimento» restano fermi. Colori e vegetazione di ogni arcipelago sono in `src/scena/temi.ts`.

**Musica.** Musica originale da avventura di pirati, in 6/8 e re minore, di 205,7 secondi, in tre movimenti: si salpa; la ciurma canta, balla e dà la caccia; la notte, la tempesta e il ritorno. È su due livelli che partono insieme: `tema` si sente sempre, `ritmo` si aggiunge mentre la barca naviga. Ogni livello è diviso in 9 file da 22,9 secondi: il gioco scarica e decodifica una parte alla volta e la attacca alla precedente. Decodificato per intero il brano occuperebbe circa 150 MB. Tempo, parti e durata stanno in `src/audio/suono.ts` e li legge anche il generatore: dopo averli cambiati va rilanciato `npm run audio`.

**Consumi.** La scena va a 60 fotogrammi al secondo mentre la barca si muove e a 30 quando si muovono solo mare e gabbiani. La scena usa al massimo 1,5 pixel per ogni pixel di pagina: testi e pulsanti sono HTML e restano nitidi. I riflessi sull’acqua sono un’immagine piccola, rifatta circa 8 volte al secondo e ogni volta che la barca si sposta di un ottavo di casella. Le ombre si calcolano una volta per mappa e si rifanno solo quando si muove una chiusa, la bandiera del porto o una boa che fa posto alla barca; barca, gabbiani, vele, delfini e sommergibili al largo non ne fanno. Con «riduci movimento» si ridisegna solo quando cambia qualcosa. Sugli schermi molto grandi la nitidezza è limitata a circa 8 milioni di pixel. A suoni spenti o con la scheda nascosta anche l’audio si ferma.

**Dispositivi lenti.** Se i fotogrammi rallentano a lungo, la scena abbassa prima la risoluzione e poi toglie i riflessi sull’acqua. Le regole e i tempi della prova non cambiano.

**Limite tecnico.** Una prova si ferma dopo `max(200, larghezza × altezza × 4)` operazioni. Contano spostamenti, svolte, condizioni e controlli dei cicli. I test verificano che ogni soluzione resti sotto la metà.

## Aggiungere o modificare una missione

Una mappa è un disegno: la prima riga è il nord, ogni simbolo è una cella.

```ts
disegna({
  id: 'm17-a',
  righe: [
    '. K . # . B .',
    '> . . X . . .',
    '. . . # . P .',
  ],
  voci: {
    B: boa('blu-1', 'blu'),
    K: boa('gialla-1', 'gialla', { tipo: 'chiave', barriera: 'c' }),
    X: { tipo: 'barriera', id: 'c' },
  },
})
```

| Simbolo | Significato |
|---|---|
| `.` `#` | Mare, isola |
| `^` `>` `v` `<` | Partenza, con la direzione della prua |
| `P` | Molo |
| `S` `!` | Sommergibile nella propria zona, altra cella sorvegliata |
| `U` | Sommergibile su una cella sicura |
| altre lettere | Boe, chiuse e correnti descritte in `voci` |

Una boa con un effetto non è una tappa. Il colore da solo non dà poteri. Senza altre indicazioni l’ordine delle tappe è libero; per imporlo aggiungi `sequenza: ['blu', 'gialla', 'blu']`.

1. Aggiungi la mappa in `src/campagna/mappe.ts` e i testi in `src/campagna/catalogo.ts`: compito, novità, esempio, tre indizi, soglia ⭐ e sfida 🏆.
2. Aggiungi soluzione, alternative ed errore mirato in `collaudo/schede.ts`.
3. Esegui `npm test`. Controlla mappa, soluzione, premi e che l’esempio non sia già la soluzione.
4. Esegui `npm run collaudo` per confrontare i costi.

Non cambiare gli identificativi di missioni e mappe già pubblicate: i salvataggi li usano.

## Salvataggi

I progressi stanno nel `localStorage` del browser, sotto la chiave `rotta-sicura:<percorso del sito>`. Due copie pubblicate in percorsi diversi non si mescolano. Se il sito cambia indirizzo i giocatori devono esportare i progressi prima e importarli dopo.

Lo schema ha un numero di versione (`VERSIONE` in `src/dati/salvataggio.ts`, ora 1). Per ogni missione conserva tre programmi indipendenti: bozza, ultima soluzione vincente, soluzione migliore. L’importazione controlla struttura e limiti e riesegue le soluzioni prima di accettarle. Dati illeggibili o di una versione futura non vengono sovrascritti: il gioco continua in memoria e lo dice.

## Distribuzione

`dist/` contiene tutto il necessario, con percorsi relativi: non serve indicare l’indirizzo durante la build.

A ogni modifica del ramo `main` GitHub ricostruisce il gioco e lo pubblica su <https://danielefiungo.github.io/rotta-sicura/>. I passaggi sono in `.github/workflows/pubblica.yml`; in Settings → Pages l’origine deve essere «GitHub Actions». Se la build fallisce, online resta la versione precedente.

GitHub controlla i tipi e il contenuto di `dist/`, ma non esegue i test. Prima di aggiornare `main`:

1. `npm test`
2. `npm run build` e `npm run test:browser`
3. `npm run anteprima` e una partita di controllo

Le cartelle `collaudo`, `test` ed `e2e` contengono i programmi che risolvono le missioni e non sono nel repository pubblico. Senza di esse `npm run dev`, `npm run build` e `npm run audio` funzionano; `npm test`, `npm run test:browser` e `npm run collaudo` no.

## Licenze

- **Codice, grafica, testi, musica ed effetti** sono originali e distribuiti con la GNU General Public License versione 3, senza alcuna garanzia. Il testo è in `LICENSE`.
- **Audio:** composto e sintetizzato da `strumenti/genera-audio.ts`, senza campioni di terzi.
- **Three.js:** MIT. **Andika** (testi) e **Baloo 2** (titoli, pulsanti, blocchi): SIL Open Font License 1.1.

I testi completi sono in `public/licenze.txt` e vengono distribuiti con il gioco.
