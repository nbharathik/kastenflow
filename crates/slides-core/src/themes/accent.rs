//! An accent that can be read. The accent colours words as well as lines, so a colour a person picks
//! is taken darker on light paper, or lighter on dark, until words in it stand out from both
//! backgrounds. Its hue stays.

use crate::lint::color::{Rgb, contrast};
use crate::model::Colors;

/// What WCAG asks of text.
const ENOUGH: f64 = 4.5;
/// How far towards ink each try goes.
const STEP: f64 = 0.02;

/// Whether these are the colours of a dark design: light words on a dark ground.
pub fn is_dark(colors: &Colors) -> bool {
    Rgb::parse(&colors.bg1).is_some_and(|ground| ground.luminance() <= 0.18)
}

/// `wanted` as it can be used in a deck of these colours: itself when it reads well on both
/// backgrounds, else the nearest darker (or lighter) one that does. None when it is no `#rrggbb`.
pub fn readable_accent(colors: &Colors, wanted: &str) -> Option<String> {
    let wanted = Rgb::parse(wanted)?;
    let grounds = [Rgb::parse(&colors.bg1)?, Rgb::parse(&colors.bg2)?];
    let worst = |c: Rgb| {
        grounds
            .iter()
            .map(|g| contrast(c, *g))
            .fold(f64::INFINITY, f64::min)
    };
    // Towards whichever end of the scale is further from the paper.
    let end = if is_dark(colors) {
        Rgb(1.0, 1.0, 1.0)
    } else {
        Rgb(0.0, 0.0, 0.0)
    };
    (0..=50)
        .map(|n| Rgb::parse(&end.over(f64::from(n) * STEP, wanted).hex()).unwrap_or(end))
        .find(|c| worst(*c) >= ENOUGH)
        .or(Some(end))
        .map(Rgb::hex)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::themes;

    #[test]
    fn a_pale_accent_is_darkened_on_white_and_a_dark_one_lightened_on_black() {
        for (theme, wanted) in [(themes::light(), "#ffd60a"), (themes::dark(), "#14213d")] {
            let made = readable_accent(&theme.colors, wanted).unwrap();
            let c = Rgb::parse(&made).unwrap();
            for ground in [&theme.colors.bg1, &theme.colors.bg2] {
                assert!(
                    contrast(c, Rgb::parse(ground).unwrap()) >= 4.5,
                    "{made} on {ground}"
                );
            }
        }
    }

    #[test]
    fn an_accent_that_reads_well_is_left_alone() {
        let colors = themes::light().colors;
        assert_eq!(
            readable_accent(&colors, "#1f5fbf").as_deref(),
            Some("#1f5fbf")
        );
        assert_eq!(readable_accent(&colors, "blue"), None);
    }
}
