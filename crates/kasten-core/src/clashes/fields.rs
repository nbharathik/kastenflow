//! The properties in which two versions of a page differ, and the edits that
//! take a choice over into the frontmatter here. Only the lines of a property
//! that changes are touched; the rest keeps its bytes, comments and order.

use std::ops::Range;

use serde_json::Value;

use super::{ClashPart, ClashSide};
use crate::error::{Error, Result};
use crate::frontmatter::{append_blocks, key_blocks, yaml_flow_scalar};

/// Kept in step without a question: a page keeps its id, the later `updated`
/// and the earlier `created`.
const QUIET: [&str; 3] = ["id", "updated", "created"];

/// One property and where its lines are in the frontmatter.
#[derive(Debug, Clone, PartialEq)]
struct Key {
    name: String,
    /// None when it does not read on its own.
    value: Option<Value>,
    /// Its lines as they are written.
    raw: String,
    at: Range<usize>,
}

/// Lines to put in the place of others; an empty range adds them there.
pub(super) type Edit = (Range<usize>, String);

/// Whether the frontmatter is there at all, or only a byte order mark.
fn fenced(prefix: &str) -> bool {
    !prefix.trim_start_matches('\u{feff}').is_empty()
}

/// Where the closing `---` begins.
fn close_of(prefix: &str) -> usize {
    prefix
        .trim_end_matches(['\n', '\r'])
        .rfind('\n')
        .map_or(0, |at| at + 1)
}

/// The property written in `block`, which begins at `start`. Blank lines and
/// comments after it stand on their own and are not part of it.
fn key_at(block: &str, start: usize, name: &str) -> Key {
    let mut end = 0;
    let mut at = 0;
    for line in block.split_inclusive('\n') {
        at += line.len();
        if !line.trim().is_empty() && !line.starts_with('#') {
            end = at;
        }
    }
    let raw = &block[..end];
    let read = serde_saphyr::from_str::<Value>(raw).ok();
    let read = read.and_then(|value| match value {
        Value::Object(map) if map.len() == 1 => map.into_iter().next(),
        _ => None,
    });
    let (name, value) = match read {
        Some((name, value)) => (name, Some(value)),
        None => (name.to_owned(), None),
    };
    Key {
        name,
        value,
        raw: raw.to_owned(),
        at: start..start + end,
    }
}

/// Every top-level property of a prefix, in order.
fn keys_of(prefix: &str) -> Vec<Key> {
    let blocks = key_blocks(prefix);
    let all: usize = blocks.iter().map(|(_, block)| block.len()).sum();
    let mut start = close_of(prefix).saturating_sub(all);
    blocks
        .iter()
        .map(|(name, block)| {
            let key = key_at(block, start, name);
            start += block.len();
            key
        })
        .collect()
}

/// The properties inside `key`, a map written one to a line below it
/// (`props:`), and how far they are indented.
fn inner(key: &Key) -> Option<(Vec<Key>, String)> {
    let Some(Value::Object(map)) = &key.value else {
        return None;
    };
    let first = key.raw.find('\n')? + 1;
    let indent_of = |line: &str| line[..line.len() - line.trim_start().len()].to_owned();
    let indent = indent_of(&key.raw[first..]);
    let starts = |line: &str| indent_of(line) == indent && !line.trim_start().starts_with('#');
    let mut blocks: Vec<(usize, String)> = Vec::new();
    let mut at = first;
    for line in key.raw[first..].split_inclusive('\n') {
        match blocks.last_mut() {
            Some((_, block)) if !starts(line) => block.push_str(line),
            _ => blocks.push((at, line.to_owned())),
        }
        at += line.len();
    }
    let keys: Vec<Key> = blocks
        .iter()
        .map(|(at, block)| key_at(block, key.at.start + at, ""))
        .collect();
    // Written some other way than one to a line, it is one property.
    let all_there = keys.len() == map.len()
        && keys
            .iter()
            .all(|k| k.value.is_some() && map.get(&k.name) == k.value.as_ref());
    (all_there && !indent.is_empty()).then_some((keys, indent))
}

/// The items of a list of plain values.
fn plain_list(key: &Key) -> Option<&Vec<Value>> {
    let Some(Value::Array(items)) = &key.value else {
        return None;
    };
    let plain = |v: &Value| v.is_string() || v.is_number() || v.is_boolean();
    items.iter().all(plain).then_some(items)
}

fn plain(value: &Value) -> Option<String> {
    match value {
        Value::Null => Some(String::new()),
        Value::String(text) => Some(text.clone()),
        Value::Number(_) | Value::Bool(_) => Some(value.to_string()),
        _ => None,
    }
}

