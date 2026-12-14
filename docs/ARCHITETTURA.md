# NetSketch — Proposta di architettura

Generatore ed editor di topologie di rete per esercizi di subnetting VLSM e
accorpamento (supernetting). Documento da approvare prima della scrittura del codice.

---

## 1. Valutazione dello stack

Lo stack richiesto (Tauri 2 + Svelte 5 con runes + TypeScript + Vite + Vitest) è
adeguato e lo confermo: installer leggeri (5–10 MB contro gli oltre 100 MB di
Electron), webview di sistema, plugin ufficiali per dialoghi, file system, appunti
e aggiornamenti, e un core TypeScript riusabile così com'è sul web.

Propongo **una sola variazione motivata**, sull'esportazione PNG:

| Problema | Il requisito «PNG identico su tutti i sistemi operativi» non si ottiene in modo affidabile disegnando l'SVG su un `<canvas>` nella webview: WebView2 (Windows), WKWebView (macOS) e WebKitGTK (Linux) rasterizzano testo e antialiasing in modo leggermente diverso, anche con gli stessi font incorporati. |
|---|---|
| Soluzione | Rasterizzare il PNG lato Rust con **`resvg`** (puro Rust, nessuna dipendenza di sistema, ~1 MB), caricando i font Inter e JetBrains Mono inclusi nell'app. Lo stesso SVG produce lo stesso PNG pixel per pixel su tutte le piattaforme. |
| Ripiego | L'adattatore espone `rasterizeSvg()`: su desktop usa il comando Rust, nella futura versione web userà il canvas. Il core non ne sa nulla. |

### Dipendenze esterne (ridotte al minimo)

| Dipendenza | Motivo |
|---|---|
| `@tauri-apps/api` + plugin ufficiali `dialog`, `fs`, `store`, `clipboard-manager`, `updater`, `process`, `single-instance`, `window-state` | Funzioni native richieste (dialoghi, file, preferenze, appunti, aggiornamento, apertura di file `.topo` con doppio clic). |
| `resvg` (crate Rust) | PNG identico su tutti i sistemi operativi (vedi sopra). |
| `@fontsource/inter`, `@fontsource/jetbrains-mono` (o i file `.woff2`/`.ttf` copiati in `assets/fonts`) | Font incorporati, licenza OFL. |
| `vitest` (sviluppo) | Test unitari. |

**Non** userò librerie grafiche, librerie di layout dei grafi, generatori casuali
esterni (il PRNG con seed è di poche righe: `mulberry32` o `sfc32`), librerie XML/CSV
(serializzazione scritta a mano con escaping corretto) o librerie di stato
(bastano le runes di Svelte 5).

---

## 2. Struttura di file e cartelle

