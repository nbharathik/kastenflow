//! Notes that say the same thing twice: the same words, nearly the same words,
//! or the same title. Only looking: what to do with a pair (merge it, trash
//! one, leave it) is for a person or an agent to say.
//!
//! Nearly the same is measured in runs of three words: the share of the runs
//! two texts have in common. A vault has too many pairs to compare them all, so
//! each text is first given a short signature, and only texts that share a
//! piece of it are compared.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::Serialize;

/// A text with fewer words says too little for its likeness to mean anything.
const FEWEST_WORDS: usize = 8;
/// The words of a run.
const RUN: usize = 3;
/// How much two texts must share to be named.
const LIKE: f64 = 0.6;
/// The same, when one note is asked about: its nearest are wanted.
const LIKE_ONE: f64 = 0.25;
/// The signature: so many pieces of so many numbers each.
const PIECES: usize = 16;
const EACH: usize = 4;
/// A piece shared by more notes than this is boilerplate (an empty template),
/// not a likeness: only so many of them are compared.
const MOST_SHARING: usize = 40;

/// A note to compare.
pub struct Text<'a> {
    pub path: &'a str,
    pub title: &'a str,
    pub body: &'a str,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Why {
    SameText,
    SimilarText,
    SameTitle,
}

/// Two notes that are alike.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Alike {
    pub a: String,
    pub b: String,
    pub why: Why,
    /// How much of their words they share, in hundredths.
    pub shared: u8,
}

struct Ready<'a> {
    text: &'a Text<'a>,
    /// The words as one number, for telling equal texts at once.
    whole: u64,
    words: usize,
    /// The runs of the text, each once, in order.
    runs: Vec<u64>,
}

