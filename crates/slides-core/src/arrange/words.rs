//! What some words are, as far as their arrangement goes: a list of short entries, dates in order, a
//! figure and what it counts, a quotation. Nothing here asks what they mean.

use crate::model::{Paragraph, Run};
use crate::parts::PartItem;

/// The longest words that still work as the name of an entry.
const NAME: usize = 48;

/// Whether the words can be moved into another text box as plain words and lose nothing: no link,
/// no formula, no field.
fn is_plain(run: &Run) -> bool {
    run.link.is_none()
        && !run.math
        && run.field.is_none()
        && run.script.is_none()
        && run.extra.is_empty()
}

/// All the words of a paragraph.
pub fn said(paragraph: &Paragraph) -> String {
    let words: String = paragraph.runs.iter().map(|r| r.t.as_str()).collect();
    words.trim().to_owned()
}

/// The name and the rest of an entry written as `Name: what is said about it`.
fn parted(words: &str) -> Option<(&str, &str)> {
    [": ", " \u{2013} ", " \u{2014} ", " - "]
        .iter()
        .filter_map(|mark| words.split_once(mark))
        .map(|(name, rest)| (name.trim(), rest.trim()))
        .filter(|(name, rest)| !name.is_empty() && !rest.is_empty())
        .find(|(name, _)| name.chars().count() <= NAME)
}

/// A list as entries: each point is one, with the points under it as what is said about it. None when
/// it is no list, or holds something a plain entry would lose.
pub fn entries(paragraphs: &[Paragraph]) -> Option<Vec<PartItem>> {
    let mut items: Vec<PartItem> = Vec::new();
    for p in paragraphs {
        let words = said(p);
        if words.is_empty() {
            continue;
        }
        if p.list.is_none() || !p.runs.iter().all(is_plain) {
            return None;
        }
        if p.level.unwrap_or(0) > 0 {
            let under = items.last_mut()?;
            under.text = Some(match under.text.take() {
                Some(text) => format!("{text}\n{words}"),
                None => words,
            });
            continue;
        }
        items.push(match parted(&words) {
            Some((name, rest)) => PartItem::new(name, Some(rest)),
            None => PartItem::new(&words, None),
        });
    }
    (!items.is_empty()).then_some(items)
}

/// Whether every entry is short enough to stand in a column of its own.
pub fn are_short(items: &[PartItem]) -> bool {
    items.iter().all(|i| {
        i.title.chars().count() <= NAME
            && i.text.as_deref().is_none_or(|t| t.chars().count() <= 130)
    })
}

/// Whether every entry says something about its name.
pub fn are_explained(items: &[PartItem]) -> bool {
    items.iter().all(|i| i.text.is_some())
}

const MONTHS: [&str; 12] = [
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
];

/// Whether the words are a date: a year, a decade or a month, with little else.
fn is_date(words: &str) -> bool {
    let few = words.split_whitespace().count() <= 4;
    few && words
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .any(|w| {
            let digits = w.trim_end_matches('s');
            let year = digits.len() == 4
                && digits
                    .parse::<u32>()
                    .is_ok_and(|n| (1000..2200).contains(&n));
            let lower = w.to_lowercase();
            year || MONTHS
                .iter()
                .any(|m| lower.starts_with(m) && (lower.len() == 3 || is_month(&lower)))
        })
}

fn is_month(word: &str) -> bool {
    matches!(
        word,
        "january"
            | "february"
            | "march"
            | "april"
            | "june"
            | "july"
            | "august"
            | "september"
            | "october"
            | "november"
            | "december"
    )
}

/// Whether the entries are dates, each with what happened.
pub fn are_dates(items: &[PartItem]) -> bool {
    items.iter().all(|i| i.text.is_some() && is_date(&i.title))
}

/// Whether a word is a figure worth showing large: digits, with a sign, a currency or a unit. A year
/// is a date.
pub fn is_figure(word: &str) -> bool {
    let word = word.trim();
    let digits = word.chars().filter(char::is_ascii_digit).count();
    let start = word.trim_start_matches(['$', '€', '£', '¥', '+', '-', '\u{2212}', '~', '<', '>']);
    digits > 0
        && word.chars().count() <= 9
        && start.starts_with(|c: char| c.is_ascii_digit())
        && !word.contains(char::is_whitespace)
        && !word.ends_with([':', ')'])
        && !(word.chars().count() == 4 && is_date(word))
}