```
NetSketch/
├─ package.json, vite.config.ts, tsconfig.json, svelte.config.js, vitest.config.ts
├─ README.md                       # sviluppo locale, build, firma, CI
├─ docs/
│  ├─ ARCHITETTURA.md              # questo documento
│  ├─ FORMATO-TOPO.md              # specifica del formato file
│  └─ FIRMA-E-DISTRIBUZIONE.md     # firma codice, notarizzazione, SmartScreen/Gatekeeper
├─ .github/workflows/
│  ├─ ci.yml                       # test + type-check a ogni push su main
│  └─ release.yml                  # installer per le 3 piattaforme a ogni tag v*
├─ src/
│  ├─ main.ts, App.svelte
│  ├─ lib/
│  │  ├─ core/                     # ★ TypeScript puro: niente DOM, niente Tauri
│  │  │  ├─ index.ts               # API pubblica del core
│  │  │  ├─ model.ts               # tipi della topologia
│  │  │  ├─ params.ts              # parametri, valori predefiniti, validazione input
│  │  │  ├─ ip.ts                  # parsing CIDR, conversioni, maschere, aritmetica IPv4
│  │  │  ├─ rng.ts                 # PRNG deterministico con seed
│  │  │  ├─ graph.ts               # connessione, albero ricoprente, BFS, cammini minimi
│  │  │  ├─ generator.ts           # generazione casuale con ritentativi
│  │  │  ├─ interfaces.ts          # assegnazione automatica dei nomi delle interfacce
│  │  │  ├─ allocation.ts          # VLSM, supernet, collegamenti /30, blocco complessivo
│  │  │  ├─ routing.ts             # tabelle di instradamento con rotte accorpate
│  │  │  ├─ solution.ts            # assemblaggio della soluzione completa
│  │  │  ├─ validation.ts          # errori e avvisi riferiti agli elementi
│  │  │  ├─ layout.ts              # layout automatico (coordinate, archi, riquadri aree)
│  │  │  ├─ renumber.ts            # rinumerazione di BD e PC
│  │  │  ├─ history.ts             # undo/redo a snapshot
│  │  │  ├─ fileformat.ts          # serializzazione .topo, versioni, migrazioni
│  │  │  └─ export/
│  │  │     ├─ svg.ts              # SVG autonomo (font incorporati) dal modello + layout
│  │  │     ├─ csv.ts              # soluzione in CSV (separatore «;» per Excel italiano)
│  │  │     ├─ table.ts            # soluzione come HTML/TSV per gli appunti
│  │  │     └─ moodle.ts           # XML Moodle: domanda singola e blocco di K varianti
│  │  ├─ platform/                 # ★ unico adattatore verso Tauri
│  │  │  ├─ index.ts               # interfaccia Platform (open, save, clipboard, prefs, …)
│  │  │  ├─ tauri.ts               # implementazione con i plugin ufficiali
│  │  │  └─ menu.ts                # menu nativo File/Modifica/Visualizza/Esporta/Aiuto
│  │  ├─ state/                    # stato dell'app con runes (.svelte.ts)
│  │  │  ├─ document.svelte.ts     # topologia corrente, file, modifiche non salvate, history
│  │  │  ├─ derived.svelte.ts      # validazione/soluzione/layout ricalcolati ($derived)
│  │  │  ├─ prefs.svelte.ts        # parametri persistiti, ripristino predefiniti
│  │  │  └─ autosave.svelte.ts     # salvataggio di recupero periodico
│  │  ├─ components/
│  │  │  ├─ canvas/                # Canvas.svelte, Router, Switch, LanCard, Pc, Cable,
│  │  │  │                         # IfaceLabel, AreaBox, StartNetBox, Grid, Defs (ombre, gradienti)
│  │  │  ├─ editor/                # Palette, PropertiesPanel, InlineEditor, gestione puntatore
│  │  │  ├─ panels/                # ParamsPanel (ridimensionabile), SolutionPanel (a scomparsa)
│  │  │  └─ dialogs/               # Export, BulkMoodle, Recovery, ConfirmClose, Errors
│  │  └─ i18n/it.ts                # tutte le stringhe dell'interfaccia
│  └─ assets/fonts/                # Inter, JetBrains Mono
├─ src-tauri/
│  ├─ Cargo.toml, build.rs, tauri.conf.json
│  ├─ capabilities/default.json    # permessi minimi dei plugin
│  ├─ icons/
│  └─ src/
│     ├─ main.rs, lib.rs           # setup plugin, apertura file da argv / evento macOS
│     └─ raster.rs                 # comando `rasterize_svg` con resvg
└─ tests/                          # test Vitest del core (o accanto ai moduli come *.test.ts)
```

Regola di dipendenza, verificata automaticamente dal test `src/lib/core/purity.test.ts` (fallisce se il core importa Svelte, Tauri, moduli Node o usa API del browser):
`core/` non importa nulla da `platform/`, `state/`, `components/`, da Svelte o da
`@tauri-apps/*`.

---

## 3. Modello dati della topologia

Gli identificatori interni (`id`) sono stabili e indipendenti dai nomi mostrati, così
la rinumerazione e la modifica dei nomi non rompono i collegamenti.