/// What is written after the property's name.
fn written(key: &Key) -> String {
    let value = key.raw.split_once(':').map_or("", |(_, value)| value);
    value
        .replace("\r\n", "\n")
        .trim_matches([' ', '\n'])
        .to_owned()
}

/// The property's value as a person reads it.
fn shown(key: &Key) -> String {
    if let Some(items) = plain_list(key) {
        let items: Vec<String> = items.iter().filter_map(plain).collect();
        return items.join(", ");
    }
    let value = key.value.as_ref().and_then(plain);
    value.unwrap_or_else(|| written(key))
}

/// A property that says nothing counts as one that is not there.
fn says_something(key: Option<&Key>) -> bool {
    key.is_some_and(|key| key.value != Some(Value::Null))
}

fn alike(mine: Option<&Key>, theirs: Option<&Key>) -> bool {
    match (mine, theirs) {
        (Some(a), Some(b)) if a.value.is_some() || b.value.is_some() => a.value == b.value,
        (Some(a), Some(b)) => written(a) == written(b),
        _ => !says_something(mine) && !says_something(theirs),
    }
}

/// The lines of `mine` with the items of `theirs` it does not have after its
/// own, written the way the list is.
fn with_items(mine: &Key, theirs: &Key, eol: &str) -> Option<String> {
    let (own, others) = (plain_list(mine)?, plain_list(theirs)?);
    let mut all = own.clone();
    let mut added: Vec<String> = Vec::new();
    for item in others {
        if !all.contains(item) {
            all.push(item.clone());
            added.push(match item {
                Value::String(text) => yaml_flow_scalar(text),
                other => other.to_string(),
            });
        }
    }
    if added.is_empty() {
        return Some(mine.raw.clone());
    }
    let last = mine.raw.lines().last().unwrap_or("");
    let indent = &last[..last.len() - last.trim_start().len()];
    let below: String = added
        .iter()
        .map(|i| format!("{indent}- {i}{eol}"))
        .collect();
    let inside = mine.raw.rfind(']').map(|at| {
        let head = mine.raw[..at].trim_end();
        let comma = if head.ends_with(['[', ',']) { "" } else { ", " };
        format!("{head}{comma}{}{}", added.join(", "), &mine.raw[at..])
    });
    let name = mine.raw.split_once(':')?.0;
    let anew: Vec<String> = all
        .iter()
        .map(|item| match item {
            Value::String(text) => yaml_flow_scalar(text),
            other => other.to_string(),
        })
        .collect();
    let anew = format!("{name}: [{}]{eol}", anew.join(", "));
    // The first way of writing it that reads as the whole list.
    [Some(format!("{}{below}", mine.raw)), inside, Some(anew)]
        .into_iter()
        .flatten()
        .find(|raw| key_at(raw, 0, "").value == Some(Value::Array(all.clone())))
}

/// A property that differs.
#[derive(Debug)]
struct Differing {
    mine: Option<Key>,
    theirs: Option<Key>,
    /// Where it goes when it is not there yet.
    end: usize,
}

impl Differing {
    fn can_be_both(&self) -> bool {
        self.mine.as_ref().is_some_and(|k| plain_list(k).is_some())
            && self
                .theirs
                .as_ref()
                .is_some_and(|k| plain_list(k).is_some())
    }

    fn name(&self) -> &str {
        self.mine
            .as_ref()
            .or(self.theirs.as_ref())
            .map_or("", |key| &key.name)
    }

    fn take(&self, raw: String) -> Edit {
        let at = self.mine.as_ref().map(|key| key.at.clone());
        (at.unwrap_or(self.end..self.end), raw)
    }
}

/// What differs between two frontmatters.
#[derive(Debug, Default)]
pub(super) struct Fields {
    differing: Vec<Differing>,
    /// Taken over whatever is chosen.
    quiet: Vec<Edit>,
}

/// The properties of either side, here first, each with its other half.
fn paired(mine: Vec<Key>, theirs: Vec<Key>, end: usize) -> Vec<Differing> {
    let mut theirs: Vec<Option<Key>> = theirs.into_iter().map(Some).collect();
    let mut out: Vec<Differing> = mine
        .into_iter()
        .map(|key| {
            let other = theirs
                .iter_mut()
                .find(|t| t.as_ref().is_some_and(|t| t.name == key.name))
                .and_then(Option::take);
            Differing {
                mine: Some(key),
                theirs: other,
                end,
            }
        })
        .collect();
    out.extend(theirs.into_iter().flatten().map(|key| Differing {
        mine: None,
        theirs: Some(key),
        end,
    }));
    out
}

