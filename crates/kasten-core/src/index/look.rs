//! Where the words of a search stand in a text: which places count,
//! where all words are closest together, and what to light.

use super::fold::{Folded, fold, in_word, runs_on, words};
use crate::search::Span;

/// Places of one word that are looked at in one text.
const MOST_SPOTS: usize = 400;

/// A word, or a "quoted phrase", that is searched for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Word {
    /// As it was typed, or put right.
    pub text: String,
    /// Its parts as they are compared: one, or more for `photo-organiser`.
    pub parts: Vec<String>,
    /// It is meant as written: never inside a word, never put right.
    pub quoted: bool,
}

impl Word {
    /// None when nothing in `text` can be searched for.
    pub fn of(text: &str, quoted: bool) -> Option<Word> {
        let folded = fold(text);
        let parts: Vec<String> = words(&folded).map(str::to_owned).collect();
        (!parts.is_empty()).then(|| Word {
            text: text.to_owned(),
            parts,
            quoted,
        })
    }

    /// It is of a script whose words stand inside runs.
    pub fn runs_on(&self) -> bool {
        self.parts.iter().any(|part| part.contains(runs_on))
    }

    /// It may be found inside a word: one or two letters are inside too many.
    pub fn goes_inside(&self) -> bool {
        !self.quoted && self.parts.iter().all(|part| part.chars().nth(2).is_some())
    }
}

/// One place a word stands at, in a folded text.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Spot {
    pub at: usize,
    pub end: usize,
    /// Which of the words.
    pub word: usize,
    /// It begins where a word of the text begins, and ends where one ends.
    pub begins: bool,
    pub ends: bool,
}

/// The places `word` stands at in the folded `text`, in order.
fn spots_of(text: &str, word: &Word, number: usize, inside: bool, out: &mut Vec<Spot>) {
    let Some((first, more)) = word.parts.split_first() else {
        return;
    };
    let mut free = 0;
    let mut found = 0;
    for (at, _) in text.match_indices(first.as_str()) {
        if at < free {
            continue;
        }
        let before = text[..at].chars().next_back();
        let begins = first.starts_with(runs_on) || before.is_none_or(|c| !in_word(c) || runs_on(c));
        if !begins && !inside {
            continue;
        }
        let mut end = at + first.len();
        // The parts of a phrase follow each other with only marks between.
        let whole = more.iter().all(|part| {
            let rest = &text[end..];
            let next = rest.trim_start_matches(|c| !in_word(c));
            let follows = next.len() < rest.len() && next.starts_with(part.as_str());
            end = text.len() - next.len() + part.len();
            follows
        });
        if !whole {
            continue;
        }
        let after = text[end..].chars().next();
        out.push(Spot {
            at,
            end,
            word: number,
            begins,
            ends: after.is_none_or(|c| !in_word(c) || runs_on(c)),
        });
        free = end;
        found += 1;
        if found == MOST_SPOTS {
            break;
        }
    }
}

/// The places of all `words` in a folded text, in order. `inside` says for
/// each word whether it counts inside other words.
pub(super) fn spots(text: &str, words: &[Word], inside: &[bool]) -> Vec<Spot> {
    let mut out = Vec::new();
    for (number, word) in words.iter().enumerate() {
        spots_of(text, word, number, inside[number], &mut out);
    }
    out.sort_by_key(|spot| (spot.at, spot.end));
    out
}

/// How many different words stand at `spots`.
pub(super) fn held(spots: &[Spot], words: usize) -> usize {
    (0..words)
        .filter(|w| spots.iter().any(|spot| spot.word == *w))
        .count()
}

/// The shortest run of `spots` that holds every word any of them holds.
/// Of one word: its first whole one, else its first that begins a word.
pub(super) fn closest(spots: &[Spot], words: usize) -> Option<&[Spot]> {
    let wanted = held(spots, words);
    if wanted <= 1 {
        let best = |at: &Spot| (!(at.begins && at.ends), !at.begins, at.at);
        let i = (0..spots.len()).min_by_key(|i| best(&spots[*i]))?;
        return Some(&spots[i..=i]);
    }
    let mut counts = vec![0; words];
    let mut have = 0;
    let mut from = 0;
    let mut best: Option<(usize, usize, usize)> = None;
    for (to, spot) in spots.iter().enumerate() {
        counts[spot.word] += 1;
        have += usize::from(counts[spot.word] == 1);
        while have == wanted {
            let span = spot.end.saturating_sub(spots[from].at);
            if best.is_none_or(|(least, ..)| span < least) {
                best = Some((span, from, to));
            }
            counts[spots[from].word] -= 1;
            have -= usize::from(counts[spots[from].word] == 0);
            from += 1;
        }
    }
    best.map(|(_, from, to)| &spots[from..=to])
}

/// The parts of `text` to light, without overlaps, as the window counts them.
pub(super) fn marks(text: &str, words: &[Word], inside: &[bool]) -> Vec<Span> {
    let folded = Folded::of(text);
    let mut out: Vec<Span> = Vec::new();
    for spot in spots(&folded.text, words, inside) {
        let (from, to) = (folded.unit(spot.at), folded.unit(spot.end));
        match out.last_mut() {
            Some(last) if from < last[1] => last[1] = last[1].max(to),
            _ => out.push([from, to]),
        }
    }
    out
}

/// Which words count inside others in this note: those that begin no word in
/// it. `folded` is all of its text.
pub(super) fn inside_of(folded: &[&str], words: &[Word]) -> Vec<bool> {
    words
        .iter()
        .map(|word| {
            word.goes_inside()
                && !folded.iter().any(|text| {
                    let mut found = Vec::new();
                    spots_of(text, word, 0, false, &mut found);
                    !found.is_empty()
                })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asked(query: &str) -> Vec<Word> {
        query
            .split(' ')
            .filter_map(|word| Word::of(word, false))
            .collect()
    }

    fn lit(text: &str, query: &str, inside: bool) -> Vec<String> {
        let words = asked(query);
        let units: Vec<u16> = text.encode_utf16().collect();
        marks(text, &words, &vec![inside; words.len()])
            .iter()
            .map(|[from, to]| String::from_utf16(&units[*from as usize..*to as usize]).unwrap())
            .collect()
    }

    #[test]
    fn lights_words_past_emoji_and_accents() {
        assert_eq!(
            lit("🙂🙂 Café crème", "creme cafe", false),
            ["Café", "crème"]
        );
        assert_eq!(lit("cafe\u{301}s", "café", false), ["cafe\u{301}"]);
        assert_eq!(lit("start the art", "art", false), ["art"]);
        assert_eq!(lit("KastenFlow", "flow", true), ["Flow"]);
        assert_eq!(lit("我们的项目计划", "项目", false), ["项目"]);
        assert_eq!(lit("用KastenFlow写", "kasten", false), ["Kasten"]);
        assert_eq!(lit("abcabcd", "abc bcab", true), ["abcabc"]);
    }

    #[test]
    fn follows_the_parts_of_a_phrase() {
        let phrase = [Word::of("old notes", true).unwrap()];
        assert_eq!(
            marks("gold notes, old  notes", &phrase, &[false]),
            [[12, 22]]
        );
    }
}
