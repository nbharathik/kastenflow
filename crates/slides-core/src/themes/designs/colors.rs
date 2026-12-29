//! The colours of the designs, light and dark. The first accent is the one colour a slide uses; it
//! has 4.5 to 1 on both backgrounds, as the two text colours do. The other accents are quiet and
//! meant for a chart with many series: of about the same weight, so none shouts, and words in the colour
//! of the paper can be read on them.

use super::super::palette::colors;
use crate::model::Colors;

/// The quiet accents on light paper.
const QUIET: [&str; 5] = ["#b0562f", "#8b6a19", "#3b7a58", "#6b5ca5", "#3b7887"];
/// The same on dark paper.
const QUIET_DARK: [&str; 5] = ["#e2a07e", "#d9bf74", "#8cc6a4", "#b3a7e0", "#8cc3cf"];

fn light_paper(ink: &str, soft: &str, paper: &str, tint: &str, accent: &str) -> Colors {
    let [a, b, c, d, e] = QUIET;
    colors(ink, soft, paper, tint, [accent, a, b, c, d, e])
}

fn dark_paper(ink: &str, soft: &str, paper: &str, tint: &str, accent: &str) -> Colors {
    let [a, b, c, d, e] = QUIET_DARK;
    colors(ink, soft, paper, tint, [accent, a, b, c, d, e])
}

/// White paper and a clear blue.
pub(super) fn white() -> Colors {
    light_paper("#1c2026", "#59616c", "#ffffff", "#f2f4f6", "#1f5fbf")
}

/// Near-black that is easy on the eyes in a dark room, with the blue brightened.
pub(super) fn night() -> Colors {
    dark_paper("#eceef1", "#a4acb8", "#14171c", "#20252d", "#8ab4f5")
}

/// Warm paper, brown ink and a fired-clay red.
pub(super) fn paper() -> Colors {
    light_paper("#2e2620", "#695b4e", "#fbf6ec", "#f1e8d8", "#a3401d")
}

pub(super) fn paper_dark() -> Colors {
    dark_paper("#f2eadf", "#b8aa98", "#231e19", "#312a23", "#eb9f78")
}

/// White paper and the dark blue of a well-kept firm.
pub(super) fn navy() -> Colors {
    light_paper("#22272e", "#5a6470", "#ffffff", "#eff2f6", "#1b3a63")
}

pub(super) fn navy_dark() -> Colors {
    dark_paper("#e8edf4", "#a3b0c1", "#101c2e", "#1b2a41", "#a9c8f0")
}

/// White paper, black ink and burgundy, as a thesis is bound.
pub(super) fn thesis() -> Colors {
    light_paper("#1d1d1f", "#5c5a5e", "#ffffff", "#f4f1f0", "#7c1f2e")
}

pub(super) fn thesis_dark() -> Colors {
    dark_paper("#efecec", "#afa9ab", "#1b181a", "#292426", "#e79aa4")
}

/// White paper and the deep teal of a chalkboard's frame.
pub(super) fn lecture() -> Colors {
    light_paper("#1d2526", "#566366", "#ffffff", "#eef3f3", "#0f6468")
}

pub(super) fn lecture_dark() -> Colors {
    dark_paper("#e9efed", "#a3b3b0", "#14211f", "#1f302d", "#82cfc4")
}

/// Black on white with one strong red, to be read from the last row.
pub(super) fn stage() -> Colors {
    light_paper("#101114", "#505460", "#ffffff", "#f2f2f4", "#c2183b")
}

pub(super) fn stage_dark() -> Colors {
    dark_paper("#ffffff", "#b4b7c0", "#0b0c0f", "#1c1d22", "#ff8a9b")
}

/// Ink and paper for print, with a blue-green that also reads in grey.
pub(super) fn report() -> Colors {
    light_paper("#1f2328", "#555d66", "#ffffff", "#f2f4f4", "#1f5a73")
}

/// White paper and a dark green.
pub(super) fn green() -> Colors {
    light_paper("#1a211e", "#57615c", "#ffffff", "#eff3f0", "#1d6a49")
}

pub(super) fn green_dark() -> Colors {
    dark_paper("#e8eeea", "#a2b0a8", "#131a17", "#1f2925", "#83cba6")
}

/// White paper, black ink and a vermilion used once.
pub(super) fn vermilion() -> Colors {
    light_paper("#141414", "#5b5b5b", "#ffffff", "#f4f3f1", "#bf3b16")
}

pub(super) fn vermilion_dark() -> Colors {
    dark_paper("#f1f0ee", "#adaba7", "#171717", "#252523", "#ff9d7a")
}
