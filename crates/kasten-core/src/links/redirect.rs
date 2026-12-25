//! Moving links along when a page's text moves to another page (two pages
//! made one, a page split at its headings): a link to what moved goes to
//! where it is now, and every other link keeps going where it went.

use super::keep::split_rest;
use super::{Directory, Place, Resolution, scan};
use crate::note::NoteMeta;

/// Where a link to a note goes now: the note's path, and the heading in it.
pub(crate) type Goes = (String, Option<String>);

/// Every note before the op and after it, for `redirect`.
pub(crate) struct Sides<'a> {
    pub before: &'a Directory<'a>,
    pub after: &'a Directory<'a>,
}

/// `body` with its links following what moved. `route` is asked for each
/// link that found a note: the note and the heading it named; its answer is
/// where that text is now, or None when it is where it was. `was` and `now`
/// are where the text itself stood and stands. None when nothing changed.
pub(crate) fn redirect(
    body: &str,
    sides: &Sides,
    was: Place,
    now: Place,
    route: &dyn Fn(&NoteMeta, Option<&str>) -> Option<Goes>,
) -> Option<String> {
    let mut out = String::with_capacity(body.len() + 32);
    let mut last = 0;
    for span in scan::link_spans(body) {
        // An alias needs a `|`, which would end a table's cell.
        let line = body[..span.start].rfind('\n').map_or(0, |at| at + 1);
        let in_table = body[line..].trim_start().starts_with('|');
        let embed = body[..span.start].ends_with("![[");
        let Some(text) = follow(
            &body[span.clone()],
            sides,
            was,
            now,
            route,
            embed || in_table,
        ) else {
            continue;
        };
        out.push_str(&body[last..span.start]);
        out.push_str(&text);
        last = span.end;
    }
    if last == 0 {
        return None;
    }
    out.push_str(&body[last..]);
    Some(out)
}

/// The link's new inner text, when it has to change. `bare` leaves out a
/// name to show that the link did not have.
fn follow(
    inner: &str,
    sides: &Sides,
    was: Place,
    now: Place,
    route: &dyn Fn(&NoteMeta, Option<&str>) -> Option<Goes>,
    bare: bool,
) -> Option<String> {
    let cut = inner.find(['|', '#']).unwrap_or(inner.len());
    let target = inner[..cut].trim();
    let (heading, alias) = split_rest(&inner[cut..]);
    // `[[#Heading]]` is a place on the page the link stands on.
    let own = target.is_empty();
    let note = if own {
        heading?;
        sides.before.note(was.path)?
    } else {
        match sides.before.resolve(target, was) {
            Resolution::Note(note) => note,
            _ => return None,
        }
    };
    let routed = route(note, heading.map(str::trim));
    let moved = routed.is_some();
    let (path, to_heading) =
        routed.unwrap_or_else(|| (note.path.clone(), heading.map(str::to_owned)));
    let same_heading = to_heading.as_deref() == heading.map(|h| if moved { h.trim() } else { h });
    let still = if own {
        now.path == path
    } else {
        matches!(sides.after.resolve(target, now), Resolution::Note(n) if n.path == path)
    };
    if still && same_heading {
        return None;
    }
    let (mut text, title) = sides.after.target_for(sides.after.note(&path)?, now);
    // What the link showed before stays what it shows.
    let shown = match (alias, moved && heading.is_none()) {
        (Some(alias), _) => Some(alias.to_owned()),
        (None, true) => Some(target_words(&note.title)),
        (None, false) => title,
    };
    if let Some(heading) = to_heading {
        text.push('#');
        text.push_str(&heading);
    }
    if let Some(shown) = shown.filter(|s| !s.is_empty() && (alias.is_some() || !bare)) {
        text.push('|');
        text.push_str(&shown);
    }
    (text != inner).then_some(text)
}

/// A title as a link can show it.
fn target_words(title: &str) -> String {
    title
        .chars()
        .filter(|c| !matches!(c, '[' | ']' | '|'))
        .collect::<String>()
        .trim()
        .to_owned()
}
