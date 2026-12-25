//! A note's frontmatter, merged key by key. Each key is a block of whole
//! lines, so one that nobody changed stays byte for byte, as do comments,
//! the order and unknown keys.

use std::collections::BTreeSet;

use super::{first_is_later, list};
use crate::frontmatter::{key_blocks, yaml_ok};
use crate::loose::Loose;
use crate::merge::merge3;

/// Why the keys were not merged.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Stop {
    /// Both sides changed the same key, each in its own way.
    Clash,
    /// The keys can't be told apart safely: no frontmatter on one side, one
    /// that does not read, or a key that is there twice.
    Unsafe,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Of {
    /// A note both sides had.
    Note,
    /// A journal day each side made on its own.
    Day,
    /// The keys inside another key, such as `props`.
    Inside,
}

struct Block {
    key: String,
    /// The key's line and the lines that belong to its value.
    value: String,
    /// Comments and blank lines below it, up to the next key.
    trail: String,
}

struct Cut {
    open: String,
    /// Comments and blank lines above the first key.
    head: String,
    blocks: Vec<Block>,
    close: String,
}

impl Cut {
    fn get(&self, key: &str) -> Option<&Block> {
        self.blocks.iter().find(|b| b.key == key)
    }
}

/// The frontmatter as its blocks, or None when it can't be cut safely.
fn cut(prefix: &str) -> Option<Cut> {
    if !yaml_ok(prefix) {
        return None;
    }
    let first = prefix.find('\n')? + 1;
    let last = prefix.trim_end_matches(['\n', '\r']).rfind('\n')? + 1;
    let inner = prefix.get(first..last)?;
    let found = key_blocks(prefix);
    let len: usize = found.iter().map(|(_, text)| text.len()).sum();
    let head = inner.get(..inner.len().checked_sub(len)?)?;
    if head.lines().any(|l| !apart(l)) {
        return None;
    }
    let mut seen = BTreeSet::new();
    let mut blocks = Vec::with_capacity(found.len());
    for (key, text) in found {
        let key = key.trim_matches(['"', '\'']).to_owned();
        if key.is_empty() || !seen.insert(key.clone()) {
            return None;
        }
        let mut end = text.len();
        for line in text.split_inclusive('\n').rev() {
            if !apart(line) {
                break;
            }
            end -= line.len();
        }
        let (value, trail) = text.split_at(end);
        blocks.push(Block {
            key,
            value: value.to_owned(),
            trail: trail.to_owned(),
        });
    }
    Some(Cut {
        open: prefix[..first].to_owned(),
        head: head.to_owned(),
        blocks,
        close: prefix[last..].to_owned(),
    })
}

/// A blank line or a comment of the frontmatter's own, part of no value.
fn apart(line: &str) -> bool {
    line.trim().is_empty() || line.starts_with('#')
}

/// The side that changed, when only one did or both did the same.
fn one_side<'a>(base: Option<&str>, ours: &'a str, theirs: &'a str) -> Option<&'a str> {
    if ours == theirs || base == Some(theirs) {
        Some(ours)
    } else if base == Some(ours) {
        Some(theirs)
    } else {
        None
    }
}

/// Comments and blank lines: both sides' when each wrote its own.
fn comments(base: &str, ours: &str, theirs: &str) -> String {
    merge3(base, ours, theirs).unwrap_or_else(|| format!("{ours}{theirs}"))
}

/// The time a key holds, without quotes and comment.
pub(super) fn stamp(block: &str) -> Option<String> {
    let value = block.split_once(':')?.1;
    let value = value.split(" #").next().unwrap_or(value).trim();
    Some(value.trim_matches(['"', '\'']).to_owned())
}

/// The value both sides have of `key`.
fn value(of: Of, key: &str, base: Option<&str>, ours: &str, theirs: &str) -> Result<String, Stop> {
    if of != Of::Inside
        && matches!(key, "updated" | "created")
        && let (Some(a), Some(b)) = (stamp(ours), stamp(theirs))
        && a != b
    {
        let ours_is_later = first_is_later(&a, &b);
        // Every edit touches `updated`: the later time stands for both. A
        // day made twice was made when the first of them was.
        if key == "updated" {
            return Ok(if ours_is_later { ours } else { theirs }.to_owned());
        } else if of == Of::Day {
            return Ok(if ours_is_later { theirs } else { ours }.to_owned());
        }
    }
    if let Some(one) = one_side(base, ours, theirs) {
        return Ok(one.to_owned());
    }
    if of == Of::Day && key == "id" {
        return Ok(ours.to_owned());
    }
    list::merge(base, ours, theirs)
        .or_else(|| inside(base, ours, theirs))
        // A long text or a nested value, changed on different lines.
        .or_else(|| merge3(base?, ours, theirs))
        .ok_or(Stop::Clash)
}

