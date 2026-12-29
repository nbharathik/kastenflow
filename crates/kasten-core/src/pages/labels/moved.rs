//! What becomes of footnotes and link definitions when text goes to another
//! page: names that would meet are kept apart, and a definition goes along with
//! the marks that need it.

use std::collections::{BTreeSet, HashMap, HashSet};
use std::ops::Range;

use super::{Definition, Label, Labels, Sort, Spot, label, labels_of};
use crate::pages::lines::is_blank;

/// A label like `words` that `taken` does not have: the next number for a number, else the words and a number.
fn free_label(sort: Sort, words: &str, taken: &HashSet<Label>) -> String {
    if words.parse::<u32>().is_ok() {
        let highest = taken
            .iter()
            .filter(|(s, _)| *s == sort)
            .filter_map(|(_, w)| w.parse::<u32>().ok())
            .filter(|n| *n < 1_000_000)
            .max()
            .unwrap_or(0);
        return (highest + 1).to_string();
    }
    (2..)
        .map(|n| format!("{words}-{n}"))
        .find(|name| !taken.contains(&label(sort, name)))
        .unwrap_or_default()
}

/// `text` as it can stand under `above` on one page: a footnote or a link
/// definition whose name `above` uses for another gets a name that is free.
/// Also the footnotes that have a new name, as (old, new).
pub(crate) fn kept_apart(text: &str, above: &str) -> (String, Vec<(String, String)>) {
    let (ours, theirs) = (labels_of(text), labels_of(above));
    let named = |labels: &Labels| -> HashSet<Label> {
        let marks = labels.marks.iter().map(|m| m.label.clone());
        marks
            .chain(labels.definitions.iter().map(|d| d.label.clone()))
            .collect()
    };
    let there = named(&theirs);
    let mut taken = named(&ours);
    taken.extend(there.iter().cloned());
    let mut means: HashMap<&Label, String> = HashMap::new();
    for definition in &theirs.definitions {
        means
            .entry(&definition.label)
            .or_insert_with(|| definition.says(above));
    }

    let mut names: HashMap<Label, String> = HashMap::new();
    let mut told = Vec::new();
    let feet = ours
        .marks
        .iter()
        .filter(|m| m.label.0 == Sort::Foot)
        .map(|m| (&m.label, m.at));
    let defined = ours.definitions.iter().map(|d| (&d.label, d.whole.start));
    // In the order of the text, so that footnotes are counted on as they are read.
    let mut meeting: Vec<(&Label, usize)> = feet.chain(defined).collect();
    meeting.sort_by_key(|(_, at)| *at);
    for (label_of, _) in meeting {
        if names.contains_key(label_of) || !there.contains(label_of) {
            continue;
        }
        let (sort, words) = label_of;
        if *sort == Sort::Link {
            // Only two addresses of one name are in each other's way.
            let mine = ours.definitions.iter().find(|d| d.label == *label_of);
            let same = mine.map(|d| d.says(text));
            if means
                .get(label_of)
                .is_none_or(|says| Some(says) == same.as_ref())
            {
                continue;
            }
        }
        let name = free_label(*sort, words, &taken);
        taken.insert(label(*sort, &name));
        if *sort == Sort::Foot {
            told.push((words.clone(), name.clone()));
        }
        names.insert(label_of.clone(), name);
    }
    if names.is_empty() {
        return (text.to_owned(), told);
    }

    let mut edits: Vec<(Range<usize>, String)> = Vec::new();
    for definition in &ours.definitions {
        if let Some(name) = names.get(&definition.label) {
            edits.push((definition.words.clone(), name.clone()));
        }
    }
    for mark in &ours.marks {
        if let Some(name) = names.get(&mark.label) {
            edits.push(match &mark.spot {
                Spot::Here(at) => (at.clone(), name.clone()),
                Spot::After(at) => (at.clone(), format!("[{name}]")),
            });
        }
    }
    edits.sort_by_key(|(at, _)| at.start);
    let mut out = String::with_capacity(text.len() + 16);
    let mut last = 0;
    for (at, name) in edits {
        out.push_str(&text[last..at.start]);
        out.push_str(&name);
        last = at.end;
    }
    out.push_str(&text[last..]);
    (out, told)
}

