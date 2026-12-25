//! Letters as the search compares them: lower case and without accents, the
//! way the index's own tokenizer folds them, so what is lit in a text is what
//! was found. Also which scripts write words without spaces between them, and
//! how their runs are cut into pairs of letters.

use std::sync::LazyLock;

/// Lower-case letters by the letter they fold to, as `unicode61
/// remove_diacritics 2` does it.
const ACCENTED: [(char, &str); 26] = [
    ('a', "àáâãäåāăąǎǟǻȁȃȧḁạảấầẩẫậắằẳẵặ"),
    ('b', "ḃḅḇ"),
    ('c', "çćĉċčḉ"),
    ('d', "ďḋḍḏḑḓ"),
    ('e', "èéêëēĕėęěȅȇȩḕḗḙḛḝẹẻẽếềểễệ"),
    ('f', "ḟ"),
    ('g', "ĝğġģǧǵḡ"),
    ('h', "ĥȟḣḥḧḩḫẖ"),
    ('i', "ìíîïĩīĭįǐȉȋḭḯỉị"),
    ('j', "ĵǰ"),
    ('k', "ķǩḱḳḵ"),
    ('l', "ĺļľḷḹḻḽ"),
    ('m', "ḿṁṃ"),
    ('n', "ñńņňǹṅṇṉṋ"),
    ('o', "òóôõöōŏőơǒǫǭȍȏȫȭȯȱṍṏṑṓọỏốồổỗộớờởỡợ"),
    ('p', "ṕṗ"),
    ('r', "ŕŗřȑȓṙṛṝṟ"),
    ('s', "śŝşšſșṡṣṥṧṩẛ"),
    ('t', "ţťțṫṭṯṱẗ"),
    ('u', "ùúûüũūŭůűųưǔǖǘǚǜȕȗṳṵṷṹṻụủứừửữự"),
    ('v', "ṽṿ"),
    ('w', "ŵẁẃẅẇẉẘ"),
    ('x', "ẋẍ"),
    ('y', "ýÿŷȳẏẙỳỵỷỹ"),
    ('z', "źżžẑẓẕ"),
    ('σ', "ς"),
];

/// Every letter below here is looked up; past it there is nothing to fold but case.
const LOOKED_UP: u32 = 0x1F00;

static FOLDED: LazyLock<Vec<char>> = LazyLock::new(|| {
    let lower = |c: char| c.to_lowercase().next().unwrap_or(c);
    let mut table: Vec<char> = (0..LOOKED_UP)
        .map(|n| char::from_u32(n).map_or('\u{FFFD}', lower))
        .collect();
    for (plain, accented) in ACCENTED {
        for c in accented.chars() {
            table[c as usize] = plain;
        }
    }
    for n in 0..table.len() {
        // `É` is `é` by now, and `é` is `e`.
        let low = table[n];
        if (low as u32) < LOOKED_UP {
            table[n] = table[low as usize];
        }
    }
    table
});

/// The letter `c` is compared as; None for an accent written on its own,
/// which belongs to the letter before it.
pub(super) fn letter(c: char) -> Option<char> {
    if c.is_ascii() {
        return Some(c.to_ascii_lowercase());
    }
    if ('\u{300}'..='\u{331}').contains(&c) {
        return None;
    }
    Some(match FOLDED.get(c as usize) {
        Some(folded) => *folded,
        None => c.to_lowercase().next().unwrap_or(c),
    })
}

/// `text` as it is compared. Line ends and marks stay, so lines keep their numbers.
pub(super) fn fold(text: &str) -> String {
    if text.is_ascii() {
        return text.to_ascii_lowercase();
    }
    text.chars().filter_map(letter).collect()
}

/// A folded text that knows where each of its letters came from.
pub(super) struct Folded {
    pub text: String,
    /// For each letter kept: where it is in `text`, in the original in bytes,
    /// and in the original in UTF-16 units; and the ends of all three.
    places: Vec<(u32, u32, u32)>,
}

impl Folded {
    pub fn of(original: &str) -> Folded {
        let mut text = String::with_capacity(original.len());
        let mut places = Vec::with_capacity(original.len() + 1);
        let mut units = 0;
        for (at, c) in original.char_indices() {
            if let Some(folded) = letter(c) {
                places.push((text.len() as u32, at as u32, units));
                text.push(folded);
            }
            units += c.len_utf16() as u32;
        }
        places.push((text.len() as u32, original.len() as u32, units));
        Folded { text, places }
    }

    fn place(&self, at: usize) -> (u32, u32, u32) {
        let found = self.places.partition_point(|p| (p.0 as usize) < at);
        self.places[found.min(self.places.len() - 1)]
    }

    /// Where the letter at `at` is in the original, in bytes.
    pub fn byte(&self, at: usize) -> usize {
        self.place(at).1 as usize
    }

    /// The same in UTF-16 units, as the window counts.
    pub fn unit(&self, at: usize) -> u32 {
        self.place(at).2
    }
}

