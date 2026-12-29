//! Journal days. Two computers write into the same day all the time: lines
//! are added at its end, and each makes the day when it is not there yet.
//! So a day keeps what both added, ours first, where another page clashes.

use super::keys;
use crate::frontmatter::{join, split};
use crate::journal_path::project_journal_of;
use crate::merge::{MAX_LINES, matches, merge3_with};
use crate::ops::eol_of;

/// Whether `path` is a page of the vault's journal or a project's.
pub(super) fn is_day(path: &str) -> bool {
    path.starts_with("journal/") || project_journal_of(path).is_some()
}

/// The text in the pieces that are compared: a line each, and a fenced block
/// of code whole, so that two of them are never woven into one.
fn pieces(text: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let (mut start, mut at) = (0, 0);
    let mut fence: Option<&str> = None;
    for line in text.split_inclusive('\n') {
        at += line.len();
        let bare = line.trim();
        match fence {
            Some(mark) => {
                if bare.starts_with(mark) && bare.chars().all(|c| mark.starts_with(c)) {
                    fence = None;
                }
            }
            None => fence = opening(bare),
        }
        if fence.is_none() {
            out.push(&text[start..at]);
            start = at;
        }
    }
    // A fence that is never closed is a line like any other.
    out.extend(text[start..].split_inclusive('\n'));
    out
}

/// The run of ``` or ~~~ a fenced block opens with.
fn opening(line: &str) -> Option<&str> {
    let mark = line.chars().next().filter(|c| matches!(c, '`' | '~'))?;
    let len = line.len() - line.trim_start_matches(mark).len();
    (len >= 3 && !line[len..].contains('`')).then(|| &line[..len])
}

/// Where a piece of `ours` stands in `theirs`. A line without a letter or a
/// digit says nothing about its place, but blank lines and the rule below a
/// table's head go with the line above them.
fn common(ours: &[&str], theirs: &[&str]) -> Vec<Option<usize>> {
    let telling = |all: &[&str]| -> Vec<usize> {
        let says = |i: &usize| all[*i].chars().any(char::is_alphanumeric);
        (0..all.len()).filter(says).collect()
    };
    let (a, b) = (telling(ours), telling(theirs));
    let mine: Vec<&str> = a.iter().map(|&i| ours[i].trim_end()).collect();
    let other: Vec<&str> = b.iter().map(|&i| theirs[i].trim_end()).collect();
    let mut out = vec![None; ours.len()];
    for (i, j) in matches(&mine, &other).iter().enumerate() {
        out[a[i]] = j.map(|j| b[j]);
    }
    let follows = |j: usize| {
        let line = theirs.get(j).map(|l| l.trim());
        line.filter(|l| l.is_empty() || (l.starts_with('|') && !l.contains(char::is_alphanumeric)))
    };
    for i in 0..ours.len() {
        let next = match i.checked_sub(1) {
            None => Some(0),
            Some(before) => out[before].map(|j| j + 1),
        };
        if let Some(j) = next
            && out[i].is_none()
            && follows(j) == Some(ours[i].trim())
        {
            out[i] = Some(j);
        }
    }
    out
}

/// Whether text ending in `above` and text starting with `below` would run
/// into one paragraph or table when put together.
fn runs_on(above: &str, below: &str, in_table: bool) -> bool {
    let item = |line: &str| {
        let line = line.trim_start();
        let rest = line.trim_start_matches(|c: char| c.is_ascii_digit());
        line.starts_with(['-', '*', '+']) && line[1..].starts_with(' ')
            || (rest.len() < line.len() && (rest.starts_with(". ") || rest.starts_with(") ")))
    };
    let listed = (item(above) || above.starts_with([' ', '\t'])) && item(below);
    let table = in_table && above.starts_with('|') && below.starts_with('|');
    !above.trim().is_empty() && !below.trim().is_empty() && !listed && !table
}

/// What two sides wrote at one place below `above`: lines both have stand
/// once, and what each has alone is kept, ours first.
fn both(above: &str, ours: &str, theirs: &str, eol: &str) -> Option<String> {
    let (o, t) = (pieces(ours), pieces(theirs));
    if o.len().max(t.len()) > MAX_LINES {
        return None;
    }
    let same = common(&o, &t);
    let last = |text: &str| text.lines().last().unwrap_or_default().to_owned();
    let (mut out, mut context) = (String::new(), last(above));
    let (mut i, mut j) = (0, 0);
    while i < o.len() || j < t.len() {
        let k = (i..o.len()).find(|&k| same[k].is_some()).unwrap_or(o.len());
        let their_end = same.get(k).copied().flatten().unwrap_or(t.len());
        let (mine, other) = (o[i..k].concat(), t[j..their_end].concat());
        out.push_str(&mine);
        let first = other.lines().next().unwrap_or_default();
        if !mine.is_empty() && runs_on(&last(&mine), first, context.starts_with('|')) {
            out.push_str(eol);
        }
        out.push_str(&other);
        if let Some(line) = o.get(k) {
            out.push_str(line);
            context = last(line);
        }
        (i, j) = (k + 1, their_end + 1);
    }
    Some(out)
}

/// `text` with a line end after its last line.
fn ended(text: &str, eol: &str) -> String {
    if text.is_empty() || text.ends_with('\n') {
        text.to_owned()
    } else {
        format!("{text}{eol}")
    }
}

/// The bodies of a day both sides changed.
pub(super) fn bodies(base: &str, ours: &str, theirs: &str, eol: &str) -> Option<String> {
    let merge = |b: &str, o: &str, t: &str| {
        merge3_with(b, o, t, |above, ours, theirs| {
            both(above, &ended(ours, eol), &ended(theirs, eol), eol)
        })
    };
    // Without a line end after it, the last line would look changed by
    // whoever wrote below it.
    merge(&ended(base, eol), &ended(ours, eol), &ended(theirs, eol)).map(|merged| {
        if ours.ends_with('\n') || theirs.ends_with('\n') {
            merged
        } else {
            merged.trim_end_matches(['\n', '\r']).to_owned()
        }
    })
}

/// `text` with the line ends `eol`.
fn with_eol(text: &str, eol: &str) -> String {
    let text = text.replace("\r\n", "\n");
    if eol == "\n" {
        text
    } else {
        text.replace('\n', eol)
    }
}

/// One day out of the two that two computers made before they met.
pub(super) fn made_twice(ours: &str, theirs: &str) -> Option<String> {
    let eol = eol_of(ours);
    let theirs = with_eol(theirs, eol);
    let (o, t) = (split(ours), split(&theirs));
    let bare = |prefix: &str| prefix.trim_start_matches('\u{feff}').is_empty();
    let prefix = if bare(t.prefix) {
        o.prefix.to_owned()
    } else if bare(o.prefix) {
        t.prefix.to_owned()
    } else {
        keys::of_day(o.prefix, t.prefix).ok()?
    };
    let body = both("", &ended(o.body, eol), &ended(t.body, eol), eol)?;
    Some(join(&prefix, &body, eol))
}