/// A figure and what it counts, from a sentence that begins with it: `73% of riders wear a helmet`.
pub fn figure(words: &str) -> Option<(String, String)> {
    let (first, rest) = words.trim().split_once(char::is_whitespace)?;
    let rest = rest.trim();
    (is_figure(first) && !rest.is_empty() && rest.chars().count() <= 140)
        .then(|| (first.to_owned(), rest.to_owned()))
}

/// The same for a title that is alone on its slide. A small whole number counts what follows in the talk (`5 reasons
/// to ride`) and is no figure to show.
pub fn figure_title(title: &str) -> Option<(String, String)> {
    figure(title).filter(|(n, _)| n.len() > 2 || !n.chars().all(|c| c.is_ascii_digit()))
}

/// A quotation and who said it, when the words are one: in quotation marks, or set as a quotation.
pub fn quotation(paragraphs: &[Paragraph]) -> Option<PartItem> {
    let lines: Vec<&Paragraph> = paragraphs.iter().filter(|p| !said(p).is_empty()).collect();
    let (first, rest) = lines.split_first()?;
    if rest.len() > 1 || !lines.iter().all(|p| p.runs.iter().all(is_plain)) {
        return None;
    }
    let words = said(first);
    let marked = words.starts_with(['"', '\u{201c}', '\u{2018}', '\u{ab}', '\u{201e}']);
    if !(marked || first.style.as_deref() == Some("quote")) || words.chars().count() > 260 {
        return None;
    }
    let dash = [" \u{2014} ", " \u{2013} ", " -- ", "\n"];
    let (words, by) = match rest.first() {
        Some(source) => (words, Some(said(source))),
        None => dash
            .iter()
            .find_map(|mark| words.rsplit_once(mark))
            .map(|(w, by)| (w.trim().to_owned(), Some(by.trim().to_owned())))
            .unwrap_or((words, None)),
    };
    let by = by.map(|b| {
        b.trim_start_matches(['\u{2014}', '\u{2013}', '-', ' '])
            .to_owned()
    });
    Some(PartItem::new(&words, by.as_deref()))
}

/// Whether some words only say the title again.
pub fn repeats(title: &str, paragraphs: &[Paragraph]) -> bool {
    let plain = |s: &str| -> String {
        s.chars()
            .filter(|c| c.is_alphanumeric())
            .flat_map(char::to_lowercase)
            .collect()
    };
    let lines: Vec<String> = paragraphs
        .iter()
        .map(said)
        .filter(|s| !s.is_empty())
        .collect();
    let title = plain(title);
    !title.is_empty() && matches!(lines.as_slice(), [one] if plain(one) == title)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::markdown::parse;

    #[test]
    fn a_list_is_entries_with_names_and_what_is_said_about_them() {
        let items = entries(&parse(
            "- Rover: the chain\n- Dunlop\n  - the tyre\n  - the race",
        ))
        .expect("a list");
        assert_eq!(
            items,
            [
                PartItem::new("Rover", Some("the chain")),
                PartItem::new("Dunlop", Some("the tyre\nthe race")),
            ]
        );
        assert_eq!(entries(&parse("Just a sentence.")), None);
        assert_eq!(entries(&parse("- a [link](https://example.org)")), None);
    }

    #[test]
    fn dates_figures_and_quotations_are_told_apart() {
        let dates = entries(&parse("- 1817: Drais rides\n- 1870s: a high wheel")).expect("a list");
        assert!(are_dates(&dates));
        let named = entries(&parse("- Mayor: speaks\n- 1870s: a high wheel")).expect("a list");
        assert!(!are_dates(&named));
        assert_eq!(
            figure("73% of riders wear a helmet"),
            Some(("73%".to_owned(), "of riders wear a helmet".to_owned()))
        );
        assert_eq!(figure("1817 was the year"), None);
        assert_eq!(figure("Riders: 73%"), None);
        let quote = quotation(&parse("\u{201c}Less is more\u{201d} \u{2013} Mies")).expect("one");
        assert_eq!(quote.text.as_deref(), Some("Mies"));
        assert_eq!(quotation(&parse("Less is more")), None);
    }

    #[test]
    fn a_sentence_that_repeats_the_title_is_known() {
        assert!(repeats("The wheel", &parse("The wheel.")));
        assert!(!repeats("The wheel", &parse("The wheel turns")));
    }
}
