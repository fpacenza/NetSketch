//! Font incorporati nell'eseguibile, condivisi da PNG (resvg) e PDF (krilla).
//!
//! Si usano SOLO questi font, mai quelli di sistema: il risultato non dipende
//! da cosa è installato sul computer ed è identico su Windows, macOS e Linux.

use std::sync::{Arc, LazyLock};

use resvg::usvg::fontdb::Database;

pub static FONTS: LazyLock<Arc<Database>> = LazyLock::new(|| {
    let mut db = Database::new();
    db.load_font_data(include_bytes!("../fonts/Inter-Regular.otf").to_vec());
    db.load_font_data(include_bytes!("../fonts/Inter-SemiBold.otf").to_vec());
    db.load_font_data(include_bytes!("../fonts/Inter-Bold.otf").to_vec());
    db.load_font_data(include_bytes!("../fonts/JetBrainsMono-SemiBold.ttf").to_vec());
    db.load_font_data(include_bytes!("../fonts/JetBrainsMono-Bold.ttf").to_vec());
    // Le famiglie generiche (ultimo fallback delle liste font-family del
    // disegno) puntano anch'esse ai font incorporati.
    db.set_sans_serif_family("Inter");
    db.set_serif_family("Inter");
    db.set_monospace_family("JetBrains Mono");
    Arc::new(db)
});

/// Opzioni di parsing SVG con i font incorporati.
pub fn svg_options() -> resvg::usvg::Options<'static> {
    resvg::usvg::Options {
        fontdb: FONTS.clone(),
        ..Default::default()
    }
}
