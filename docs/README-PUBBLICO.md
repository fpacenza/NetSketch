# NetSketch

Generatore casuale ed **editor grafico di topologie di rete** per esercizi di
**subnetting VLSM e supernetting**, pensato per l'insegnamento di *Sistemi e reti*.

- Topologie casuali riproducibili (seed) con router, domini di broadcast, PC e aree.
- Editor grafico con trascinamento, validazione in tempo reale, touch e LIM.
- Soluzione completa: maschere, indirizzi, supernet, interfacce, tabelle di routing.
- Export: PNG, SVG, **PDF con soluzione**, tabelle CSV, domande **Moodle XML**
  (anche in blocco, adatte a Safe Exam Browser).

## Download

Scarica l'ultima versione dalla pagina **[Releases](../../releases/latest)**:

| Sistema | File |
|---|---|
| Windows 10/11 | `NetSketch_x.y.z_x64-setup.exe` oppure `.msi` |
| macOS 10.15+ (Apple Silicon e Intel) | `NetSketch_x.y.z_universal.dmg` |
| Linux | `.deb` (Debian/Ubuntu) oppure `.AppImage` |

## Primo avvio

Se l'installer non è firmato digitalmente, il sistema mostra un avviso la prima volta.

**Windows** — compare "Windows ha protetto il PC": clic su **Ulteriori informazioni** →
**Esegui comunque**.

**macOS** — apri l'app una volta, poi *Impostazioni di Sistema → Privacy e sicurezza* →
**Apri comunque** (su macOS 14 e precedenti: clic destro sull'app → **Apri**).
Se compare "è danneggiato", da Terminale:

```bash
xattr -dr com.apple.quarantine /Applications/NetSketch.app
```

**Linux** — installa il `.deb`:

```bash
sudo apt install ./NetSketch_*_amd64.deb
```

oppure rendi eseguibile l'AppImage:

```bash
chmod +x NetSketch_*_amd64.AppImage
```

## Licenza

NetSketch è software proprietario: © fpacenza, tutti i diritti riservati.
L'uso gratuito degli installer è consentito per scopi didattici; il codice sorgente non è
distribuito. NetSketch include componenti open source (Tauri, Svelte, resvg, krilla:
licenze MIT/Apache-2.0; font Inter e JetBrains Mono: SIL Open Font License 1.1).

## Segnalazioni

Per problemi o suggerimenti apri una **[Issue](../../issues)** in questo repository.