/// What goes along when a page is cut into pieces.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Along {
    /// The definitions that leave the piece they stand in, which has no mark of theirs.
    pub gone: Vec<Range<usize>>,
    /// For each piece, the definitions to put at its end, as they are written.
    pub come: Vec<String>,
}

/// Which definitions go along with the marks when `body` is cut into
/// `pieces`. One that no mark names stays where it is.
pub(crate) fn along(body: &str, pieces: &[Vec<Range<usize>>]) -> Along {
    let mut out = Along {
        gone: Vec::new(),
        come: vec![String::new(); pieces.len()],
    };
    let labels = labels_of(body);
    // A page's first definition of a name is the one that counts.
    let mut first: HashMap<&Label, &Definition> = HashMap::new();
    for definition in &labels.definitions {
        first.entry(&definition.label).or_insert(definition);
    }
    if first.is_empty() {
        return out;
    }
    let piece_of = |at: usize| {
        pieces
            .iter()
            .position(|ranges| ranges.iter().any(|r| r.contains(&at)))
    };
    let inside = |at: usize| labels.definitions.iter().find(|d| d.whole.contains(&at));
    let mut wanted: Vec<BTreeSet<&Label>> = vec![BTreeSet::new(); pieces.len()];
    for mark in labels.marks.iter().filter(|m| inside(m.at).is_none()) {
        if let Some(piece) = piece_of(mark.at) {
            wanted[piece].insert(&mark.label);
        }
    }
    // A footnote may name another one, which goes along with it.
    for labels_here in &mut wanted {
        let mut open: Vec<&Label> = labels_here.iter().copied().collect();
        while let Some(next) = open.pop() {
            let Some(definition) = first.get(next) else {
                continue;
            };
            for mark in labels
                .marks
                .iter()
                .filter(|m| definition.whole.contains(&m.at))
            {
                if labels_here.insert(&mark.label) {
                    open.push(&mark.label);
                }
            }
        }
    }
    let mut last_sort = vec![None; pieces.len()];
    let mut in_order: Vec<&&Definition> = first.values().collect();
    in_order.sort_by_key(|d| d.whole.start);
    for definition in in_order {
        let Some(home) = piece_of(definition.whole.start) else {
            continue;
        };
        let users: Vec<usize> = (0..pieces.len())
            .filter(|n| wanted[*n].contains(&definition.label))
            .collect();
        if users.is_empty() {
            continue;
        }
        if !users.contains(&home) {
            out.gone.push(with_blank_after(body, &definition.whole));
        }
        for user in users.into_iter().filter(|n| *n != home) {
            let to = &mut out.come[user];
            let sort = definition.label.0;
            // A line under a footnote belongs to it: only footnotes follow each other without a blank line.
            if last_sort[user].is_some_and(|last| last != sort) {
                to.push('\n');
            }
            to.push_str(&body[definition.whole.clone()]);
            if !to.ends_with('\n') {
                to.push('\n');
            }
            last_sort[user] = Some(sort);
        }
    }
    out
}

/// `whole` and one blank line after it, when there is one before it as well: one of the two is enough.
fn with_blank_after(body: &str, whole: &Range<usize>) -> Range<usize> {
    let before = body[..whole.start].trim_end_matches(['\n', '\r']).len();
    let blank_before = whole.start == 0 || body[before..whole.start].matches('\n').count() > 1;
    let next = body[whole.end..].split_inclusive('\n').next();
    match next.filter(|line| blank_before && line.ends_with('\n')) {
        Some(line) if is_blank(line.trim_end_matches(['\n', '\r'])) => {
            whole.start..whole.end + line.len()
        }
        _ => whole.clone(),
    }
}
