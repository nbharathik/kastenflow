//! Text in the order people expect: "Item 2" before "Item 10", capitals and
//! accents aside, spaces and signs before digits, digits before letters. The
//! app sorts the same way (`Intl.Collator` with `numeric` and base letters);
//! `fixtures/tables/view-cases.json` holds the cases both are held to.

/// Signs in the order they sort, all of them before the digits.
const SIGNS: &str = "_-–—,;:!¡?¿.…·'‘’\"“”«»()[]{}§@*/\\&#%†•`^°©®+÷×<=>|~←→✓¤¢$£¥€";

/// Letters with a mark that sort as the plain letters before them.
const MARKED: [(&str, &str); 23] = [
    ("a", "àáâãäåāăąǎǟǡǻȁȃȧ"),
    ("ae", "æǣǽ"),
    ("c", "çćĉċč"),
    ("d", "ðďđ"),
    ("e", "èéêëēĕėęěȅȇȩ"),
    ("g", "ĝğġģǧǵ"),
    ("h", "ĥħȟ"),
    ("i", "ìíîïĩīĭįǐȉȋ"),
    ("ij", "ĳ"),
    ("j", "ĵǰ"),
    ("k", "ķǩ"),
    ("l", "ĺļľŀł"),
    ("n", "ñńņňǹ"),
    ("o", "òóôõöøōŏőơǒǫǭǿȍȏȫȭȯȱ"),
    ("oe", "œ"),
    ("r", "ŕŗřȑȓ"),
    ("s", "śŝşšſș"),
    ("ss", "ß"),
    ("t", "ţťț"),
    ("u", "ùúûüũūŭůűųưǔǖǘǚǜȕȗ"),
    ("w", "ŵ"),
    ("y", "ýÿŷȳ"),
    ("z", "źżž"),
];

/// One step of a text as it is compared: a sign, then a whole number, then a letter.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
enum Part {
    Space,
    Sign(usize),
    /// A run of digits: how many without leading zeros, then the digits.
    Number(usize, String),
    Letter(char),
}

/// A text made ready to compare many times.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct NaturalKey(Vec<Part>);

/// A mark that belongs to the letter before it, as text from a Mac has it.
fn joins_letter(c: char) -> bool {
    matches!(c, '\u{300}'..='\u{36f}')
}

fn letters(c: char, out: &mut Vec<Part>) {
    if c.is_ascii_alphabetic() {
        out.push(Part::Letter(c));
        return;
    }
    match MARKED.iter().find(|(_, marked)| marked.contains(c)) {
        Some((plain, _)) => out.extend(plain.chars().map(Part::Letter)),
        None => out.push(Part::Letter(c)),
    }
}

impl NaturalKey {
    pub fn of(text: &str) -> NaturalKey {
        let mut out: Vec<Part> = Vec::with_capacity(text.len());
        let mut chars = text.chars().flat_map(char::to_lowercase).peekable();
        while let Some(c) = chars.next() {
            if joins_letter(c) || c.is_control() && !c.is_whitespace() {
                continue;
            }
            if c.is_whitespace() {
                out.push(Part::Space);
            } else if c.is_ascii_digit() {
                let mut digits = String::from(c);
                while let Some(next) = chars.next_if(char::is_ascii_digit) {
                    digits.push(next);
                }
                let plain = digits.trim_start_matches('0').to_owned();
                out.push(Part::Number(plain.len(), plain));
            } else if let Some(at) = SIGNS.chars().position(|s| s == c) {
                out.push(Part::Sign(at));
            } else if c.is_alphabetic() || c.is_numeric() {
                letters(c, &mut out);
            } else {
                // Any other sign, by its number, after the known ones.
                out.push(Part::Sign(SIGNS.len() + c as usize));
            }
        }
        NaturalKey(out)
    }
}

#[cfg(test)]
mod tests {
    use std::cmp::Ordering;

    use super::*;

    fn natural_cmp(a: &str, b: &str) -> Ordering {
        NaturalKey::of(a).cmp(&NaturalKey::of(b))
    }

    #[test]
    fn numbers_in_text_count_as_numbers() {
        let mut titles = vec![
            "Item 10", "item 2", "Item 1", "Älg", "alfa", "[x]", "2nd", "Zoo",
        ];
        titles.sort_by(|a, b| natural_cmp(a, b));
        assert_eq!(
            titles,
            [
                "[x]", "2nd", "alfa", "Älg", "Item 1", "item 2", "Item 10", "Zoo"
            ]
        );
        assert_eq!(natural_cmp("Cafe\u{301}", "café"), Ordering::Equal);
        assert_eq!(natural_cmp("v007", "V7"), Ordering::Equal);
        assert_eq!(natural_cmp("a", "ab"), Ordering::Less);
    }
}
