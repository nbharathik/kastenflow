//! The typefaces of each theme, and what stands in for one that is missing.

use crate::model::{FontSpec, Fonts};

fn font(family: &str, fallback: &[&str]) -> FontSpec {
    FontSpec {
        family: family.to_owned(),
        fallback: fallback.iter().copied().map(str::to_owned).collect(),
        extra: crate::model::Extra::new(),
    }
}

/// Inter and Roboto Mono are open fonts the editor bundles, so a deck set in
/// them looks the same on every machine. Google Slides offers them too.
pub(super) fn sans() -> Fonts {
    let text = ["Helvetica Neue", "Arial", "sans-serif"];
    Fonts {
        heading: font("Inter", &text),
        body: font("Inter", &text),
        code: font("Roboto Mono", &["Consolas", "monospace"]),
        extra: crate::model::Extra::new(),
    }
}

const SANS_FALLBACK: [&str; 3] = ["Helvetica Neue", "Arial", "sans-serif"];

/// The mono face every theme but the serif ones uses for code.
fn roboto_mono() -> FontSpec {
    font("Roboto Mono", &["Consolas", "monospace"])
}

/// Roboto for the headings and Lato for the text under them.
pub(super) fn roboto_lato() -> Fonts {
    Fonts {
        heading: font("Roboto", &SANS_FALLBACK),
        body: font("Lato", &SANS_FALLBACK),
        code: roboto_mono(),
        extra: crate::model::Extra::new(),
    }
}

/// The faces a design or a font pair may name, each with what stands in for it. The open faces that
/// measure the same lead the fallbacks, so lines break in the same places on a computer that has no
/// Cambria or Calibri; the words before a comma are written to a PowerPoint file as they are.
fn known(family: &str) -> FontSpec {
    let fallback: &[&str] = match family {
        "Cambria" => &["Caladea", "Georgia", "serif"],
        "Calibri" => &["Carlito", "Arial", "sans-serif"],
        "Times New Roman" => &["Tinos", "Liberation Serif", "Times", "serif"],
        "Arial" => &["Arimo", "Liberation Sans", "Helvetica", "sans-serif"],
        "Courier New" => &["Liberation Mono", "monospace"],
        "Roboto Mono" => &["Consolas", "monospace"],
        _ => &SANS_FALLBACK,
    };
    font(family, fallback)
}

/// The three faces of a theme, by name.
pub(super) fn set(heading: &str, body: &str, code: &str) -> Fonts {
    Fonts {
        heading: known(heading),
        body: known(body),
        code: known(code),
        extra: crate::model::Extra::new(),
    }
}

/// The pairs of faces offered for a deck: a name a person knows them by, the face of the headings and
/// the face of the text. All of them are bundled, or stood in for by a bundled face of the same width.
pub const PAIRS: [(&str, &str, &str); 9] = [
    ("Inter", "Inter", "Inter"),
    ("Roboto", "Roboto", "Roboto"),
    ("Lato", "Lato", "Lato"),
    ("Calibri", "Calibri", "Calibri"),
    ("Arial", "Arial", "Arial"),
    ("Cambria and Lato", "Cambria", "Lato"),
    ("Cambria and Calibri", "Cambria", "Calibri"),
    ("Times and Arial", "Times New Roman", "Arial"),
    ("Inter and Lato", "Inter", "Lato"),
];

/// The faces of a pair by its name, with a face for code that goes with them.
pub fn pair(name: &str) -> Option<Fonts> {
    let (_, heading, body) = PAIRS
        .iter()
        .find(|(known, ..)| known.eq_ignore_ascii_case(name))?;
    let code = match *body {
        "Calibri" | "Arial" => "Courier New",
        _ => "Roboto Mono",
    };
    Some(set(heading, body, code))
}

/// Cambria, Calibri and Courier New are written to PPTX as they are, so
/// PowerPoint finds them. The open fonts that lead each fallback list measure
/// the same, so lines break in the same places when a deck is drawn without them.
pub(super) fn serif() -> Fonts {
    Fonts {
        heading: font("Cambria", &["Caladea", "Georgia", "serif"]),
        body: font("Calibri", &["Carlito", "Arial", "sans-serif"]),
        code: font("Courier New", &["Liberation Mono", "monospace"]),
        extra: crate::model::Extra::new(),
    }
}