/// Whether `c` belongs to a script whose words stand inside longer runs:
/// Chinese, Japanese, Thai, Lao, Burmese and Khmer have no spaces between
/// words, and Korean joins its endings to them.
pub(super) fn runs_on(c: char) -> bool {
    matches!(c as u32,
        0x0E01..=0x0E3A | 0x0E40..=0x0E4E | 0x0E81..=0x0ECE | 0x1000..=0x103F
        | 0x1100..=0x11FF | 0x1780..=0x17D3 | 0x3005..=0x3007 | 0x3041..=0x3096
        | 0x3099..=0x309F | 0x30A1..=0x30FA | 0x30FC..=0x30FF | 0x3131..=0x318E
        | 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xA960..=0xA97C | 0xAC00..=0xD7FB
        | 0xF900..=0xFAFF | 0xFF66..=0xFF9F | 0x20000..=0x3FFFF)
}

/// Whether `c` is part of a word.
pub(super) fn in_word(c: char) -> bool {
    c.is_alphanumeric() || runs_on(c)
}

/// The words of a folded text.
pub(super) fn words(folded: &str) -> impl Iterator<Item = &str> {
    folded
        .split(|c: char| !in_word(c))
        .filter(|w| !w.is_empty())
}

/// A word cut where its script changes: `使用kastenflow` is two parts.
fn parts(word: &str) -> Vec<(bool, &str)> {
    let mut out = Vec::new();
    let mut from = 0;
    let mut before: Option<bool> = None;
    for (at, c) in word.char_indices() {
        let now = runs_on(c);
        if let Some(was) = before.filter(|was| *was != now) {
            out.push((was, &word[from..at]));
            from = at;
        }
        before = Some(now);
    }
    if let Some(was) = before {
        out.push((was, &word[from..]));
    }
    out
}

/// Each two letters of `run` that stand together, with a space after each.
fn push_pairs(run: &str, out: &mut String) {
    let mut before: Option<char> = None;
    for c in run.chars() {
        if let Some(first) = before {
            out.push(first);
            out.push(c);
            out.push(' ');
        }
        before = Some(c);
    }
}

/// What the table of pairs keeps of a text: its runs as overlapping pairs,
/// each run closed by its last letter alone (so one letter finds it too), and
/// the words of other scripts that touch a run. Empty for most texts.
pub(super) fn pairs_of(text: &str) -> String {
    let mut out = String::new();
    // Every script that runs on takes three bytes a letter or more.
    if !text.bytes().any(|b| b >= 0xE0) {
        return out;
    }
    let folded = fold(text);
    for word in words(&folded).filter(|w| w.contains(runs_on)) {
        for (run, part) in parts(word) {
            if run {
                push_pairs(part, &mut out);
                out.extend(part.chars().last());
            } else {
                out.push_str(part);
            }
            out.push(' ');
        }
    }
    out
}

/// The question that finds the folded `word` in the table of pairs. Which
/// letters stand beside which is not kept there, so of a longer word it finds
/// a little too much.
pub(super) fn pairs_query(word: &str) -> String {
    let parts = parts(word);
    let mut pieces = String::new();
    let mut open = false;
    for (i, (run, part)) in parts.iter().enumerate() {
        let last = i + 1 == parts.len();
        let one = part.chars().nth(1).is_none();
        if *run {
            push_pairs(part, &mut pieces);
            if !last || one {
                pieces.extend(part.chars().last());
            }
        } else {
            pieces.push_str(part);
        }
        pieces.push(' ');
        open = !run || one;
    }
    let pieces: Vec<String> = pieces
        .split_whitespace()
        .map(|piece| format!("\"{piece}\""))
        .collect();
    format!("{}{}", pieces.join(" AND "), if open { "*" } else { "" })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folds_case_and_accents_as_the_index_does() {
        assert_eq!(fold("Crème BRÛLÉE Ðå"), "creme brulee ða");
        assert_eq!(fold("cafe\u{301} Ω ΣΑΣ"), "cafe ω σασ");
    }

    #[test]
    fn knows_where_each_letter_came_from() {
        let folded = Folded::of("🙂 Cafe\u{301} x");
        let at = folded.text.find("cafe").unwrap();
        assert_eq!((folded.unit(at), folded.unit(at + 4)), (3, 8));
        assert_eq!(folded.byte(at), 5);
    }

    #[test]
    fn cuts_runs_into_pairs_and_leaves_the_rest() {
        assert_eq!(pairs_of("plain words"), "");
        assert_eq!(pairs_of("Our 项目计划, ok"), "项目 目计 计划 划 ");
        assert_eq!(pairs_of("用KastenFlow写"), "用 kastenflow 写 ");
        assert_eq!(pairs_query("项目"), "\"项目\"");
        assert_eq!(pairs_query("项"), "\"项\"*");
        assert_eq!(pairs_query("使用flow"), "\"使用\" AND \"用\" AND \"flow\"*");
        assert_eq!(pairs_query("flow"), "\"flow\"*");
    }
}
