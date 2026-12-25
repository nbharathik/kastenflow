//! A key whose value is a list of plain values (`tags`, `aliases`), merged
//! as a set: what either side added is there, what either took out is not.
//! It stays written as ours is, `[a, b]` or one `- a` a line, with the
//! order, quoting and comments it has.

use serde_json::Value;

use crate::frontmatter::yaml_flow_scalar;
use crate::loose::Loose;

/// A value as it is written, and what it reads as.
struct Item {
    raw: String,
    value: Value,
}

enum List {
    /// `key: [a, b]`: the text up to the bracket, the items each with the
    /// space before it, and the rest from the space before the bracket on.
    Flow {
        before: String,
        items: Vec<(String, Item)>,
        after: String,
    },
    /// The key's line, then lines: an item with its indent, or a comment.
    Block {
        line: String,
        lines: Vec<(String, Option<Item>)>,
    },
}

/// What the block's one key holds.
fn held(block: &str) -> Option<Value> {
    match serde_saphyr::from_str::<Loose>(block).ok()?.0 {
        Value::Object(map) if map.len() == 1 => map.into_iter().next().map(|(_, v)| v),
        _ => None,
    }
}

/// The plain values the block lists; an empty key lists none.
fn values(block: &str) -> Option<Vec<Value>> {
    match held(block)? {
        Value::Null => Some(Vec::new()),
        Value::Array(all) if all.iter().all(|v| !v.is_array() && !v.is_object()) => Some(all),
        _ => None,
    }
}

/// The items between brackets, cut at the commas outside quotes, and what
/// follows from the closing bracket on.
fn between(text: &str) -> Option<(Vec<&str>, &str)> {
    let (mut items, mut start) = (Vec::new(), 0);
    let (mut quote, mut escaped) = (None, false);
    for (i, c) in text.char_indices() {
        match (quote, c) {
            _ if escaped => escaped = false,
            (Some('"'), '\\') => escaped = true,
            (Some(q), c) if q == c => quote = None,
            (Some(_), _) => {}
            // A quote opens a value only where the value starts.
            (None, '"' | '\'') if text[start..i].trim().is_empty() => quote = Some(c),
            (None, ',') => {
                items.push(&text[start..i]);
                start = i + 1;
            }
            (None, ']') => {
                items.push(&text[start..i]);
                return Some((items, &text[i..]));
            }
            (None, '[' | '{' | '}' | '#') => return None,
            _ => {}
        }
    }
    None
}

fn read_flow(block: &str, values: Vec<Value>) -> Option<List> {
    let (before, rest) = block.split_at(block.find('[')? + 1);
    let (mut raw, after) = between(rest)?;
    let last = raw.pop()?;
    let mut end = after.to_owned();
    if last.trim().is_empty() {
        // An empty list, or a comma after the last item.
        end = format!("{}{last}{end}", if raw.is_empty() { "" } else { "," });
    } else {
        end = format!("{}{end}", &last[last.trim_end().len()..]);
        raw.push(last);
    }
    if raw.len() != values.len() {
        return None;
    }
    let items = raw.into_iter().zip(values).map(|(raw, value)| {
        let text = raw.trim_start();
        let space = raw[..raw.len() - text.len()].to_owned();
        let raw = text.trim_end().to_owned();
        (space, Item { raw, value })
    });
    Some(List::Flow {
        before: before.to_owned(),
        items: items.collect(),
        after: end,
    })
}

fn read_block(block: &str, values: Vec<Value>) -> Option<List> {
    let mut lines = block.split_inclusive('\n');
    let line = lines.next()?.to_owned();
    let mut values = values.into_iter();
    let mut out = Vec::new();
    for line in lines {
        let text = line.trim_start_matches(' ');
        if text.trim().is_empty() || text.starts_with('#') {
            out.push((line.to_owned(), None));
            continue;
        }
        let raw = text.strip_prefix("- ")?;
        let value = values.next()?;
        // The line alone has to say the value: not one that goes on below.
        if held(&format!("k: {raw}"))? != value {
            return None;
        }
        let start = line[..line.len() - raw.len()].to_owned();
        let raw = raw.to_owned();
        out.push((start, Some(Item { raw, value })));
    }
    values
        .next()
        .is_none()
        .then_some(List::Block { line, lines: out })
}

