# Codice privato, installer pubblici

Obiettivo: il codice sorgente resta in un repository **privato** (`fpacenza/NetSketch`),
mentre gli installer si scaricano da un repository **pubblico** che contiene solo un README
e le release (per esempio `fpacenza/NetSketch-download`).

Serve un repository separato perché GitHub non permette di scaricare le release di un
repository privato a chi non vi ha accesso.

```
fpacenza/NetSketch            (PRIVATO)   codice, CI, workflow di rilascio
        │  tag v* → build Windows / macOS / Linux
        ▼
fpacenza/NetSketch-download   (PUBBLICO)  README + release con gli installer
```

## Configurazione (una volta sola)

### 1. Crea il repository pubblico dei download

1. Su GitHub: **New repository** → nome `NetSketch-download` → **Public**.
2. Spunta **Add a README file** (serve almeno un commit sul ramo `main`).
3. Sostituisci il README con il contenuto di [`README-PUBBLICO.md`](README-PUBBLICO.md).

### 2. Crea un token che possa pubblicare solo lì

Il token automatico delle Actions può scrivere solo nel repository in cui gira il
workflow, quindi ne serve uno dedicato:

1. **Settings** (del tuo profilo) → **Developer settings** → **Personal access tokens** →
   **Fine-grained tokens** → **Generate new token**.
2. Nome: `NetSketch release`.
3. Scadenza: la più lunga che accetti, e annotati di rinnovarlo.
4. **Repository access**: *Only select repositories* → solo `NetSketch-download`.
5. **Permissions → Repository permissions → Contents: Read and write**. Nient'altro.
6. Genera e copia il token.

### 3. Collega i due repository

Nel repository **privato** `NetSketch`, in **Settings → Secrets and variables → Actions**:

| Tipo | Nome | Valore |
|---|---|---|
| Secret | `RELEASES_TOKEN` | il token del punto 2 |
| Variabile (scheda *Variables*) | `RELEASES_REPO` | `fpacenza/NetSketch-download` |

Da questo momento ogni rilascio pubblica gli installer nel repository pubblico.
Se togli la variabile, le release tornano a essere create nel repository del codice.

### 4. Rendi privato il repository del codice

`NetSketch` → **Settings** → in fondo **Danger Zone** → **Change repository visibility**
→ **Make private**.

Le release eventualmente già presenti in questo repository non saranno più scaricabili
dal pubblico.

## Pubblicare una versione

1. Aggiorna `version` in `package.json` e fai commit su `main`.
2. Crea il tag `vX.Y.Z`: da terminale (`git tag` + `git push origin vX.Y.Z`) oppure dalla
   pagina Releases del repository privato.
3. Il workflow **Release** compila sui tre sistemi e crea una **bozza** nel repository
   **pubblico**. Controlla gli allegati e premi **Publish release**.

Il tag nel repository pubblico punta al suo ramo `main` (che contiene solo il README):
nessun file del codice viene copiato lì.

## Cosa sapere

- **Ciò che è già stato pubblico.** Finché il repository è stato pubblico chiunque poteva
  vederlo o clonarlo; renderlo privato impedisce l'accesso da ora in poi, non annulla
  eventuali copie già fatte. Al momento della configurazione non risultavano fork.
- **Il codice "chiuso" non è illeggibile.** Il lato Rust è compilato; l'interfaccia è
  JavaScript minificato incluso nell'eseguibile e, con un po' di impegno, si può estrarre.
  È così per tutte le app desktop basate su tecnologie web: la protezione vera è la
  licenza (vedi `LICENSE`), non l'offuscamento.
- **Minuti di GitHub Actions.** Nei repository privati i minuti delle Actions sono
  conteggiati nel piano dell'account, e i runner macOS e Windows valgono più minuti di
  quelli Linux. Un rilascio completo consuma molto più di un normale controllo CI:
  verifica il consumo in **Settings → Billing and plans**.
- **Aggiornamento automatico.** Se lo attivi (vedi `FIRMA-E-DISTRIBUZIONE.md`), l'app
  cerca le nuove versioni nel repository pubblico: il workflow imposta l'indirizzo giusto
  da solo.
- **Licenze di terze parti.** Gli installer includono componenti open source (MIT,
  Apache-2.0, OFL) che restano soggetti alle loro licenze; distribuirli in un'app chiusa
  è consentito, a condizione di riportarne gli avvisi di copyright.
