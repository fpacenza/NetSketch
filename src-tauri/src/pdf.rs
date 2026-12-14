//! Conversione di pagine SVG in un unico PDF con krilla.
//!
//! Il PDF è vettoriale: disegno e tabelle restano nitidi a qualunque zoom e in
//! stampa, il testo è selezionabile e ricercabile, e i font incorporati (solo i
//! caratteri usati) garantiscono lo stesso aspetto su ogni sistema.

use krilla::geom::Size;
use krilla::metadata::Metadata;
use krilla::page::PageSettings;
use krilla::Document;
use krilla_svg::{SurfaceExt, SvgSettings};
use resvg::usvg;

use crate::fonts::svg_options;

/// Numero massimo di pagine accettate (protezione da richieste anomale).
const MAX_PAGES: usize = 500;

/// Crea un PDF con una pagina per ogni SVG; la dimensione di ogni pagina è
/// quella dell'SVG (in punti tipografici).
pub fn svgs_to_pdf(pages: &[String], title: &str) -> Result<Vec<u8>, String> {
    if pages.is_empty() {
        return Err("Nessuna pagina da esportare".into());
    }
    if pages.len() > MAX_PAGES {
        return Err(format!("Troppe pagine ({}, massimo {MAX_PAGES})", pages.len()));
    }

    let opt = svg_options();
    let mut document = Document::new();
    for (i, svg) in pages.iter().enumerate() {
        let tree = usvg::Tree::from_str(svg, &opt)
            .map_err(|e| format!("Pagina {}: SVG non valido: {e}", i + 1))?;
        let (w, h) = (tree.size().width(), tree.size().height());
        let settings = PageSettings::from_wh(w, h)
            .ok_or_else(|| format!("Pagina {}: dimensioni non valide", i + 1))?;
        let size = Size::from_wh(w, h).ok_or_else(|| format!("Pagina {}: dimensioni non valide", i + 1))?;

        let mut page = document.start_page_with(settings);
        let mut surface = page.surface();
        surface
            .draw_svg(&tree, size, SvgSettings::default())
            .ok_or_else(|| format!("Pagina {}: disegno non riuscito", i + 1))?;
        surface.finish();
        page.finish();
    }

    document.set_metadata(
        Metadata::new()
            .title(title.to_string())
            .language("it".to_string())
            .creator("NetSketch".to_string()),
    );
    document
        .finish()
        .map_err(|e| format!("Creazione del PDF non riuscita: {e:?}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = r#"<svg xmlns="http://www.w3.org/2000/svg" width="842" height="595">
        <rect width="842" height="595" fill="white"/>
        <text x="36" y="46" font-family="Inter" font-weight="700" font-size="17">Esercizio àèìòù</text>
        <text x="36" y="80" font-family="Inter" font-size="9">10.0.0.0/8</text>
    </svg>"#;

    #[test]
    fn builds_multi_page_pdf() {
        let pdf = svgs_to_pdf(&[PAGE.to_string(), PAGE.to_string()], "Prova").expect("pdf");
        assert!(pdf.starts_with(b"%PDF-"));
        // Gli oggetti sono compressi: qui si controlla solo che il file sia
        // completo; pagine, testo e font sono verificati con pdfinfo/pdftotext.
        assert!(pdf.len() > 1000);
        assert!(String::from_utf8_lossy(&pdf[pdf.len() - 32..]).contains("%%EOF"));
    }

    #[test]
    fn rejects_bad_input() {
        assert!(svgs_to_pdf(&[], "x").is_err());
        assert!(svgs_to_pdf(&["non svg".into()], "x").is_err());
    }
}
