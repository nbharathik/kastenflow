//! Changing one top-level key in a YAML file that holds other keys the
//! person wrote (a tag's `views:` or `properties:`, a saved collection's
//! `query:`) by rewriting only that key's lines, so comments, key order and
//! spacing elsewhere stay as written.

use serde_json::Value;

use crate::props::yaml_value;

/// Whether `line` is the top-level `key:` line.
fn is_key_line(line: &str, key: &str) -> bool {
    let line = line.strip_prefix('\u{feff}').unwrap_or(line);
    line.strip_prefix(key)
        .is_some_and(|rest| rest.trim_start_matches([' ', '\t']).starts_with(':'))
}

/// Whether `line` continues a top-level value: indented, or a list item
/// written at the left edge.
fn continues(line: &str) -> bool {
    line.starts_with([' ', '\t'])
        || line.starts_with("- ")
        || line.trim_end_matches(['\n', '\r']) == "-"
}

fn eol_of(yaml: &str) -> &'static str {
    if yaml.contains("\r\n") { "\r\n" } else { "\n" }
}

/// The lines of the top-level `key` in `lines`: from its own line up to
/// (not including) the first line that is no part of its value.
fn find(lines: &[&str], key: &str) -> Option<(usize, usize)> {
    let start = lines.iter().position(|l| is_key_line(l, key))?;
    let mut end = start + 1;
    while end < lines.len() {
        if continues(lines[end]) {
            end += 1;
            continue;
        }
        // Blank lines and comments at the left edge belong to the value only
        // when more of it follows (`views:`, a comment, then the items).
        let next =
            (end..lines.len()).find(|&i| !lines[i].trim().is_empty() && !lines[i].starts_with('#'));
        match next {
            Some(i) if continues(lines[i]) => end = i,
            _ => break,
        }
    }
    Some((start, end))
}

/// `yaml` with the lines `found` stand for replaced by `block` (which ends
/// in a line break, or is empty to take the key out), or, if the key was not
/// there, `block` added at the end.
fn replace(yaml: &str, lines: &[&str], found: Option<(usize, usize)>, block: &str) -> String {
    let Some((start, end)) = found else {
        let sep = if yaml.is_empty() || yaml.ends_with('\n') || block.is_empty() {
            ""
        } else {
            eol_of(yaml)
        };
        return format!("{yaml}{sep}{block}");
    };
    // A byte order mark on the key's own line stays at the file's start.
    let bom = if lines[start].starts_with('\u{feff}') {
        "\u{feff}"
    } else {
        ""
    };
    format!(
        "{}{bom}{block}{}",
        lines[..start].concat(),
        lines[end..].concat()
    )
}

/// `yaml` with the top-level `key` set to `items`, one flow mapping per
/// line (`  - {name: Board, type: kanban}`), or `key: []` for none. The
/// key's old lines go and every other byte stays; a missing key is added at
/// the end.
pub fn set_list(yaml: &str, key: &str, items: &[Value]) -> String {
    let eol = eol_of(yaml);
    let block = if items.is_empty() {
        format!("{key}: []{eol}")
    } else {
        let lines: String = items
            .iter()
            .map(|item| format!("  - {}{eol}", yaml_value(item)))
            .collect();
        format!("{key}:{eol}{lines}")
    };
    let lines: Vec<&str> = yaml.split_inclusive('\n').collect();
    replace(yaml, &lines, find(&lines, key), &block)
}

/// The line a list item starts on: indented or not, `- ` or a lone `-`.
fn starts_item(line: &str) -> bool {
    let text = line.trim_start_matches([' ', '\t']);
    text.starts_with("- ") || text.trim_end_matches(['\n', '\r']) == "-"
}

fn indent_of(line: &str) -> usize {
    line.len() - line.trim_start_matches([' ', '\t']).len()
}

/// Whether `line` is empty or only a comment: it belongs to no item's value.
fn is_gap(line: &str) -> bool {
    let text = line.trim();
    text.is_empty() || text.starts_with('#')
}