fn read(block: &str) -> Option<List> {
    let values = values(block)?;
    let own = block.lines().next()?.split_once(':')?.1.trim_start();
    if own.starts_with('[') {
        read_flow(block, values)
    } else if own.is_empty() || own.starts_with('#') {
        read_block(block, values)
    } else {
        None
    }
}

impl List {
    fn items(&self) -> Vec<&Item> {
        match self {
            List::Flow { items, .. } => items.iter().map(|(_, item)| item).collect(),
            List::Block { lines, .. } => lines.iter().filter_map(|(_, i)| i.as_ref()).collect(),
        }
    }

    /// The list with only the items `kept` answers yes to, and `added` last.
    fn written(&self, kept: &dyn Fn(&Value) -> bool, added: &[&Item], eol: &str) -> String {
        match self {
            List::Flow {
                before,
                items,
                after,
            } => {
                let first = items.first().map_or("", |(space, _)| space);
                let next = items.get(1).map_or(" ", |(space, _)| space);
                let kept = items.iter().filter(|(_, i)| kept(&i.value));
                let all: Vec<(&str, String)> = kept
                    .map(|(space, i)| (space.as_str(), i.raw.clone()))
                    .chain(added.iter().map(|i| (next, in_flow(i))))
                    .collect();
                let mut out = before.clone();
                for (n, (space, raw)) in all.iter().enumerate() {
                    let (comma, space) = if n == 0 { ("", first) } else { (",", *space) };
                    out.push_str(&format!("{comma}{space}{raw}"));
                }
                // A comma that closed the list has nothing to follow now.
                let after = match after.strip_prefix(',') {
                    Some(rest) if all.is_empty() => rest,
                    _ => after,
                };
                out + after
            }
            List::Block { line, lines } => {
                let start = lines
                    .iter()
                    .find(|(_, item)| item.is_some())
                    .map_or("  - ", |(start, _)| start);
                let mut last = 0;
                let mut out: Vec<String> = Vec::new();
                for (start, item) in lines {
                    match item {
                        Some(item) if kept(&item.value) => {
                            out.push(format!("{start}{}", item.raw));
                            last = out.len();
                        }
                        Some(_) => {}
                        None => out.push(start.clone()),
                    }
                }
                if last == 0 && added.is_empty() {
                    let (key, rest) = line.split_once(':').unwrap_or((line, eol));
                    return format!("{key}: []{rest}{}", out.concat());
                }
                let added = added
                    .iter()
                    .map(|i| format!("{start}{}{eol}", i.raw.trim_end()));
                out.splice(last..last, added.collect::<Vec<_>>());
                format!("{line}{}", out.concat())
            }
        }
    }
}

/// An item of the other side as it goes between brackets, where a comma or
/// a comment would end it.
fn in_flow(item: &Item) -> String {
    match &item.value {
        Value::String(text) if !item.raw.starts_with(['"', '\'']) || item.raw.contains('\n') => {
            yaml_flow_scalar(text)
        }
        Value::String(_) if item.raw.trim_end().ends_with(['"', '\'']) => {
            item.raw.trim_end().to_owned()
        }
        Value::String(text) => yaml_flow_scalar(text),
        other => other.to_string(),
    }
}

/// The key's block with both sides' changes, or None when it is not a list
/// of plain values everywhere.
pub(super) fn merge(base: Option<&str>, ours: &str, theirs: &str) -> Option<String> {
    let base = base.map_or(Some(Vec::new()), values)?;
    let (our_values, their_values) = (values(ours)?, values(theirs)?);
    let (o, t) = (read(ours)?, read(theirs)?);
    let kept = |value: &Value| their_values.contains(value) || !base.contains(value);
    let mut added: Vec<&Item> = Vec::new();
    for item in t.items() {
        let new = !base.contains(&item.value) && !our_values.contains(&item.value);
        if new && !added.iter().any(|a| a.value == item.value) {
            added.push(item);
        }
    }
    let merged = o.written(&kept, &added, crate::ops::eol_of(ours));
    // Read back, it has to be the list that was meant.
    let mut meant: Vec<Value> = our_values.into_iter().filter(|v| kept(v)).collect();
    meant.extend(added.iter().map(|i| i.value.clone()));
    (values(&merged)? == meant).then_some(merged)
}
