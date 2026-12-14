# NetSketch

Generatore casuale ed **editor grafico di topologie di rete** per esercizi di
**subnetting VLSM e supernetting**, pensato per l'insegnamento di *Sistemi e reti*.

- Genera topologie con router, domini di broadcast LAN con requisito `minIP`, PC, aree
  (GREEN / RED / DMZ…) e collegamenti /30 tra router, a partire da un **seme** riproducibile.
- Editor completo: trascinamento, palette, collegamenti, modifica con doppio clic, aree,
  griglia, zoom, annulla/ripeti, validazione in tempo reale, supporto touch e LIM.
- **Soluzione** sempre aggiornata: maschere, indirizzi, supernet, indirizzi delle interfacce,
  tabelle di routing con route aggregate.
- Export: SVG, PNG (1×/2×/3×, identico su ogni sistema), **PDF vettoriale** con la traccia e
  (a scelta) la soluzione completa, immagine negli appunti, tabelle
  (appunti e CSV), **domanda Moodle XML** con immagine incorporata (adatta a Safe Exam Browser)
  ed **export multiplo** di K varianti.
- App desktop per Windows, macOS e Linux (Tauri 2), con file `.topo` associati.

Documentazione:

- [Architettura](docs/ARCHITETTURA.md)
- [Formato dei file `.topo`](docs/FORMATO-TOPO.md)
- [Firma del codice, notarizzazione, aggiornamenti e rilasci](docs/FIRMA-E-DISTRIBUZIONE.md)
- [Codice privato e installer pubblici](docs/DISTRIBUZIONE-CODICE-CHIUSO.md)

> Software proprietario: © fpacenza, tutti i diritti riservati (vedi [LICENSE](LICENSE)).
> Il codice resta privato; gli installer si pubblicano in un repository pubblico separato.

---

## Installazione (utenti)

Gli installer si scaricano dalla pagina **Releases** del repository pubblico dei
download (vedi [DISTRIBUZIONE-CODICE-CHIUSO.md](docs/DISTRIBUZIONE-CODICE-CHIUSO.md)):

| Sistema | File |
|---|---|
| Windows 10/11 | `NetSketch_x.y.z_x64-setup.exe` oppure `NetSketch_x.y.z_x64_it-IT.msi` |
| macOS 10.15+ (Apple Silicon e Intel) | `NetSketch_x.y.z_universal.dmg` |
| Linux | `NetSketch_x.y.z_amd64.deb` oppure `NetSketch_x.y.z_amd64.AppImage` |

Se gli installer non sono firmati, Windows e macOS mostrano un avviso al primo avvio:
[ecco come procedere](docs/FIRMA-E-DISTRIBUZIONE.md#1-senza-firma-cosa-vedono-gli-utenti-e-come-procedere).

---

## Sviluppo

### Struttura

```
src/lib/core/       logica pura in TypeScript (nessuna dipendenza da DOM o Tauri), con test
src/lib/platform/   adattatore verso il sistema: Tauri (desktop) o browser (fallback)
src/lib/state/      stato dell'app (rune Svelte 5) ed export
src/lib/components/ interfaccia Svelte: canvas SVG, pannelli, finestre di dialogo
src-tauri/          lato nativo in Rust: plugin, PNG (resvg), PDF (krilla), apertura file
```

Il core in `src/lib/core/` non importa niente dal browser né da Tauri: si può riusare
così com'è per una futura versione web.

### Prerequisiti

Tutti i sistemi:

- **Node.js 20+** (consigliato 22 LTS)
- **Rust stabile** tramite [rustup](https://rustup.rs)

Prerequisiti specifici per sistema operativo:

**Windows 10/11**

- *Microsoft C++ Build Tools* (Visual Studio Installer → "Sviluppo di applicazioni desktop con C++").
- **WebView2**: già presente su Windows 10 aggiornato e su Windows 11.

**macOS**

- *Xcode Command Line Tools*:

  ```bash
  xcode-select --install
  ```

**Linux (Debian/Ubuntu)**

```bash
sudo apt update
```

```bash
sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Per altre distribuzioni vedi i prerequisiti nella documentazione di Tauri 2.

### Comandi

Installa le dipendenze:

```bash
npm install
```

Avvia l'app desktop in sviluppo, con ricaricamento automatico:

```bash
npm run tauri dev
```

Avvia solo l'interfaccia nel browser (senza funzioni native; utile per lavorare
sull'interfaccia), su http://localhost:1420:

```bash
npm run dev
```

Lancia i test del core (Vitest):

```bash
npm test
```

Controlla i tipi (TypeScript e Svelte):

```bash
npm run check
```

Lancia i test del lato Rust:

```bash
cargo test --manifest-path src-tauri/Cargo.toml
```

### Build degli installer

La build va eseguita **sul sistema di destinazione** (Tauri non fa cross-compilazione
degli installer). Il comando è lo stesso ovunque:

```bash
npm run tauri build
```

Gli installer finiscono in `src-tauri/target/release/bundle/`:

| Sistema | Risultato |
|---|---|
| Windows | `msi/*.msi` (WiX) e `nsis/*-setup.exe` |
| macOS | `dmg/*.dmg` e `macos/NetSketch.app` |
| Linux | `deb/*.deb` e `appimage/*.AppImage` |

Su macOS, per il `.dmg` **universale** (Apple Silicon + Intel), prima aggiungi i target:

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
```

Poi lancia la build universale:

```bash
npm run tauri build -- --target universal-apple-darwin
```

Per generare un solo formato (es. solo `.deb`):

```bash
npm run tauri build -- --bundles deb
```

### Icone

L'icona sorgente è `src-tauri/icons/app-icon.svg`. Dopo averla modificata, rigenera
le icone di tutte le piattaforme:

```bash
npx tauri icon src-tauri/icons/app-icon.svg -o src-tauri/icons
```

---

## Integrazione continua (GitHub Actions)

- **`.github/workflows/ci.yml`** — a ogni push su `main` e a ogni pull request: `svelte-check`,
  test Vitest, build del frontend e `cargo test`.
- **`.github/workflows/release.yml`** — quando si pubblica un tag `v*`: compila su Windows,
  macOS (universale) e Linux e crea una **release in bozza** con tutti gli installer, nel
  repository pubblico indicato dalla variabile `RELEASES_REPO` (oppure in questo, se non è impostata).

Per pubblicare una versione:

1. aggiorna `version` in `package.json`;
2. fai commit, poi crea e invia il tag:

   ```bash
   git tag v0.2.0
   ```

   ```bash
   git push origin main --tags
   ```

3. al termine del workflow apri la bozza su GitHub, controlla e pubblica.

Non serve nessuna configurazione per avere build funzionanti **non firmate**. Firma
Windows/macOS e aggiornamento automatico sono facoltativi e si attivano aggiungendo
secret e variabili al repository: vedi [FIRMA-E-DISTRIBUZIONE.md](docs/FIRMA-E-DISTRIBUZIONE.md).

---

## Licenza

Software proprietario, tutti i diritti riservati: vedi [LICENSE](LICENSE).

Componenti di terze parti: i font **Inter** e **JetBrains Mono** sono distribuiti con licenza
SIL Open Font License 1.1 (`src-tauri/fonts/LICENSE-*.txt`); le librerie (Tauri, Svelte,
resvg, krilla e altre) con le rispettive licenze open source (MIT e/o Apache-2.0).
