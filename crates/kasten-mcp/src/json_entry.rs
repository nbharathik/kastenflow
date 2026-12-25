//! Changes one entry of a list in a JSON file a person wrote, and not another
//! byte of it: the file's own spaces, order and line ends stay. The text was
//! read as JSON before it comes here, so the scanner may trust its shape.

use serde_json::Value;

/// What becomes of the entry.
pub(crate) enum Entry<'a> {
    Set(&'a Value),
    Remove,
}

/// A member of an object: its name, where it starts, and where its value is.
struct Member {
    name: String,
    start: usize,
    value: std::ops::Range<usize>,
}

struct Object {
    /// Just after `{`.
    open: usize,
    /// At `}`.
    close: usize,
    members: Vec<Member>,
}

fn skip_space(bytes: &[u8], mut at: usize) -> usize {
    while bytes.get(at).is_some_and(u8::is_ascii_whitespace) {
        at += 1;
    }
    at
}

/// The end of the string that starts at `at`.
fn string_end(bytes: &[u8], at: usize) -> Option<usize> {
    let mut i = at + 1;
    while let Some(byte) = bytes.get(i) {
        match byte {
            b'\\' => i += 2,
            b'"' => return Some(i + 1),
            _ => i += 1,
        }
    }
    None
}

/// The end of the value that starts at `at`.
fn value_end(bytes: &[u8], at: usize) -> Option<usize> {
    match bytes.get(at)? {
        b'"' => string_end(bytes, at),
        b'{' | b'[' => {
            let (mut depth, mut i) = (0usize, at);
            loop {
                match bytes.get(i)? {
                    b'"' => {
                        i = string_end(bytes, i)?;
                        continue;
                    }
                    b'{' | b'[' => depth += 1,
                    b'}' | b']' => {
                        depth -= 1;
                        if depth == 0 {
                            return Some(i + 1);
                        }
                    }
                    _ => {}
                }
                i += 1;
            }
        }
        _ => {
            let mut i = at;
            while bytes
                .get(i)
                .is_some_and(|b| !b.is_ascii_whitespace() && !matches!(b, b',' | b'}' | b']'))
            {
                i += 1;
            }
            Some(i)
        }
    }
}

/// The object whose `{` is at `at`.
fn object(text: &str, at: usize) -> Option<Object> {
    let bytes = text.as_bytes();
    let mut members = Vec::new();
    let mut i = skip_space(bytes, at + 1);
    loop {
        match bytes.get(i)? {
            b'}' => {
                return Some(Object {
                    open: at + 1,
                    close: i,
                    members,
                });
            }
            b',' => i = skip_space(bytes, i + 1),
            _ => {
                let end = string_end(bytes, i)?;
                let name = serde_json::from_str(&text[i..end]).ok()?;
                let from = skip_space(bytes, skip_space(bytes, end) + 1);
                let to = value_end(bytes, from)?;
                members.push(Member {
                    name,
                    start: i,
                    value: from..to,
                });
                i = skip_space(bytes, to);
            }
        }
    }
}

/// The spaces before the member at `at`, when it is first on its line.
fn indent_at(text: &str, at: usize) -> Option<&str> {
    let line = text[..at].rfind('\n')? + 1;
    let before = &text[line..at];
    before.trim().is_empty().then_some(before)
}

/// One step of the file's own indentation: that of its first member.
fn step(text: &str, root: &Object) -> String {
    root.members
        .first()
        .and_then(|m| indent_at(text, m.start))
        .filter(|indent| !indent.is_empty())
        .unwrap_or("  ")
        .to_owned()
}

/// `value` as it is written in this file, its lines after the first at `indent`.
fn written(value: &Value, indent: &str, step: &str, eol: &str) -> String {
    let pretty = serde_json::to_string_pretty(value).unwrap_or_default();
    pretty
        .lines()
        .map(|line| {
            let inner = line.trim_start_matches(' ');
            format!("{}{inner}", step.repeat((line.len() - inner.len()) / 2))
        })
        .collect::<Vec<_>>()
        .join(&format!("{eol}{indent}"))
}

/// `text` with a member added at the end of `object`, on lines of its own.
fn with_member(text: &str, object: &Object, member: &str, indent: &str, eol: &str) -> String {
    match object.members.last() {
        Some(last) => {
            let at = last.value.end;
            format!("{},{eol}{indent}{member}{}", &text[..at], &text[at..])
        }
        None => {
            let outer = indent_at(text, object.close).unwrap_or_default();
            // An empty object may be written `{}`: its end then goes on a line of its own.
            let outer = if outer.is_empty() && text[object.open..object.close].is_empty() {
                indent_of_line(text, object.open)
            } else {
                outer
            };
            format!(
                "{}{eol}{indent}{member}{eol}{outer}{}",
                &text[..object.open],
                &text[object.close..]
            )
        }
    }
}

/// The spaces the line of `at` begins with.
fn indent_of_line(text: &str, at: usize) -> &str {
    let line = text[..at].rfind('\n').map_or(0, |n| n + 1);
    let rest = &text[line..];
    &rest[..rest.len() - rest.trim_start_matches([' ', '\t']).len()]
}

/// `text` without the member at `index` of `object`, and without the comma that parted it from the others.
fn without_member(text: &str, object: &Object, index: usize) -> String {
    let member = &object.members[index];
    let (from, to) = match (index, object.members.get(index + 1)) {
        (_, Some(next)) => (member.start, next.start),
        (0, None) => (object.open, object.close),
        (_, None) => (object.members[index - 1].value.end, member.value.end),
    };
    format!("{}{}", &text[..from], &text[to..])
}

/// `text` (a JSON object) with the entry `name` of its object `list` set or removed.
pub(crate) fn edit(text: &str, list: &str, name: &str, entry: Entry) -> Result<String, String> {
    let odd = || "its shape is not one KastenFlow can change safely".to_owned();
    let start = text.find('{').ok_or_else(odd)?;
    let root = object(text, start).ok_or_else(odd)?;
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let step = step(text, &root);
    let servers = root.members.iter().find(|m| m.name == list);
    let out = match (servers, entry) {
        (None, Entry::Remove) => text.to_owned(),
        (None, Entry::Set(value)) => {
            let mut whole = serde_json::Map::new();
            whole.insert(name.to_owned(), value.clone());
            let member = format!(
                "\"{list}\": {}",
                written(&Value::Object(whole), &step, &step, eol)
            );
            with_member(text, &root, &member, &step, eol)
        }
        (Some(servers), entry) => {
            let inside = object(text, servers.value.start).ok_or_else(odd)?;
            let at = inside.members.iter().position(|m| m.name == name);
            match (at, entry) {
                (None, Entry::Remove) => text.to_owned(),
                (Some(at), Entry::Remove) => without_member(text, &inside, at),
                (Some(at), Entry::Set(value)) => {
                    let old = &inside.members[at];
                    let indent = indent_of_line(text, old.start);
                    format!(
                        "{}{}{}",
                        &text[..old.value.start],
                        written(value, indent, &step, eol),
                        &text[old.value.end..]
                    )
                }
                (None, Entry::Set(value)) => {
                    let indent = inside
                        .members
                        .first()
                        .and_then(|m| indent_at(text, m.start))
                        .map_or_else(|| step.repeat(2), str::to_owned);
                    let member = format!("\"{name}\": {}", written(value, &indent, &step, eol));
                    with_member(text, &inside, &member, &indent, eol)
                }
            }
        }
    };
    // Never hand back a file its app could not read.
    serde_json::from_str::<Value>(out.trim_start_matches('\u{feff}')).map_err(|_| odd())?;
    Ok(out)
}
