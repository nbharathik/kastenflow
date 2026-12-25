//! Merging one text file both computers changed, without touching anything
//! on disk: `history::merging` asks for each clashing path, and keeps both
//! versions when the answer is None.
//!
//! - A note's frontmatter merges key by key (`keys`, lists in `list`), its
//!   body line by line.
//! - A journal page also takes what both only added at the same place, and
//!   a day each computer made on its own is one day (`day`).
//! - Any other text merges line by line, and must still read as its kind.

mod day;
mod keys;
mod list;
pub(crate) mod marks;
#[cfg(test)]
mod tests;

use crate::frontmatter::{join, key_blocks, set_key, split, yaml_ok};
use crate::merge::merge3;
use crate::ops::eol_of;
use keys::{Stop, stamp};

/// The value of a note's `updated` key, if it has one.
pub(crate) fn updated(text: &str) -> Option<String> {
    key_blocks(split(text).prefix)
        .into_iter()
        .find(|(key, _)| key == "updated")
        .and_then(|(_, block)| stamp(&block))
}

/// `text` with its `updated` set to `when`.
pub(crate) fn with_updated(text: &str, when: &str) -> String {
    let parts = split(text);
    let eol = eol_of(text);
    join(
        &set_key(parts.prefix, "updated", Some(when), eol),
        parts.body,
        eol,
    )
}

/// Whether the later of two stamps is the first. Written in two places,
/// they are compared as moments.
fn first_is_later(a: &str, b: &str) -> bool {
    let moment = |stamp: &str| crate::days::moment(Some(stamp));
    (moment(a), a) >= (moment(b), b)
}

/// A note merged line by line, frontmatter and all, as one whose keys can't
/// be told apart safely is.
fn note_by_line(base: &str, ours: &str, theirs: &str) -> Option<String> {
    let merged = match (updated(ours), updated(theirs)) {
        // Every edit touches `updated`: the later time stands for both.
        (Some(a), Some(b)) if a != b => {
            let later = if first_is_later(&a, &b) { a } else { b };
            merge3(
                base,
                &with_updated(ours, &later),
                &with_updated(theirs, &later),
            )
        }
        _ => merge3(base, ours, theirs),
    }?;
    yaml_ok(split(&merged).prefix).then_some(merged)
}

/// A note by its keys and its body.
fn note(path: &str, base: &str, ours: &str, theirs: &str) -> Option<String> {
    let (b, o, t) = (split(base), split(ours), split(theirs));
    let prefix = match keys::merge(b.prefix, o.prefix, t.prefix) {
        Ok(prefix) => prefix,
        Err(Stop::Clash) => return None,
        Err(Stop::Unsafe) => return note_by_line(base, ours, theirs),
    };
    let body = if day::is_day(path) {
        day::bodies(b.body, o.body, t.body, eol_of(ours))?
    } else {
        merge3(b.body, o.body, t.body)?
    };
    Some(join(&prefix, &body, eol_of(ours)))
}

/// Whether a note's frontmatter does not read.
pub(crate) fn breaks(note: &[u8]) -> bool {
    std::str::from_utf8(note).is_ok_and(|text| !yaml_ok(split(text).prefix))
}

/// Whether a merged file still reads as its kind of file.
fn reads(path: &str, merged: &str) -> bool {
    if path.ends_with(".canvas") || path.ends_with(".deck") || path.ends_with(".json") {
        serde_json::from_str::<serde_json::Value>(merged).is_ok()
    } else if path.ends_with(".yaml") || path.ends_with(".yml") {
        serde_saphyr::from_str::<crate::loose::Loose>(merged).is_ok()
    } else if path.ends_with(crate::diagrams::EXT) {
        crate::diagrams::check_xml(merged).is_ok()
    } else if path.ends_with(crate::diagrams::SIDECAR_EXT) {
        crate::diagrams::check_svg(merged).is_ok()
    } else {
        true
    }
}

/// Merges a text file both sides changed, or None when both changed the
/// same thing or the result would not read as its kind of file.
pub(crate) fn merge_text(
    path: &str,
    base: Option<&[u8]>,
    ours: &[u8],
    theirs: &[u8],
) -> Option<Vec<u8>> {
    // Joined item by item, so neither computer loses sight of what is on the web.
    if path == crate::publish::RECORD_PATH {
        return crate::publish::record::merged(base.unwrap_or_default(), ours, theirs);
    }
    if path == crate::desk::DESK_PATH {
        return crate::desk::merged(base.unwrap_or_default(), ours, theirs);
    }
    let base = base.map(std::str::from_utf8).transpose().ok()?;
    let ours = std::str::from_utf8(ours).ok()?;
    let theirs = std::str::from_utf8(theirs).ok()?;
    if marks::is_marks(path)
        && let Some(joined) = marks::merged(path, base.unwrap_or_default(), ours, theirs)
    {
        return Some(joined.into_bytes());
    }
    let merged = match base {
        _ if !crate::note_name::is_note(path) => {
            merge3(base.unwrap_or_default(), ours, theirs).filter(|m| reads(path, m))
        }
        None if day::is_day(path) => day::made_twice(ours, theirs),
        None => note_by_line("", ours, theirs),
        Some(base) => note(path, base, ours, theirs),
    };
    merged.map(String::into_bytes)
}
