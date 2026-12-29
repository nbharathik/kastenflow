//! Giving a property another name in a note: only the name on its own line
//! changes, so its value, its place and any comment stay as written.

use std::borrow::Cow;

use serde_json::{Map, Value};

use super::{indent_of, props_block, props_of, written_inline, yaml_value};
use crate::frontmatter::{set_key_raw, yaml_scalar};

/// The name an entry's line starts with, as the parser reads it, and the rest
/// of the line from its colon on; none when the line starts no entry.
fn entry<'a>(line: &'a str, indent: &str) -> Option<(Cow<'a, str>, &'a str)> {
    let rest = line.strip_prefix(indent)?;
    if rest.starts_with([' ', '\t', '#', '-']) {
        return None;
    }
    let (name, after) = match rest.chars().next()? {
        '"' => {
            let end = rest[1..].find('"')? + 1;
            let raw = &rest[1..end];
            // A name with an escape in it is left to a whole rewrite.
            if raw.contains('\\') {
                return None;
            }
            (Cow::Borrowed(raw), &rest[end + 1..])
        }
        '\'' => {
            let mut end = 1;
            loop {
                end += rest[end..].find('\'')?;
                if rest[end + 1..].starts_with('\'') {
                    end += 2;
                } else {
                    break;
                }
            }
            (
                Cow::Owned(rest[1..end].replace("''", "'")),
                &rest[end + 1..],
            )
        }
        _ => {
            let end = rest
                .match_indices(':')
                .map(|(at, _)| at)
                .find(|at| rest[at + 1..].starts_with([' ', '\t', '\r', '\n']))?;
            let name = rest[..end].trim_end();
            (Cow::Borrowed(name), &rest[name.len()..])
        }
    };
    let colon = after.trim_start_matches([' ', '\t']);
    colon.starts_with(':').then_some((name, after))
}

/// `prefix` with each property of `names` (from, to) under its new name, all
/// at once, so two properties can trade names. Properties written on one line
/// (`props: {a: 1}`), or in a way whose lines cannot be told apart, are
/// written again on one line, in their order.
pub(crate) fn rename_props(prefix: &str, names: &[(String, String)], eol: &str) -> String {
    in_place(prefix, names).unwrap_or_else(|| {
        let now: Map<String, Value> = props_of(prefix)
            .into_iter()
            .map(|(key, value)| {
                let to = names.iter().find(|(from, _)| *from == key);
                (to.map_or(key, |(_, to)| to.clone()), value)
            })
            .collect();
        set_key_raw(prefix, "props", Some(&yaml_value(&Value::Object(now))), eol)
    })
}

/// The names changed on their own lines; `None` when one is not on such a line.
fn in_place(prefix: &str, names: &[(String, String)]) -> Option<String> {
    let lines: Vec<&str> = prefix.split_inclusive('\n').collect();
    let (start, end) = props_block(&lines)?;
    if written_inline(&lines, start, end) {
        return None;
    }
    let indent = indent_of(&lines, start, end)?;
    let mut found = 0;
    let mut out = String::with_capacity(prefix.len() + 32);
    for (at, line) in lines.iter().enumerate() {
        let renamed = (at > start && at < end)
            .then(|| entry(line, &indent))
            .flatten()
            .and_then(|(name, rest)| {
                let (_, to) = names.iter().find(|(from, _)| *from == name)?;
                Some(format!("{indent}{}{rest}", yaml_scalar(to)))
            });
        match renamed {
            Some(line) => {
                found += 1;
                out.push_str(&line);
            }
            None => out.push_str(line),
        }
    }
    (found == names.len()).then_some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pairs(names: &[(&str, &str)]) -> Vec<(String, String)> {
        names
            .iter()
            .map(|(a, b)| ((*a).to_owned(), (*b).to_owned()))
            .collect()
    }

    #[test]
    fn only_the_name_on_its_line_changes() {
        let text = "---\r\ntitle: status: x\r\nprops:\r\n  # mine\r\n  status:  Doing   # for now\r\n  \"due\": 2026-01-02\r\n  areas:\r\n    - status: no\r\n  'it''s': 1\r\n---\r\n";
        let out = rename_props(text, &pairs(&[("status", "2026"), ("it's", "its")]), "\r\n");
        assert_eq!(
            out,
            text.replace("  status:  D", "  \"2026\":  D")
                .replace("'it''s'", "its")
        );
    }

    #[test]
    fn two_properties_trade_names() {
        let text = "---\nprops:\n  a: 1\n  b: 2\n---\n";
        assert_eq!(
            rename_props(text, &pairs(&[("a", "b"), ("b", "a")]), "\n"),
            "---\nprops:\n  b: 1\n  a: 2\n---\n"
        );
    }

    #[test]
    fn properties_on_one_line_stay_on_one_line() {
        assert_eq!(
            rename_props(
                "---\nprops: {a: 1, b: \"x, y\"} # c\nid: A\n---\n",
                &pairs(&[("a", "c")]),
                "\n"
            ),
            "---\nprops: {c: 1, b: \"x, y\"} # c\nid: A\n---\n"
        );
    }
}
