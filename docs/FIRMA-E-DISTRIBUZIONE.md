# Firma del codice, notarizzazione e distribuzione

NetSketch si può distribuire **anche senza firma digitale**: gli installer funzionano lo stesso,
ma Windows e macOS mostrano un avviso al primo avvio. Questa guida spiega cosa succede,
come superare gli avvisi e, se lo si desidera, come firmare le build.

> **In breve.** Per l'uso in classe o in un laboratorio basta la build non firmata
> più le istruzioni della sezione "Senza firma". La firma serve quando si distribuisce
> a molte persone che non si possono assistere.

---

## 1. Senza firma: cosa vedono gli utenti e come procedere

### Windows — SmartScreen

Aprendo `NetSketch_x.y.z_x64-setup.exe` o il `.msi` compare
**"Windows ha protetto il PC"** (Microsoft Defender SmartScreen), perché l'eseguibile
non ha una firma né una "reputazione" accumulata.

Per installare:

1. clic su **Ulteriori informazioni**;
2. clic su **Esegui comunque**.

Nei PC di laboratorio gestiti centralmente l'amministratore può distribuire il `.msi`
con le normali policy (GPO, Intune), che non passano da SmartScreen.

Se il file arriva dal browser può risultare "bloccato": *tasto destro → Proprietà →
spunta "Annulla blocco" → OK*.

### macOS — Gatekeeper

Un'app non firmata e non notarizzata scaricata da Internet viene bloccata con
**"Impossibile aprire NetSketch perché lo sviluppatore non può essere verificato"**
oppure, sui Mac più recenti, **"NetSketch è danneggiato"** (non è vero: è l'attributo
di quarantena).

Per aprirla (una volta sola):

- **macOS 15 Sequoia e successivi**: prova ad aprire l'app, poi
  *Impostazioni di Sistema → Privacy e sicurezza*, in fondo clic su **Apri comunque**
  accanto al messaggio su NetSketch, e conferma con la password.
- **macOS 14 e precedenti**: *clic destro (o Ctrl+clic) sull'app in Applicazioni →
  Apri → Apri*.
- Se compare "è danneggiato", da Terminale:

  ```bash
  xattr -dr com.apple.quarantine /Applications/NetSketch.app
  ```

### Linux

Nessun avviso. Il `.deb` si installa con:

```bash
sudo apt install ./NetSketch_0.1.0_amd64.deb
```

L'`.AppImage` va reso eseguibile:

```bash
chmod +x NetSketch_0.1.0_amd64.AppImage
```

Sulle distribuzioni recenti l'AppImage richiede `libfuse2` (su Ubuntu 24.04: `sudo apt install libfuse2t64`).

---

## 2. Firma su Windows

Esistono due strade.

**A. Azure Trusted Signing** (consigliata, economica, ~10 $/mese)
Richiede un'identità verificata (azienda, oppure persona fisica nei paesi supportati).
Si configura in `tauri.conf.json` con `bundle.windows.signCommand` usando lo strumento
`trusted-signing-cli`; vedi la guida ufficiale Tauri "Windows Code Signing".

**B. Certificato OV/EV di un'autorità di certificazione**
Dal 2023 i certificati sono forniti solo su token hardware o HSM in cloud, quindi la firma
in CI richiede il servizio cloud del fornitore (anche qui tramite `signCommand`).

Note:

- Con un certificato **OV** l'avviso SmartScreen sparisce solo dopo che il file ha
  accumulato reputazione (molti download). Con **EV** o Trusted Signing la reputazione
  è immediata o molto più rapida.
- La firma va applicata sia all'`.exe` di NetSketch sia agli installer: Tauri lo fa
  automaticamente quando la firma è configurata.

## 3. Firma e notarizzazione su macOS

Serve l'iscrizione all'**Apple Developer Program** (99 $/anno).

1. Da Xcode o dal portale sviluppatori crea un certificato **Developer ID Application**.
2. Esportalo dal Portachiavi come `.p12` con una password e convertilo in base64:

   ```bash
   base64 -i certificato.p12 | pbcopy
   ```

3. Crea una **password specifica per app** su appleid.apple.com (per la notarizzazione).
4. Su GitHub, *Settings → Secrets and variables → Actions*, aggiungi i secret:

| Secret | Valore |
|---|---|
| `APPLE_CERTIFICATE` | il `.p12` in base64 |
| `APPLE_CERTIFICATE_PASSWORD` | la password del `.p12` |
| `APPLE_SIGNING_IDENTITY` | es. `Developer ID Application: Nome Cognome (TEAMID)` |
| `APPLE_ID` | l'email dell'account sviluppatore |
| `APPLE_PASSWORD` | la password specifica per app |
| `APPLE_TEAM_ID` | l'ID del team (10 caratteri) |

Il workflow `release.yml` li passa a Tauri **solo se presenti**: Tauri firma l'app,
la invia ad Apple per la notarizzazione, attende l'esito e "graffa" il ticket al `.dmg`.
Un'app firmata e notarizzata si apre con un doppio clic, senza avvisi.

## 4. Aggiornamento automatico (facoltativo)

L'updater di Tauri scarica le nuove versioni dalle release GitHub e ne verifica la
**firma crittografica** (distinta dalla firma del codice: è gratuita e indipendente da
Apple e Microsoft).

**Di default è disattivato**: senza chiave pubblica il plugin non viene registrato e la voce
*Aiuto → Controlla aggiornamenti* spiega che gli aggiornamenti automatici non sono attivi.
Anche quando è attivo, l'utente può disattivare il controllo all'avvio dalle preferenze.

Per attivarlo:

1. Genera una coppia di chiavi (conserva la privata in un posto sicuro: se la perdi,
   le installazioni esistenti non potranno più aggiornarsi):

   ```bash
   npx tauri signer generate -w ~/.tauri/netsketch.key
   ```

2. Su GitHub aggiungi:
   - il **secret** `TAURI_SIGNING_PRIVATE_KEY` con il contenuto di `~/.tauri/netsketch.key`;
   - il **secret** `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` con la password scelta (se c'è);
   - la **variabile** (non secret) `UPDATER_PUBKEY` con il contenuto di `~/.tauri/netsketch.key.pub`.
3. Pubblica una nuova release. Il workflow inserisce la chiave pubblica e l'endpoint
   `https://github.com/<utente>/<repo>/releases/latest/download/latest.json` nella
   configurazione, genera le firme `.sig` e il file `latest.json`.

L'updater considera solo le release **pubblicate** (non le bozze) e marcate come *latest*.

Per disattivarlo di nuovo basta eliminare la variabile `UPDATER_PUBKEY`: le build successive
non conterranno l'updater.

## 5. Pubblicare una versione

1. Aggiorna `version` in `package.json` (Tauri la legge da lì).
2. Fai commit e crea il tag:

   ```bash
   git tag v0.2.0
   ```

   ```bash
   git push origin main --tags
   ```

3. Il workflow **Release** crea una **bozza** di release con tutti gli installer
   (circa 15–20 minuti).
4. Controlla gli allegati, scrivi le note e premi **Publish release**.
