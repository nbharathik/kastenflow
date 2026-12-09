//! How tall a sticky or shape must be for its words. An estimate from the
//! number of characters, not a measurement: the app draws a sticky's words
//! at 14 px with 20 px lines, about 7 px a character, inside 14 px of padding
//! at the sides and 12 px above and below. Shapes with curved or slanted sides
//! have less room inside, so they get half as much again.

const LINE: i64 = 20;
const PAD_X: i64 = 14;
const PAD_Y: i64 = 12;
/// The shortest a node is made to fit.
pub(super) const LEAST: i64 = 60;

/// The height `text` needs in a node `width` wide, drawn as `shape` (None
/// for a plain sticky).
pub(super) fn needed_height(text: &str, width: i64, shape: Option<&str>) -> i64 {
    let inner = (width - 2 * PAD_X).max(40);
    // About 7.2 px a character: ten characters in 72 px.
    let per_line = ((inner * 10) / 72).max(1) as usize;
    let lines: usize = text
        .split('\n')
        .map(|paragraph| paragraph.chars().count().div_ceil(per_line).max(1))
        .sum();
    let height = 2 * PAD_Y + lines as i64 * LINE;
    match shape {
        Some("ellipse" | "diamond" | "triangle" | "hexagon") => height * 3 / 2,
        _ => height,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_short_line_needs_one_line_and_long_text_wraps() {
        assert_eq!(needed_height("Hi", 260, None), 44);
        // 260 - 28 = 232 px: 32 characters a line, so 100 characters take 4 lines.
        assert_eq!(needed_height(&"a".repeat(100), 260, None), 24 + 4 * 20);
        assert_eq!(needed_height("one\ntwo\n\nfour", 260, None), 24 + 4 * 20);
        assert_eq!(needed_height("Hi", 260, Some("ellipse")), 66);
    }
}