/// `yaml` with the `index`th item of the top-level list `key` replaced by
/// `item` and every other byte as it was: the item's line keeps its indent,
/// its dash and its line end. Only an item written as one flow mapping on a
/// line of its own (`  - {name: Table, type: table}`, a comment after it stays)
/// can be replaced this way; `None` for any other, and the caller writes
/// the whole list instead (`set_list`).
pub fn replace_list_item(yaml: &str, key: &str, index: usize, item: &Value) -> Option<String> {
    let lines: Vec<&str> = yaml.split_inclusive('\n').collect();
    let (start, end) = find(&lines, key)?;
    let body = &lines[start + 1..end];
    let base = body
        .iter()
        .filter(|l| starts_item(l))
        .map(|l| indent_of(l))
        .min()?;
    let starts: Vec<usize> = (0..body.len())
        .filter(|&i| starts_item(body[i]) && indent_of(body[i]) == base)
        .collect();
    let from = *starts.get(index)?;
    let to = starts.get(index + 1).copied().unwrap_or(body.len());
    // Whatever follows the item's own line must be blank or a comment.
    if !body[from + 1..to].iter().all(|l| is_gap(l)) {
        return None;
    }
    let at = start + 1 + from;
    Some(format!(
        "{}{}{}",
        lines[..at].concat(),
        with_item(body[from], item)?,
        lines[at + 1..].concat()
    ))
}

/// The line of a list item holding `item` instead, with its indent, its dash,
/// the comment after it and its line end. `None` when it is not one flow
/// mapping.
fn with_item(line: &str, item: &Value) -> Option<String> {
    let eol = &line[line.trim_end_matches(['\n', '\r']).len()..];
    let text = line.trim_end_matches(['\n', '\r']);
    let dash = text.find('-')?;
    let after = &text[dash + 1..];
    let value = after.trim_start_matches([' ', '\t']);
    let lead = &text[..text.len() - value.len()];
    // The mapping ends where a comment starts, if there is one; the comment
    // (whatever it ends in) stays after the new item.
    let flow = value.trim_end_matches([' ', '\t']);
    let flow = match flow.find(" #").or_else(|| flow.find("\t#")) {
        Some(at) => flow[..at].trim_end_matches([' ', '\t']),
        None => flow,
    };
    if !flow.starts_with('{') || !flow.ends_with('}') {
        return None;
    }
    let trailing = &value[flow.len()..];
    Some(format!("{lead}{}{trailing}{eol}", yaml_value(item)))
}

/// `yaml` with the top-level list `key`, which holds `old`, holding `new`:
/// an item that says the same keeps its lines as they were written, wherever
/// it goes, and so does every comment. `None` when the items cannot be told
/// apart line by line.
pub fn set_items(yaml: &str, key: &str, old: &[Value], new: &[Value]) -> Option<String> {
    let lines: Vec<&str> = yaml.split_inclusive('\n').collect();
    let (start, end) = find(&lines, key)?;
    let body = &lines[start + 1..end];
    let base = body
        .iter()
        .filter(|l| starts_item(l))
        .map(|l| indent_of(l))
        .min()?;
    let starts: Vec<usize> = (0..body.len())
        .filter(|&i| starts_item(body[i]) && indent_of(body[i]) == base)
        .collect();
    if new.is_empty() || starts.len() != old.len() {
        return None;
    }
    // Each item's lines, and the comments and blank lines before it.
    let mut before: Vec<&[&str]> = Vec::new();
    let mut own: Vec<&[&str]> = Vec::new();
    let mut from = 0;
    for (i, &at) in starts.iter().enumerate() {
        let next = starts.get(i + 1).copied().unwrap_or(body.len());
        let last = body[at..next].iter().rposition(|l| !is_gap(l))?;
        before.push(&body[from..at]);
        own.push(&body[at..=at + last]);
        from = at + last + 1;
    }
    let name = |item: &Value| {
        let name = item.get("name").or_else(|| item.get("key"))?;
        Some(name.as_str()?.trim().to_lowercase())
    };
    // Which old item each new one is: the same, else one of its name, else,
    // for one that got another name, the one in its place.
    let mut from_old: Vec<Option<usize>> = vec![None; new.len()];
    let mut free = vec![true; old.len()];
    let same = |i: usize, j: usize| old[j] == new[i];
    let named = |i: usize, j: usize| name(&new[i]).is_some() && name(&new[i]) == name(&old[j]);
    let placed = |i: usize, j: usize| i == j && old.len() == new.len();
    let ways: [&dyn Fn(usize, usize) -> bool; 3] = [&same, &named, &placed];
    for way in ways {
        for (i, was) in from_old.iter_mut().enumerate() {
            if was.is_none()
                && let Some(j) = (0..old.len()).find(|&j| free[j] && way(i, j))
            {
                *was = Some(j);
                free[j] = false;
            }
        }
    }
    let eol = eol_of(yaml);
    let indent = &body[starts[0]][..base];
    let mut out = lines[..=start].concat();
    let put = |out: &mut String, text: &str| {
        out.push_str(text);
        if !out.ends_with('\n') {
            out.push_str(eol);
        }
    };
    for (item, was) in new.iter().zip(&from_old) {
        let mut written = None;
        if let Some(j) = *was {
            for line in before[j] {
                put(&mut out, line);
            }
            written = match own[j] {
                all if old[j] == *item => Some(all.concat()),
                [line] => with_item(line, item),
                _ => None,
            };
        }
        let text = written.unwrap_or_else(|| format!("{indent}- {}{eol}", yaml_value(item)));
        put(&mut out, &text);
    }
    // What was written over an item that went stays.
    let left = (0..old.len()).filter(|&j| free[j]).flat_map(|j| before[j]);
    for line in left.filter(|l| !l.trim().is_empty()).chain(&body[from..]) {
        put(&mut out, line);
    }
    out.push_str(&lines[end..].concat());
    Some(out)
}

