//! Lato nativo di NetSketch.
//!
//! È volutamente minimo: tutta la logica (generazione, allocazione, routing,
//! rendering SVG, export) vive nel core TypeScript. Qui ci sono solo:
//!  - la registrazione dei plugin ufficiali Tauri (dialog, fs, store, …);
//!  - la rasterizzazione PNG con resvg (vedi `raster.rs`);
//!  - la creazione del PDF vettoriale con krilla (vedi `pdf.rs`);
//!  - la consegna al frontend dei file `.topo` aperti dal sistema operativo
//!    (doppio clic su un file associato, "Apri con", seconda istanza).

mod fonts;
mod pdf;
mod raster;

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};

/// Evento inviato al frontend quando il sistema chiede di aprire un file.
const OPEN_FILE_EVENT: &str = "open-file";

/// File da aprire arrivati prima che il frontend fosse pronto ad ascoltarli.
///
/// All'avvio (doppio clic su un `.topo`) il percorso arriva molto prima che
/// l'interfaccia sia caricata: lo mettiamo in coda e il frontend lo ritira con
/// `take_opened_files`. Da quel momento in poi i file successivi vengono
/// inviati direttamente con l'evento `open-file`.
#[derive(Default)]
struct OpenedFiles {
    inner: Mutex<OpenedFilesInner>,
}

#[derive(Default)]
struct OpenedFilesInner {
    frontend_ready: bool,
    pending: Vec<String>,
}

/// Consegna un file al frontend, o lo accoda se il frontend non è ancora pronto.
fn deliver_file(app: &AppHandle, path: String) {
    let state = app.state::<OpenedFiles>();
    let mut inner = state.inner.lock().unwrap_or_else(|e| e.into_inner());
    if inner.frontend_ready {
        drop(inner);
        let _ = app.emit(OPEN_FILE_EVENT, path);
        focus_main_window(app);
    } else {
        inner.pending.push(path);
    }
}

fn focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

/// Estrae dagli argomenti della riga di comando i file `.topo` esistenti.
/// I percorsi relativi sono risolti rispetto a `cwd` (la cartella da cui è
/// stata lanciata l'istanza che li ha ricevuti).
fn topo_files_from_args(args: &[String], cwd: &Path) -> Vec<String> {
    args.iter()
        .skip(1) // il primo argomento è l'eseguibile
        .filter(|a| !a.starts_with('-'))
        .map(PathBuf::from)
        .filter(|p| {
            p.extension()
                .map(|e| e.eq_ignore_ascii_case("topo"))
                .unwrap_or(false)
        })
        .map(|p| if p.is_absolute() { p } else { cwd.join(p) })
        .filter(|p| p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

/// Il frontend è pronto: restituisce i file in coda e da ora in poi riceverà
/// gli eventi `open-file`.
#[tauri::command]
fn take_opened_files(state: tauri::State<'_, OpenedFiles>) -> Vec<String> {
    let mut inner = state.inner.lock().unwrap_or_else(|e| e.into_inner());
    inner.frontend_ready = true;
    std::mem::take(&mut inner.pending)
}

/// Rasterizza un SVG in PNG. Restituisce i byte grezzi (ArrayBuffer lato JS),
/// senza passare da JSON/base64. Gira su un thread separato per non bloccare
/// l'interfaccia con immagini grandi.
#[tauri::command]
async fn rasterize_svg(svg: String, scale: f32) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || raster::svg_to_png(&svg, scale))
        .await
        .map_err(|e| format!("Errore interno: {e}"))?
        .map(tauri::ipc::Response::new)
}

/// Crea un PDF con una pagina per ogni SVG ricevuto (impaginati dal core).
/// Restituisce i byte grezzi del file, come `rasterize_svg`.
#[tauri::command]
async fn svgs_to_pdf(pages: Vec<String>, title: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || pdf::svgs_to_pdf(&pages, &title))
        .await
        .map_err(|e| format!("Errore interno: {e}"))?
        .map(tauri::ipc::Response::new)
}

/// Indica se questa build ha l'aggiornamento automatico configurato
/// (cioè se in `tauri.conf.json` è presente una chiave pubblica di firma).
#[tauri::command]
fn updater_available(state: tauri::State<'_, UpdaterEnabled>) -> bool {
    state.0
}

struct UpdaterEnabled(bool);

/// Legge dalla configurazione se l'updater ha una chiave pubblica non vuota.
/// Senza chiave il plugin non viene nemmeno registrato: l'app funziona
/// normalmente e il menu "Controlla aggiornamenti" spiega che non è attivo.
fn updater_configured(app: &AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|u| u.get("pubkey"))
        .and_then(|k| k.as_str())
        .map(|k| !k.trim().is_empty())
        .unwrap_or(false)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    // L'istanza singola va registrata per prima: se l'app è già aperta, la
    // seconda istanza passa i propri argomenti alla prima e termina subito.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let files = topo_files_from_args(&argv, Path::new(&cwd));
            if files.is_empty() {
                focus_main_window(app);
            }
            for f in files {
                deliver_file(app, f);
            }
        }));
    }

    let app = builder
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_process::init())
        .manage(OpenedFiles::default())
        .setup(|app| {
            let handle = app.handle().clone();

            // Updater opzionale: attivo solo se configurato (vedi docs/FIRMA-E-DISTRIBUZIONE.md).
            let updater = cfg!(desktop) && updater_configured(&handle);
            #[cfg(desktop)]
            if updater {
                handle.plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            app.manage(UpdaterEnabled(updater));

            // File passati sulla riga di comando (Windows e Linux: doppio clic
            // su un file associato avvia l'app con il percorso come argomento).
            let cwd = std::env::current_dir().unwrap_or_default();
            let args: Vec<String> = std::env::args().collect();
            for f in topo_files_from_args(&args, &cwd) {
                deliver_file(&handle, f);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            take_opened_files,
            rasterize_svg,
            svgs_to_pdf,
            updater_available
        ])
        .build(tauri::generate_context!())
        .expect("errore durante l'avvio di NetSketch");

    app.run(|_handle, _event| {
        // macOS non passa i file come argomenti ma con un evento dedicato
        // (Apple Event "open documents"), sia all'avvio sia ad app già aperta.
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = &_event {
            for url in urls {
                if let Ok(path) = url.to_file_path() {
                    deliver_file(_handle, path.to_string_lossy().into_owned());
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_topo_args() {
        let dir = std::env::temp_dir().join("netsketch-args-test");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.topo"), "{}").unwrap();
        std::fs::write(dir.join("b.txt"), "").unwrap();
        let args = vec![
            "netsketch".to_string(),
            "--flag".to_string(),
            "a.topo".to_string(),
            "b.txt".to_string(),
            "missing.topo".to_string(),
        ];
        let files = topo_files_from_args(&args, &dir);
        assert_eq!(files.len(), 1);
        assert!(files[0].ends_with("a.topo"));
    }
}
