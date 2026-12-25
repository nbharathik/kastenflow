//! Thai, Chinese, Japanese and the other scripts written without spaces: in
//! the index of words each of their signs stands alone, so that a word is
//! found in the middle of a sentence as a row of signs.

use std::borrow::Cow;

use crate::old_text::unspaced;

/// Stands between the signs: it has no width, and SQLite reads it as the end
/// of a word.
const GAP: char = '\u{200B}';

/// Vowels and tones written over, under or beside a letter. SQLite takes them
/// for no part of a word, and would then find every word with the same
/// letters.
const MARKS: [(u32, u32); 9] = [
    (0x0E31, 0x0E31),
    (0x0E34, 0x0E3A),
    (0x0E47, 0x0E4E),
    (0x0EB1, 0x0EB1),
    (0x0EB4, 0x0EBC),
    (0x0EC8, 0x0ECE),
    (0x102B, 0x103E),
    (0x1056, 0x1059),
    (0x17B4, 0x17D3),
];

/// Whether `c` can be a part of a word.
pub(crate) fn in_word(c: char) -> bool {
    c.is_alphanumeric()
        || MARKS
            .iter()
            .any(|(from, to)| (*from..=*to).contains(&u32::from(c)))
}

/// How SQLite splits text into words, as `tokenize = "…"` takes it.
pub(crate) fn tokenizer() -> String {
    let marks: String = MARKS
        .iter()
        .flat_map(|(from, to)| (*from..=*to).filter_map(char::from_u32))
        .collect();
    format!("unicode61 remove_diacritics 2 tokenchars '{marks}'")
}

/// The text as the index keeps it. Text without such a script stays as it is.
pub(crate) fn apart(text: &str) -> Cow<'_, str> {
    if !text.chars().any(unspaced) {
        return Cow::Borrowed(text);
    }
    let mut out = String::with_capacity(text.len() * 2);
    // One gap between two signs, not two.
    let mut open = false;
    for c in text.chars() {
        let alone = unspaced(c);
        if alone && !open {
            out.push(GAP);
        }
        out.push(c);
        if alone {
            out.push(GAP);
        }
        open = alone;
    }
    Cow::Owned(out)
}

/// Text of the index as it was written.
pub(crate) fn together(text: String) -> String {
    if text.contains(GAP) {
        text.replace(GAP, "")
    } else {
        text
    }
}

/// How many words a snippet shows: a sign that stands alone counts as one.
pub(crate) fn snippet_words(expression: &str) -> u8 {
    if expression.contains(GAP) { 48 } else { 14 }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signs_stand_alone_and_come_back_together() {
        let text = "Café: 明日は図書館 to กินข้าว.";
        assert_eq!(together(apart(text).into_owned()), text);
        assert_eq!(apart("図書 a"), "\u{200B}図\u{200B}書\u{200B} a");
        assert!(matches!(apart("Café"), Cow::Borrowed("Café")));
    }
}