fn twice(keys: &[Key]) -> bool {
    let mut seen = std::collections::HashSet::new();
    !keys.iter().all(|key| seen.insert(key.name.as_str()))
}

/// Whether the other `updated` is later, or the other `created` earlier.
fn quiet_wins(pair: &Differing) -> bool {
    let moment = |key: &Option<Key>| {
        let stamp = key.as_ref().map(shown);
        crate::days::moment(stamp.as_deref())
    };
    let (mine, theirs) = (moment(&pair.mine), moment(&pair.theirs));
    theirs != 0
        && match pair.name() {
            "updated" => theirs > mine,
            "created" => mine == 0 || theirs < mine,
            _ => false,
        }
}

impl Fields {
    /// Compares two frontmatters that read; None when one names a property
    /// twice, so that no choice could say which is meant.
    pub(super) fn between(mine: &str, theirs: &str) -> Option<Fields> {
        let (own, others) = (keys_of(mine), keys_of(theirs));
        if twice(&own) || twice(&others) {
            return None;
        }
        let mut out = Fields::default();
        for pair in paired(own, others, close_of(mine)) {
            if QUIET.contains(&pair.name()) {
                // A page without frontmatter does not get one for this alone.
                if fenced(mine)
                    && quiet_wins(&pair)
                    && let Some(theirs) = &pair.theirs
                {
                    out.quiet.push(pair.take(theirs.raw.clone()));
                }
                continue;
            }
            if alike(pair.mine.as_ref(), pair.theirs.as_ref()) {
                continue;
            }
            // The values of a page's tags are properties of their own.
            if pair.name() == "props"
                && let (Some(m), Some(t)) = (&pair.mine, &pair.theirs)
                && let (Some((ours, a)), Some((others, b))) = (inner(m), inner(t))
                && a == b
            {
                let within = paired(ours, others, m.at.end).into_iter();
                let within = within.filter(|p| !alike(p.mine.as_ref(), p.theirs.as_ref()));
                out.differing.extend(within);
                continue;
            }
            out.differing.push(pair);
        }
        Some(out)
    }

    pub(super) fn count(&self) -> usize {
        self.differing.len()
    }

    pub(super) fn parts(&self) -> Vec<ClashPart> {
        self.differing
            .iter()
            .map(|pair| {
                let side = |key: &Option<Key>, how: fn(&Key) -> String| {
                    key.as_ref().map_or_else(String::new, how)
                };
                let (mut mine, mut theirs) = (side(&pair.mine, shown), side(&pair.theirs, shown));
                // `1` and `"1"` are not the same: then as they are written.
                if mine == theirs {
                    (mine, theirs) = (side(&pair.mine, written), side(&pair.theirs, written));
                }
                ClashPart::Field {
                    name: pair.name().to_owned(),
                    mine,
                    theirs,
                    both: pair.can_be_both(),
                }
            })
            .collect()
    }

    /// The edits that make `choices`, one for each property that differs.
    pub(super) fn edits(&self, choices: &[ClashSide], eol: &str) -> Result<Vec<Edit>> {
        let mut out = self.quiet.clone();
        for (pair, side) in self.differing.iter().zip(choices) {
            match side {
                ClashSide::Mine => {}
                ClashSide::Theirs => {
                    let raw = pair.theirs.as_ref().map(|key| key.raw.clone());
                    out.push(pair.take(raw.unwrap_or_default()));
                }
                ClashSide::Both => {
                    let joined = match (&pair.mine, &pair.theirs) {
                        (Some(mine), Some(theirs)) => with_items(mine, theirs, eol),
                        _ => None,
                    };
                    out.push(pair.take(joined.ok_or_else(|| {
                        Error::Invalid(format!(
                            "“{}” holds one value, so choose one of the two",
                            pair.name()
                        ))
                    })?));
                }
            }
        }
        Ok(out)
    }
}

/// `prefix` with the edits made.
pub(super) fn edited(prefix: &str, mut edits: Vec<Edit>, eol: &str) -> String {
    if edits.is_empty() {
        return prefix.to_owned();
    }
    if !fenced(prefix) {
        let blocks: Vec<String> = edits.into_iter().map(|(_, raw)| raw).collect();
        return append_blocks(prefix, &blocks, eol);
    }
    // Sorting keeps the order of what is added in one place.
    edits.sort_by_key(|(at, _)| (at.start, at.end));
    let mut out = String::with_capacity(prefix.len());
    let mut at = 0;
    for (range, raw) in edits {
        out.push_str(&prefix[at..range.start]);
        out.push_str(&raw);
        at = range.end;
    }
    out.push_str(&prefix[at..]);
    out
}
