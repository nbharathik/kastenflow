//! The colours of the earlier themes, and how a palette is written down. The ten names are the ones a PPTX theme has,
//! so a deck exports and imports its palette without translation.

use crate::model::Colors;

pub(super) fn colors(text1: &str, text2: &str, bg1: &str, bg2: &str, accents: [&str; 6]) -> Colors {
    let [accent1, accent2, accent3, accent4, accent5, accent6] = accents.map(str::to_owned);
    Colors {
        text1: text1.to_owned(),
        text2: text2.to_owned(),
        bg1: bg1.to_owned(),
        bg2: bg2.to_owned(),
        accent1,
        accent2,
        accent3,
        accent4,
        accent5,
        accent6,
        extra: crate::model::Extra::new(),
    }
}

/// Decks made with the first white theme carry these: white paper, dark grey ink, and the blue, red, yellow and green of Google's own slides.
pub(super) fn light() -> Colors {
    colors(
        "#202124",
        "#5f6368",
        "#ffffff",
        "#f1f3f4",
        [
            "#1a73e8", "#ea4335", "#fbbc04", "#34a853", "#ff6d01", "#46bdc6",
        ],
    )
}

/// Warm paper and brown ink, with muted accents that print well.
pub(super) fn serif() -> Colors {
    colors(
        "#2b2118",
        "#6b5d4d",
        "#fffdf8",
        "#f3efe6",
        [
            "#8c2f39", "#1f6f8b", "#c58b1b", "#3f7d4a", "#b5541b", "#5b4a8a",
        ],
    )
}

/// Midnight blue paper and amber for the one thing to look at; the accents are bright enough
/// to hold their own on it.
pub(super) fn pitch() -> Colors {
    colors(
        "#f8fafc",
        "#aab6cc",
        "#0b1b3a",
        "#142a52",
        [
            "#ffb703", "#3ddc97", "#ff6b6b", "#4cc9f0", "#b794f6", "#f4a261",
        ],
    )
}

/// Near-black with a cyan that glows against it.
pub(super) fn dark_studio() -> Colors {
    colors(
        "#f4f4f5",
        "#a1a1aa",
        "#09090b",
        "#18181b",
        [
            "#22d3ee", "#a78bfa", "#fbbf24", "#34d399", "#fb7185", "#60a5fa",
        ],
    )
}