fn mixed(mut n: u64) -> u64 {
    n = (n ^ (n >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    n = (n ^ (n >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    n ^ (n >> 31)
}

fn word_hash(word: &str) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for c in word.chars().flat_map(char::to_lowercase) {
        hash = (hash ^ u64::from(u32::from(c))).wrapping_mul(0x0100_0000_01b3);
    }
    mixed(hash)
}

/// Hashes in order, as one number.
fn joined(words: &[u64]) -> u64 {
    words
        .iter()
        .fold(7, |all, word| mixed(all.rotate_left(5) ^ word))
}

fn ready<'a>(text: &'a Text<'a>) -> Ready<'a> {
    let words: Vec<u64> = text
        .body
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(word_hash)
        .collect();
    let mut runs: Vec<u64> = if words.len() < FEWEST_WORDS {
        Vec::new()
    } else {
        words.windows(RUN).map(joined).collect()
    };
    runs.sort_unstable();
    runs.dedup();
    Ready {
        text,
        whole: joined(&words),
        words: words.len(),
        runs,
    }
}

/// The share of all their runs that two texts have in common.
fn share(a: &[u64], b: &[u64]) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let (mut i, mut j, mut both) = (0, 0, 0usize);
    while i < a.len() && j < b.len() {
        match a[i].cmp(&b[j]) {
            std::cmp::Ordering::Less => i += 1,
            std::cmp::Ordering::Greater => j += 1,
            std::cmp::Ordering::Equal => {
                both += 1;
                i += 1;
                j += 1;
            }
        }
    }
    both as f64 / (a.len() + b.len() - both) as f64
}

/// The pieces of a text's signature: texts alike enough share one of them.
fn signature(runs: &[u64]) -> Vec<(usize, u64)> {
    let mut least = [u64::MAX; PIECES * EACH];
    for run in runs {
        for (n, low) in least.iter_mut().enumerate() {
            *low = (*low).min(mixed(
                run ^ (n as u64 + 1).wrapping_mul(0x9e37_79b9_7f4a_7c15),
            ));
        }
    }
    least.chunks(EACH).map(joined).enumerate().collect()
}

/// A title for telling two apart: its letters and digits.
fn title_key(title: &str) -> String {
    title
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// How two notes are alike, if they are by at least `least`.
fn compared(a: &Ready, b: &Ready, least: f64) -> Option<Alike> {
    let same = a.words >= RUN && a.words == b.words && a.whole == b.whole;
    let shared = if same { 1.0 } else { share(&a.runs, &b.runs) };
    let title = title_key(a.text.title);
    let why = if same {
        Why::SameText
    } else if shared >= least {
        Why::SimilarText
    } else if !title.is_empty() && title == title_key(b.text.title) {
        Why::SameTitle
    } else {
        return None;
    };
    // Rounded down, so only the same text is 100.
    let hundredths = (shared * 100.0) as u8;
    Some(Alike {
        a: a.text.path.to_owned(),
        b: b.text.path.to_owned(),
        why,
        shared: if same { 100 } else { hundredths.min(99) },
    })
}

fn by_strength(found: &mut [Alike]) {
    found.sort_by(|x, y| {
        x.why
            .cmp(&y.why)
            .then_with(|| y.shared.cmp(&x.shared))
            .then_with(|| (&x.a, &x.b).cmp(&(&y.a, &y.b)))
    });
}

/// The pairs of notes that are alike, the most alike first.
pub fn pairs(texts: &[Text]) -> Vec<Alike> {
    let all: Vec<Ready> = texts.iter().map(ready).collect();
    let mut shelves: HashMap<(usize, u64), Vec<usize>> = HashMap::new();
    let mut titles: BTreeMap<String, Vec<usize>> = BTreeMap::new();
    for (n, one) in all.iter().enumerate() {
        let title = title_key(one.text.title);
        if !title.is_empty() {
            titles.entry(title).or_default().push(n);
        }
        if one.runs.is_empty() {
            if one.words >= RUN {
                shelves.entry((PIECES, one.whole)).or_default().push(n);
            }
            continue;
        }
        for piece in signature(&one.runs) {
            shelves.entry(piece).or_default().push(n);
        }
    }
    let mut seen: HashSet<(usize, usize)> = HashSet::new();
    let mut found = Vec::new();
    for together in shelves.values().chain(titles.values()) {
        let few = &together[..together.len().min(MOST_SHARING)];
        for (at, a) in few.iter().enumerate() {
            for b in &few[at + 1..] {
                let pair = (*a.min(b), *a.max(b));
                if seen.insert(pair) {
                    found.extend(compared(&all[pair.0], &all[pair.1], LIKE));
                }
            }
        }
    }
    by_strength(&mut found);
    found
}

/// The notes like `one`, the most alike first; `one` is always `a`.
pub fn like(one: &Text, others: &[Text]) -> Vec<Alike> {
    let one = ready(one);
    let mut found: Vec<Alike> = others
        .iter()
        .filter(|other| other.path != one.text.path)
        .filter_map(|other| compared(&one, &ready(other), LIKE_ONE))
        .collect();
    by_strength(&mut found);
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    const LONG: &str = "Vector clocks order events in a distributed system without one shared clock. Each node counts its own events and sends the counts along with every message it writes to another node.";

    fn text<'a>(path: &'a str, title: &'a str, body: &'a str) -> Text<'a> {
        Text { path, title, body }
    }

    #[test]
    fn the_same_text_nearly_the_same_and_the_same_title_are_told_apart() {
        let shorter = LONG.replace("to another node", "");
        let again = LONG.to_uppercase();
        let texts = [
            text("a.md", "Clocks", LONG),
            text("b.md", "Something else", &again),
            text("c.md", "Notes", &shorter),
            text("d.md", "clocks!", "Buy a new one for the kitchen."),
            text(
                "e.md",
                "Alone",
                "Nothing in this note is anywhere else in the whole of the vault.",
            ),
        ];
        let found = pairs(&texts);
        let told: Vec<(&str, &str, Why)> = found
            .iter()
            .map(|f| (f.a.as_str(), f.b.as_str(), f.why))
            .collect();
        assert_eq!(told[0], ("a.md", "b.md", Why::SameText));
        assert_eq!(found[0].shared, 100);
        assert!(told.contains(&("a.md", "c.md", Why::SimilarText)));
        assert!(told.contains(&("a.md", "d.md", Why::SameTitle)));
        assert!(!told.iter().any(|(a, b, _)| *a == "e.md" || *b == "e.md"));
        let near = like(&texts[2], &texts);
        assert_eq!(near.len(), 2, "{near:?}");
        assert!(near.iter().all(|f| f.a == "c.md"));
    }

    #[test]
    fn empty_and_tiny_notes_are_not_each_others_doubles() {
        let texts = [
            text("a.md", "One", ""),
            text("b.md", "Two", ""),
            text("c.md", "Three", "- [ ]"),
            text("d.md", "Four", "call mum"),
            text("e.md", "Five", "call mum"),
            text("f.md", "Six", "Call the bank."),
            text("g.md", "Seven", "call the bank"),
        ];
        let found = pairs(&texts);
        assert_eq!(found.len(), 1, "{found:?}");
        assert_eq!((found[0].a.as_str(), found[0].b.as_str()), ("f.md", "g.md"));
    }
}