```ts
type Id = string;                       // es. "r_3f9a", generato in modo deterministico dal seed

interface Point { x: number; y: number }

interface Router {
  id: Id; name: string;                 // "R1"
  pos: Point;
}

interface LanDomain {                   // dominio di broadcast LAN (switch)
  id: Id; name: string;                 // "BD1"
  minIP: number;                        // host utilizzabili richiesti
  routerId: Id | null;                  // null → errore «LAN senza router»
  routerIface: IfaceName;               // interfaccia del router verso questa LAN
  areaId: Id | null;
  pos: Point;                           // posizione dello switch; la card LAN è derivata
}

interface RouterLink {                  // dominio di collegamento tra router (/30)
  id: Id; name: string;                 // "BD7"
  a: Id; b: Id;                         // router agli estremi
  ifaceA: IfaceName; ifaceB: IfaceName;
  labelPos?: Point;                     // spostamento manuale dell'etichetta, facoltativo
}

interface Pc {
  id: Id; name: string;                 // "PC1"
  lanId: Id | null;
  iface: IfaceName;                     // "Fa0"
  pos: Point;
}

interface Area {
  id: Id; name: string;                 // "GREEN"
  color: string;                        // "#22c55e"
  // il riquadro è calcolato dal bounding box delle sue LAN e dei loro PC;
  // `offset` conserva lo spostamento manuale dell'intero riquadro
}

interface IfaceName { value: string; auto: boolean }  // auto=false se modificato a mano

interface Topology {
  startNetwork: string;                 // "10.0.0.0/15"
  routers: Router[]; lans: LanDomain[]; links: RouterLink[]; pcs: Pc[]; areas: Area[];
  showAreas: boolean;
}
```

Scelte di dominio, da confermare:

- **Area = supernet di un solo router.** Un'area può contenere solo LAN dello stesso
  router, perché la rotta accorpata ha un unico next hop. Se in modalità manuale si
  assegnano a un'area LAN di router diversi, viene segnalato «area non accorpabile».
  Le LAN di un router senza area formano un'area implicita col nome del router, così
  l'accorpamento è sempre definito.
- **minIP dei collegamenti** è implicito (2, cioè una /30) e non è modificabile.
- **Interfacce automatiche.** Al cambio della topologia i nomi con `auto: true` vengono
  ricalcolati: LAN del router in ordine da sinistra a destra (`G0/0`, `G0/1`, …),
  collegamenti in ordine di numero del router vicino (`G1/0`, `G1/1`, …), PC sempre `Fa0`.
  I nomi modificati a mano restano invariati.

---

## 4. Formato del file `.topo`

JSON UTF-8 leggibile, indentato con 2 spazi.

```json
{
  "format": "netsketch-topo",
  "formatVersion": 1,
  "app": { "name": "NetSketch", "version": "1.0.0" },
  "createdAt": "2026-12-14T10:00:00Z",
  "modifiedAt": "2026-12-14T10:05:00Z",
  "generation": {
    "seed": 12345,
    "params": { "...": "tutti i parametri usati (vedi params.ts)" },
    "manuallyEdited": true
  },
  "topology": { "...": "oggetto Topology della sezione 3" },
  "view": { "zoom": 1, "pan": { "x": 0, "y": 0 }, "grid": true, "snap": true }
}
```

- `formatVersion` intero; `fileformat.ts` contiene una catena di migrazioni
  `v1 → v2 → …`. Un file di versione più recente di quella supportata viene aperto in
  sola lettura, con un avviso.
- La soluzione **non** viene salvata: si ricalcola sempre dal modello, così non può
  diventare incoerente.
- Validazione strutturale all'apertura (riferimenti `id` esistenti, tipi), con
  messaggi d'errore in italiano.

---

## 5. Flusso dei dati