/// `yaml` with `items` added after the last item of the top-level list
/// `key`, every other byte as it was. `None` when it is not a list with
/// items on lines of their own.
pub fn add_list_items(yaml: &str, key: &str, items: &[Value]) -> Option<String> {
    let lines: Vec<&str> = yaml.split_inclusive('\n').collect();
    let (start, end) = find(&lines, key)?;
    let body = &lines[start + 1..end];
    let base = body
        .iter()
        .filter(|l| starts_item(l))
        .min_by_key(|l| indent_of(l))?;
    let indent = &base[..indent_of(base)];
    // Comments after the last item stay below the new ones.
    let last = body.iter().rposition(|l| !is_gap(l))?;
    let at = start + 1 + last + 1;
    let eol = eol_of(yaml);
    let ended = if lines[at - 1].ends_with('\n') {
        ""
    } else {
        eol
    };
    let new: String = items
        .iter()
        .map(|item| format!("{indent}- {}{eol}", yaml_value(item)))
        .collect();
    Some(format!(
        "{}{ended}{new}{}",
        lines[..at].concat(),
        lines[at..].concat()
    ))
}

/// A ` # comment` after a one-line value, with the spacing before it, so it
/// can stay when the value changes.
pub(crate) fn trailing_comment(line: &str, key: &str) -> String {
    let line = line.strip_prefix('\u{feff}').unwrap_or(line);
    let value = line[key.len()..].trim_end_matches(['\n', '\r']);
    let body = value
        .trim_start_matches([' ', '\t'])
        .trim_start_matches(':')
        .trim_start();
    // Inside quotes a `#` is text; only a quoted value or a flow list or
    // mapping has quotes that mean that.
    let quoted = body.starts_with(['"', '\'', '[', '{']);
    let mut inside: Option<char> = None;
    let mut before = ' ';
    let mut hash = None;
    for (at, c) in body.char_indices() {
        match (inside, c) {
            (Some('"'), '"') if before == '\\' => {}
            (Some(q), c) if c == q => inside = None,
            (Some(_), _) => {}
            (None, '"' | '\'') if quoted => inside = Some(c),
            (None, '#') if at > 0 && matches!(before, ' ' | '\t') => {
                hash = Some(at);
                break;
            }
            _ => {}
        }
        before = if before == '\\' && c == '\\' { ' ' } else { c };
    }
    let Some(hash) = hash else {
        return String::new();
    };
    let start = body[..hash].trim_end_matches([' ', '\t']).len();
    body[start..].to_owned()
}

/// `yaml` with the top-level `key` set to `value`, or taken out with
/// `None`. A list is written as `set_list` writes it; any other value on one
/// line, as a plain or quoted scalar or a flow mapping, keeping a comment
/// that followed the old one-line value. The key's old lines go and every
/// other byte stays; a missing key is added at the end.
pub fn set_value(yaml: &str, key: &str, value: Option<&Value>) -> String {
    let lines: Vec<&str> = yaml.split_inclusive('\n').collect();
    let found = find(&lines, key);
    let block = match value {
        None => String::new(),
        Some(Value::Array(items)) => return set_list(yaml, key, items),
        Some(other) => {
            let comment = match found {
                Some((start, end)) if end == start + 1 => trailing_comment(lines[start], key),
                _ => String::new(),
            };
            format!("{key}: {}{comment}{}", yaml_value(other), eol_of(yaml))
        }
    };
    if value.is_none() && found.is_none() {
        return yaml.to_owned();
    }
    replace(yaml, &lines, found, &block)
}

#[cfg(test)]
#[path = "tag_yaml_tests.rs"]
mod tests;
