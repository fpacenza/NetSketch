# Formato di progetto `.topo`

Un file `.topo` è un documento **JSON UTF-8** leggibile e versionabile (per esempio con Git).
Contiene il modello della topologia, i parametri di generazione e lo stato della vista.
**La soluzione non viene salvata**: indirizzi, supernet e tabelle di routing si ricalcolano sempre dal modello, quindi non possono mai essere "disallineati".

Il codice di riferimento è `src/lib/core/fileformat.ts`.

## Struttura

```jsonc
{
  "format": "netsketch-topo",        // identificatore fisso
  "formatVersion": 1,                // versione del formato (intero)
  "app": { "name": "NetSketch", "version": "0.1.0" },
  "createdAt": "2026-12-14T10:00:00.000Z",
  "modifiedAt": "2026-12-14T10:30:00.000Z",
  "generation": {
    "seed": 1,                       // seme del generatore casuale
    "params": { /* tutti i parametri di generazione */ },
    "manuallyEdited": false          // true dopo una modifica nell'editor
  },
  "topology": { /* vedi sotto */ },
  "view": { "zoom": 1, "pan": { "x": 0, "y": 0 }, "grid": true, "snap": true }
}
```

### `topology`

| Campo | Tipo | Significato |
|---|---|---|
| `startNetwork` | stringa | Rete di partenza in CIDR, es. `"10.0.0.0/15"` |
| `naming` | oggetto | Prefissi dei nomi: `routerPrefix` (`R`), `bdPrefix` (`BD`), `pcPrefix` (`PC`), `ifLan` (`G0/`), `ifLink` (`G1/`), `ifPc` (`Fa`) |
| `showAreas` | booleano | Mostra i riquadri delle aree |
| `routers` | elenco | `{ id, name, pos }` — `pos` è il centro del router |
| `lans` | elenco | Domini di broadcast LAN (vedi sotto) |
| `links` | elenco | Collegamenti tra router, ognuno un dominio /30 |
| `pcs` | elenco | `{ id, name, lanId, iface, pos }` |
| `areas` | elenco | `{ id, name, color }` — colore `#rrggbb` |

Dominio LAN:

```json
{
  "id": "l3", "name": "BD3", "minIP": 260,
  "routerId": "r1", "routerIface": { "value": "G0/2", "auto": true },
  "areaId": "a1", "pos": { "x": 523, "y": 714 }
}
```

Collegamento tra router:

```json
{
  "id": "k1", "name": "BD9", "a": "r1", "b": "r2",
  "ifaceA": { "value": "G1/0", "auto": true },
  "ifaceB": { "value": "G1/0", "auto": true },
  "pos": null
}
```

- `pos: null` significa "posizione automatica" (al centro del collegamento o sull'arco).
- Ogni nome di interfaccia ha `auto`: se `true` il nome viene ricalcolato quando cambia la topologia; se `false` è stato scritto a mano e viene rispettato.
- `routerId`, `areaId` e `lanId` possono essere `null` (elemento scollegato): il file si apre comunque e l'editor segnala l'errore di validazione.
- Gli `id` sono stringhe uniche in tutto il file; i `name` sono quelli mostrati nel disegno.

## Compatibilità e versioni

- **File di una versione precedente**: all'apertura vengono aggiornati in memoria da una catena di migrazioni (`MIGRATIONS[n]` porta il file dalla versione *n* alla *n+1*). Al salvataggio vengono scritti nel formato corrente.
- **File di una versione successiva** (creati con un NetSketch più recente): vengono aperti **in sola lettura**, con un avviso; si possono esportare o salvare con un nuovo nome.
- **Campi sconosciuti** vengono ignorati; i **campi mancanti** facoltativi (`naming`, `showAreas`, `view`, `params`) prendono i valori predefiniti.
- Un file con riferimenti incoerenti o tipi errati viene rifiutato con un messaggio che indica il problema.

### Quando incrementare `formatVersion`

Solo per modifiche **non retrocompatibili** (campo rinominato, significato cambiato). In quel caso:

1. incrementare `FORMAT_VERSION` in `fileformat.ts`;
2. aggiungere la migrazione `MIGRATIONS[vecchia] = (f) => nuovo`;
3. aggiungere un test con un file della versione precedente.

L'aggiunta di un campo facoltativo con un valore predefinito sensato **non** richiede una nuova versione.

## Salvataggio di recupero

Ogni 60 secondi, se ci sono modifiche non salvate, l'app scrive una copia in
`<cartella dati dell'app>/recovery/autosave.topo` (stesso formato). Se l'app si chiude in modo
anomalo, al riavvio propone di ripristinarla. La copia viene eliminata a ogni salvataggio
o chiusura regolare.

| Sistema | Cartella dati dell'app |
|---|---|
| Windows | `%APPDATA%\it.fpacenza.netsketch` |
| macOS | `~/Library/Application Support/it.fpacenza.netsketch` |
| Linux | `~/.local/share/it.fpacenza.netsketch` |