/// A key's line, and the lines below it as frontmatter of their own, moved
/// to the left; None unless they are keys, each on lines of one indent.
fn opened(block: &str) -> Option<(&str, &str, String)> {
    let Ok(Loose(serde_json::Value::Object(map))) = serde_saphyr::from_str::<Loose>(block) else {
        return None;
    };
    if !map.values().all(serde_json::Value::is_object) {
        return None;
    }
    let (line, below) = block.split_at(block.find('\n')? + 1);
    let indent = &below[..below.len() - below.trim_start_matches(' ').len()];
    let mut inner = String::from("---\n");
    for line in below.split_inclusive('\n') {
        inner.push_str(line.strip_prefix(indent).filter(|l| !l.trim().is_empty())?);
    }
    inner.push_str("---\n");
    (!indent.is_empty()).then_some((line, indent, inner))
}

/// The keys inside a key both sides changed, such as `props`.
fn inside(base: Option<&str>, ours: &str, theirs: &str) -> Option<String> {
    let (line, indent, o) = opened(ours)?;
    let (their_line, _, t) = opened(theirs)?;
    let (base_line, b) = match base {
        Some(base) => opened(base).map(|(line, _, b)| (Some(line), b))?,
        None => (None, "---\n---\n".to_owned()),
    };
    let line = one_side(base_line, line, their_line)?;
    let merged = merge_as(Of::Inside, &b, &o, &t).ok()?;
    let below = merged.strip_prefix("---\n")?.strip_suffix("---\n")?;
    let below: String = below
        .split_inclusive('\n')
        .map(|l| format!("{indent}{l}"))
        .collect();
    Some(format!("{line}{below}"))
}

/// The three frontmatters as one, in ours' order.
fn merge_as(of: Of, base: &str, ours: &str, theirs: &str) -> Result<String, Stop> {
    let whole = |prefix| cut(prefix).ok_or(Stop::Unsafe);
    let (b, o, t) = (whole(base)?, whole(ours)?, whole(theirs)?);
    // The lines before the first key, then each key with its lines.
    let mut out: Vec<(&str, String)> = vec![("", comments(&b.head, &o.head, &t.head))];
    for block in &o.blocks {
        let was = b.get(&block.key);
        let text = match (was, t.get(&block.key)) {
            (None, None) => format!("{}{}", block.value, block.trail),
            // Removed there: an edit made here wins, and so do comments.
            (Some(was), None) => {
                let trail = if block.trail == was.trail {
                    ""
                } else {
                    &block.trail
                };
                if block.value == was.value {
                    if let Some((_, before)) = out.last_mut() {
                        before.push_str(trail);
                    }
                    continue;
                }
                format!("{}{}", block.value, block.trail)
            }
            (was, Some(their)) => {
                let base = was.map(|w| w.value.as_str());
                let value = value(of, &block.key, base, &block.value, &their.value)?;
                let trail = comments(
                    was.map_or("", |w| w.trail.as_str()),
                    &block.trail,
                    &their.trail,
                );
                format!("{value}{trail}")
            }
        };
        out.push((&block.key, text));
    }
    // Keys only the other side has go below the key they are below there,
    // after what this side added at that place.
    let mut below = 0;
    for block in &t.blocks {
        if let Some(at) = out.iter().position(|(key, _)| *key == block.key) {
            below = at;
            continue;
        }
        let was = b.get(&block.key);
        if was.is_some_and(|was| was.value == block.value) {
            if was.is_some_and(|was| was.trail != block.trail) {
                out[below].1.push_str(&block.trail);
            }
            continue;
        }
        let mut at = below + 1;
        while at < out.len() && b.get(out[at].0).is_none() && t.get(out[at].0).is_none() {
            at += 1;
        }
        out.insert(at, (&block.key, format!("{}{}", block.value, block.trail)));
        below = at;
    }
    let fence = |b: &str, o: &str, t: &str| one_side(Some(b), o, t).unwrap_or(o).to_owned();
    let mut merged = fence(&b.open, &o.open, &t.open);
    merged.extend(out.into_iter().map(|(_, text)| text));
    merged.push_str(&fence(&b.close, &o.close, &t.close));
    if yaml_ok(&merged) {
        Ok(merged)
    } else {
        Err(Stop::Unsafe)
    }
}

/// The frontmatter of a note both sides changed.
pub(super) fn merge(base: &str, ours: &str, theirs: &str) -> Result<String, Stop> {
    merge_as(Of::Note, base, ours, theirs)
}

/// The frontmatter of a journal day each side made: ours, with what only
/// the other one has.
pub(super) fn of_day(ours: &str, theirs: &str) -> Result<String, Stop> {
    merge_as(Of::Day, "---\n---\n", ours, theirs)
}