```
  ParamsPanel ──► params (prefs, persistiti) ──► [Genera] ──► generator.ts (seed)
                                                                │
                                                                ▼
  Palette / drag / proprietà ──► comandi d'editing ──► documento.topology ◄── apri .topo
                                     │                        │
                               history (undo/redo)            │ $derived (sincrono, puro)
                                                              ▼
                     ┌──────────── validation.ts ─► errori (con id degli elementi)
                     ├──────────── allocation.ts ─► VLSM, supernet, /30
                     ├──────────── routing.ts ────► tabelle di instradamento
                     └──────────── layout.ts ─────► geometria (bbox aree, archi, etichette)
                                                              │
                     Canvas SVG ◄─────────────────────────────┤
                     SolutionPanel ◄──────────────────────────┤
                     Esportazioni (svg/csv/moodle) ◄──────────┘
```

- Il **documento** è l'unica fonte di verità. Tutto il resto è derivato con `$derived`
  e calcolato da funzioni pure del core. Con al massimo 6 router il ricalcolo completo
  costa meno di 1 ms, quindi non servono calcoli incrementali.
- **Undo/redo a snapshot**: ogni comando salva una copia immutabile della topologia
  (`structuredClone`, pochi KB). Il trascinamento crea un solo passo al rilascio del
  puntatore, non uno per ogni pixel. Limite di 200 passi.
- **Generazione casuale.** Si scelgono il numero di router, le LAN e i minIP, poi si
  costruisce il grafo: albero ricoprente casuale (sequenza di Prüfer o inserimento
  casuale) più archi extra con probabilità `densità`. Segue la verifica di
  allocazione; se fallisce si riprova fino a 50 volte con lo stesso stream casuale,
  quindi in modo comunque deterministico. Se tutti i tentativi falliscono compare un
  errore chiaro con la causa (es. «la rete di partenza /20 è troppo piccola per
  minIP massimo 4096: servono almeno …»).
- **Determinismo**: un solo PRNG con seed, consumato in un ordine fisso e documentato.
  Gli `id` derivano dal PRNG, non da `crypto.randomUUID()`. Un test verifica che
  seed e parametri uguali producano un JSON identico byte per byte.

---

## 6. Algoritmi chiave

### Allocazione VLSM e accorpamento
1. Per ogni LAN, il blocco è il minimo `2^k` con `2^k − 2 ≥ minIP` e `k ≥ 2`.
2. Per ogni area (o router), la supernet è la potenza di 2 minima maggiore o uguale
   alla somma dei blocchi. Le LAN sono ordinate per dimensione decrescente (a parità,
   per numero di BD): blocchi di potenza di 2 posti in ordine decrescente risultano
   automaticamente allineati e contigui.
3. Le aree sono ordinate per supernet decrescente (a parità, per numero di router) e
   allocate dall'inizio della rete di partenza, ciascuna allineata alla propria
   dimensione.
4. I collegamenti /30 seguono, in ordine di numero di BD, dopo la fine dell'ultima
   supernet.
5. Il blocco complessivo è il prefisso più lungo che contiene dall'inizio
   all'ultimo indirizzo usato. Se sfora la rete di partenza compare l'errore
   «rete di partenza insufficiente», con il numero di indirizzi mancanti.

### Indirizzi delle interfacce
- Router verso la LAN: **primo host** della LAN (gateway).
- PC: host successivi (secondo, terzo, …).
- Collegamento A–B: il router con numero minore prende il primo host della /30,
  l'altro il secondo.

### Tabelle di instradamento
- Per ogni router R, BFS sul grafo dei router con i vicini visitati in **ordine
  crescente di numero di router**. Il next hop verso D è il primo salto del cammino
  minimo lessicograficamente più piccolo. Questa è la regola deterministica e
  documentata per i cammini equivalenti.
