//! Rasterizzazione SVG → PNG con resvg.
//!
//! Perché lato Rust e non con un `<canvas>` nel WebView: ogni sistema operativo
//! usa un motore diverso (WebView2, WKWebView, WebKitGTK) con antialiasing e
//! hinting dei font differenti. resvg invece produce gli stessi pixel ovunque,
//! e i font (Inter e JetBrains Mono) sono incorporati nell'eseguibile: il PNG
//! esportato è quindi identico su Windows, macOS e Linux (vedi `fonts.rs`).

use resvg::{tiny_skia, usvg};

use crate::fonts::svg_options;

/// Lato massimo consentito del PNG, in pixel: protegge da richieste che
/// esaurirebbero la memoria (16384² × 4 byte ≈ 1 GiB è già il limite pratico).
const MAX_SIDE: u32 = 16_384;

/// Converte un documento SVG in PNG con il fattore di scala indicato (1, 2, 3…).
pub fn svg_to_png(svg: &str, scale: f32) -> Result<Vec<u8>, String> {
    if !(scale.is_finite() && scale > 0.0 && scale <= 8.0) {
        return Err(format!("Fattore di scala non valido: {scale}"));
    }

    let tree = usvg::Tree::from_str(svg, &svg_options())
        .map_err(|e| format!("SVG non valido: {e}"))?;

    let size = tree.size();
    let width = (size.width() * scale).ceil() as u32;
    let height = (size.height() * scale).ceil() as u32;
    if width == 0 || height == 0 || width > MAX_SIDE || height > MAX_SIDE {
        return Err(format!(
            "Dimensioni dell'immagine non supportate: {width}×{height} px (massimo {MAX_SIDE} px per lato). Prova una scala minore."
        ));
    }

    // Il pixmap parte trasparente: lo sfondo bianco, se richiesto, è già un
    // <rect> nel documento SVG generato dal frontend.
    let mut pixmap = tiny_skia::Pixmap::new(width, height)
        .ok_or_else(|| "Memoria insufficiente per l'immagine".to_string())?;
    resvg::render(
        &tree,
        tiny_skia::Transform::from_scale(scale, scale),
        &mut pixmap.as_mut(),
    );
    pixmap
        .encode_png()
        .map_err(|e| format!("Codifica PNG non riuscita: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_text_with_bundled_fonts() {
        let svg = r#"<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40">
            <rect width="100" height="40" fill="white"/>
            <text x="5" y="25" font-family="Inter" font-weight="700" font-size="16">R1</text>
        </svg>"#;
        let png = svg_to_png(svg, 2.0).expect("render");
        // Firma PNG
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
        // Dimensioni nell'header IHDR: 200×80
        assert_eq!(u32::from_be_bytes(png[16..20].try_into().unwrap()), 200);
        assert_eq!(u32::from_be_bytes(png[20..24].try_into().unwrap()), 80);
    }

    #[test]
    fn rejects_bad_input() {
        assert!(svg_to_png("non è svg", 1.0).is_err());
        assert!(svg_to_png("<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>", 0.0).is_err());
    }
}