- Voci: le supernet delle aree degli altri router e le /30 dei collegamenti non
  direttamente connessi a R, ciascuna con destinazione, maschera, next hop (IP
  dell'interfaccia del vicino sul collegamento) e interfaccia di uscita. Le reti
  direttamente connesse sono mostrate come «C» (connesse), separate dalle statiche «S».
- Le /30 non connesse vengono instradate verso il più vicino dei due router agli
  estremi; a parità di distanza, verso quello col numero minore.

### Layout automatico
- Router su una fila. In generazione casuale i router vengono **numerati da sinistra
  a destra dopo aver scelto l'ordine migliore**. Con N ≤ 6 si provano tutte le
  permutazioni (al massimo 720) e si minimizzano, in quest'ordine: numero di archi
  non adiacenti, incroci tra archi, lunghezza totale degli archi.
- Collegamenti tra router adiacenti nella fila: segmenti orizzontali. Collegamenti
  non adiacenti: archi sopra la fila, con livelli assegnati come in un problema di
  intervalli annidati (un arco che ne contiene un altro sale di livello). Gli archi
  partono da punti di aggancio distinti sul router, così non si sovrappongono.
- Sotto ogni router il ventaglio delle sue LAN; sotto ogni LAN i suoi PC. La larghezza
  di ogni router dipende dal numero delle sue LAN e dei loro PC, e la larghezza del
  canvas è la somma delle colonne.
- «Riordina layout» riapplica lo stesso algoritmo alle posizioni, senza cambiare né
  topologia né nomi.

---

## 7. Interfaccia ed editor

- **Layout della finestra**: barra strumenti e palette in alto, pannello parametri a
  sinistra (ridimensionabile, dimensione salvata), canvas al centro, pannello della
  soluzione a destra (a scomparsa, «vista docente»), barra di stato con errori e
  avvisi cliccabili che selezionano l'elemento.
- **Interazione con Pointer Events**, quindi mouse, penna e touch con lo stesso codice:
  trascinamento con un dito, pan con due dita o con lo spazio premuto, pinch e
  rotellina con Ctrl per lo zoom, tocco prolungato come alternativa al doppio clic.
  Bersagli di almeno 44 px in modalità touch, per l'uso alla LIM.
- **Collegamenti**: da ogni dispositivo sporge una maniglia di connessione; trascinandola
  su un altro dispositivo si crea il collegamento adatto: router–router → dominio di
  collegamento; router–switch → assegnazione della LAN al router; switch–PC.
  I collegamenti non ammessi vengono rifiutati con un messaggio.
- **Tema**: chiaro e scuro tramite `prefers-color-scheme`, con variabili CSS.
  L'esportazione usa sempre la palette chiara.
- **Accessibilità**: tutti i comandi raggiungibili da tastiera e dal menu; nel canvas
  gli elementi sono selezionabili con Tab, si spostano con le frecce, si eliminano con
  Canc e si modificano con Invio. Campi con `<label>`, contrasto WCAG AA.

---

## 8. Integrazione con il sistema

- **Menu nativo** creato da JavaScript con `@tauri-apps/api/menu`: File, Modifica,
  Visualizza, Esporta, Aiuto, con acceleratori `CmdOrCtrl+…`. Su macOS si aggiunge il
  menu dell'applicazione standard.
- **File recenti**: salvati nello store delle preferenze e mostrati in un sottomenu
  ricostruito a ogni modifica.
- **Associazione `.topo`**: `bundle.fileAssociations` in `tauri.conf.json`. Su Windows e
  Linux il percorso arriva come argomento di avvio, e `single-instance` lo inoltra alla
  finestra già aperta; su macOS arriva tramite l'evento `RunEvent::Opened`.
- **Modifiche non salvate**: un `•` nel titolo (su macOS anche lo stato «edited» della
  finestra) e una conferma nell'evento `onCloseRequested`.
- **Recupero**: ogni 60 s, se ci sono modifiche, il documento viene scritto in
  `appDataDir/recovery/`, insieme a un marcatore di sessione aperta. All'avvio, se il
  marcatore è rimasto, viene proposto il ripristino. Alla chiusura regolare il
  marcatore viene rimosso.
- **Updater**: plugin `updater` con `latest.json` pubblicato nelle release GitHub.
  Si disattiva dalle preferenze ed è spento di default. Richiede una coppia di chiavi
  di firma dell'updater, distinta dalla firma del codice.

---

## 9. Esportazioni

| Formato | Implementazione |
|---|---|
| SVG | `core/export/svg.ts`: SVG autonomo con i font in `@font-face` base64 (solo i sottoinsiemi usati, se le dimensioni lo richiedono). |
| PNG 1x/2x/3x | `platform.rasterizeSvg()` → comando Rust con resvg; sfondo trasparente o bianco. |
| Appunti (immagine) | Plugin `clipboard-manager` con `writeImage`, che Word e Moodle incollano. |
| Appunti (tabelle) | HTML + testo con tabulazioni, che Word e Excel incollano come tabelle. |
| CSV | Un file con sezioni (domini, supernet, interfacce, PC, routing), separatore `;` e BOM UTF-8 per Excel in italiano. |
| Moodle XML | Domanda `essay` con il testo in HTML, l'immagine come `<file name="…png" encoding="base64">` referenziata da `@@PLUGINFILE@@/…` e la soluzione in `<graderinfo>`. In blocco: K varianti con seed `s, s+1, …` (scartando i duplicati), nella stessa `<question type="category">`. |

---

## 10. Distribuzione e CI

- `release.yml` usa `tauri-apps/tauri-action` con una matrice su `windows-latest`
  (`.msi` e `.exe` NSIS), `macos-latest` (`--target universal-apple-darwin`, `.dmg`)
  e `ubuntu-22.04` (`.deb` e `.AppImage`). Si attiva sui tag `v*` e crea una release
  in bozza con gli installer e `latest.json`.
- `ci.yml`: `npm ci`, `svelte-check`, `vitest run` a ogni push su `main`.
- Firma: i segreti `APPLE_CERTIFICATE`, `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_PASSWORD`
  (password per app), `WINDOWS_CERTIFICATE` o Azure Trusted Signing e
  `TAURI_SIGNING_PRIVATE_KEY` per l'updater sono tutti facoltativi: se mancano, il
  workflow produce installer non firmati, e la documentazione spiega gli avvisi di
  SmartScreen e Gatekeeper e come superarli.

---

## 11. Test (Vitest)

- `ip`: parsing CIDR (casi validi e non validi, rete non allineata), maschere, bordi
  `/0`, `/30`, `/32`.
- `allocation`: blocco per minIP (es. 2→/30, 6→/29, 62→/26, 4094→/20, 4096→/19),
  ordine e allineamento delle supernet, /30 dopo l'ultima supernet, rete di partenza
  insufficiente, esempi verificati a mano.
- `graph`: connessione, albero ricoprente (N−1 archi, connesso), densità 0% → albero,
  100% → full mesh, componenti scollegate.
- `routing`: catena, stella, anello (cammini equivalenti → regola deterministica),
  full mesh, rotte verso /30 lontane.
- `generator`: determinismo (stesso seed → stesso JSON), seed diversi → topologie
  diverse, rispetto di minimi e massimi, errore dopo i tentativi esauriti.
- `validation`, `renumber`, `fileformat` (andata e ritorno, migrazioni), `moodle`
  (XML ben formato, presenza di `@@PLUGINFILE@@` e del base64).

---

## 12. Piano di lavoro

1. Scheletro del progetto, core (ip, rng, graph, allocation, routing, generator) e test.
2. Layout e rendering SVG di sola lettura, pannello parametri e pannello soluzione.
3. Editor: selezione, trascinamento, palette, collegamenti, proprietà, undo/redo, touch.
4. File `.topo`, menu nativo, recenti, recupero, associazione dei file.
5. Esportazioni: SVG, PNG, appunti, CSV, Moodle singola e in blocco.
6. CI e release, documentazione su firma e installazione, updater.

Ogni fase si chiude con un commit su `main`.

---

## Punti da confermare

1. **PNG con resvg lato Rust** invece del canvas della webview (consigliato).
2. **Regola delle aree**: un'area contiene solo LAN di un unico router; le LAN senza
   area formano l'area implicita del router.
3. **Numerazione dei router da sinistra a destra** dopo l'ottimizzazione del layout,
   in modalità casuale.
4. **Identificatore dell'app** `it.fpacenza.netsketch` e nome visibile «NetSketch».
5. **Licenza** del repository (es. MIT, GPL-3.0 o nessuna).
