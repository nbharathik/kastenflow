//! The patches `deck_script` kind `edit` applies to a saved script: the text a `find` names (it must occur once) or a
//! range of `lines` (from 1), replaced. Every line number in one call means the script as it was read, so edits that
//! change the number of lines do not move the ones after them; two ranges that share a line are refused. A script with
//! Windows line ends is matched as if it had `\n` (which is how every answer shows it) and keeps its line ends.

use serde_json::Value;

use super::ToolError;

/// The most patches one call may carry.
pub(super) const MOST_EDITS: usize = 20;

fn invalid(message: impl Into<String>) -> ToolError {
    ToolError::new(message)
}

/// A range of lines (1-based, both ends included) and what replaces it, with the edit's number for its errors.
struct Lines {
    n: usize,
    from: usize,
    to: usize,
    label: String,
    replace: Vec<String>,
}

/// Applies `edits` to `text`: the line ranges first (all against `text` as it is, bottom-up), then the `find` patches in
/// order. Nothing is applied unless every patch is.
pub(super) fn apply(text: &str, edits: &[Value]) -> Result<String, ToolError> {
    let crlf = text.contains("\r\n");
    let plain = text.replace("\r\n", "\n");
    let lines: Vec<&str> = plain
        .strip_suffix('\n')
        .unwrap_or(&plain)
        .split('\n')
        .collect();

    let mut ranges: Vec<Lines> = Vec::new();
    let mut finds: Vec<(usize, String, String)> = Vec::new();
    for (i, edit) in edits.iter().enumerate() {
        let n = i + 1;
        let replace = edit
            .get("replace")
            .and_then(Value::as_str)
            .ok_or_else(|| invalid(format!("Edit {n} needs `replace`: the new text.")))?
            .replace("\r\n", "\n");
        if let Some(find) = edit.get("find").and_then(Value::as_str) {
            if find.is_empty() {
                return Err(invalid(format!("Edit {n}: `find` is empty.")));
            }
            finds.push((n, find.replace("\r\n", "\n"), replace));
        } else {
            ranges.push(range_of(edit, n, replace, lines.len())?);
        }
    }

    ranges.sort_by_key(|r| r.from);
    for pair in ranges.windows(2) {
        if pair[1].from <= pair[0].to {
            return Err(invalid(format!(
                "Edit {}: lines {} share a line with Edit {}'s lines {}. Line numbers all mean the script as read; give each line once.",
                pair[1].n, pair[1].label, pair[0].n, pair[0].label
            )));
        }
    }
    let mut out: Vec<String> = lines.iter().map(|l| (*l).to_owned()).collect();
    for r in ranges.into_iter().rev() {
        out.splice(r.from - 1..r.to, r.replace);
    }
    let mut result = out.join("\n");
    if plain.ends_with('\n') {
        result.push('\n');
    }

    for (n, find, replace) in finds {
        result = match result.matches(find.as_str()).count() {
            0 => {
                return Err(invalid(format!(
                    "Edit {n}: `find` is not in the script. read shows it with line numbers."
                )));
            }
            1 => result.replacen(find.as_str(), &replace, 1),
            many => {
                return Err(invalid(format!(
                    "Edit {n}: `find` occurs {many} times; include more of the lines around it so it occurs once."
                )));
            }
        };
    }
    Ok(if crlf {
        result.replace('\n', "\r\n")
    } else {
        result
    })
}

/// The `lines` of one edit, checked against a script of `count` lines.
fn range_of(edit: &Value, n: usize, replace: String, count: usize) -> Result<Lines, ToolError> {
    let Some(label) = edit.get("lines").map(|v| match v {
        Value::String(s) => s.clone(),
        other => other.to_string(),
    }) else {
        return Err(invalid(format!(
            "Edit {n} needs `find` (text that occurs once) or `lines` (such as \"5-8\")."
        )));
    };
    let (from, to) = match label.split_once('-') {
        Some((a, b)) => (a.trim().parse::<usize>(), b.trim().parse::<usize>()),
        None => (label.trim().parse::<usize>(), label.trim().parse::<usize>()),
    };
    let (Ok(from), Ok(to)) = (from, to) else {
        return Err(invalid(format!(
            "Edit {n}: `lines` is a line or a range such as \"5-8\"."
        )));
    };
    if from < 1 || to < from || to > count {
        return Err(invalid(format!(
            "Edit {n}: lines {label} are not in the script, which has {count} lines."
        )));
    }
    let replacement = if replace.is_empty() {
        Vec::new()
    } else {
        replace
            .strip_suffix('\n')
            .unwrap_or(&replace)
            .split('\n')
            .map(str::to_owned)
            .collect()
    };
    Ok(Lines {
        n,
        from,
        to,
        label,
        replace: replacement,
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn one(text: &str, edit: Value) -> Result<String, ToolError> {
        apply(text, &[edit])
    }

    #[test]
    fn a_patch_replaces_a_text_that_occurs_once_or_a_range_of_lines() {
        let text = "a\nb\nc\nd\n";
        let by_text = one(text, json!({ "find": "b\nc", "replace": "X" })).unwrap();
        assert_eq!(by_text, "a\nX\nd\n");
        let by_lines = one(text, json!({ "lines": "2-3", "replace": "X\nY\n" })).unwrap();
        assert_eq!(by_lines, "a\nX\nY\nd\n");
        let single = one(text, json!({ "lines": 4, "replace": "Z" })).unwrap();
        assert_eq!(single, "a\nb\nc\nZ\n");
        let cut = one(text, json!({ "lines": "1-2", "replace": "" })).unwrap();
        assert_eq!(cut, "c\nd\n");
        assert!(one("a\na\n", json!({ "find": "a", "replace": "b" })).is_err());
        assert!(one(text, json!({ "find": "zz", "replace": "b" })).is_err());
        assert!(one(text, json!({ "lines": "3-9", "replace": "b" })).is_err());
        assert!(one(text, json!({ "lines": "0-1", "replace": "b" })).is_err());
        assert!(one(text, json!({ "find": "a" })).is_err());
        assert!(one(text, json!({ "replace": "a" })).is_err());
    }

    #[test]
    fn windows_line_ends_are_matched_as_new_lines_and_kept() {
        let text = "a\r\nb\r\nc\r\n";
        let out = one(text, json!({ "find": "a\nb", "replace": "X\nY" })).unwrap();
        assert_eq!(out, "X\r\nY\r\nc\r\n");
        let out = one(text, json!({ "find": "a\r\nb", "replace": "Z" })).unwrap();
        assert_eq!(out, "Z\r\nc\r\n");
        let out = one(text, json!({ "lines": "2", "replace": "M\nN" })).unwrap();
        assert_eq!(out, "a\r\nM\r\nN\r\nc\r\n");
        // A script with plain line ends stays so.
        assert_eq!(
            one("a\nb\n", json!({ "find": "a", "replace": "x" })).unwrap(),
            "x\nb\n"
        );
    }

    #[test]
    fn ranges_in_one_call_mean_the_script_as_read_and_may_not_overlap() {
        let text = "1\n2\n3\n4\n5\n";
        let both = apply(
            text,
            &[
                json!({ "lines": "1", "replace": "a\nb\nc" }),
                json!({ "lines": "4-5", "replace": "E" }),
                json!({ "lines": "3", "replace": "" }),
            ],
        )
        .unwrap();
        assert_eq!(both, "a\nb\nc\n2\nE\n");
        let told = apply(
            text,
            &[
                json!({ "lines": "2-3", "replace": "x" }),
                json!({ "lines": "3-4", "replace": "y" }),
            ],
        )
        .unwrap_err()
        .message;
        assert!(
            told.starts_with("Edit 2:") && told.contains("Edit 1"),
            "{told}"
        );
        // A `find` patch runs after the ranges, on what they left.
        let mixed = apply(
            text,
            &[
                json!({ "find": "X", "replace": "Y" }),
                json!({ "lines": "1", "replace": "X" }),
            ],
        )
        .unwrap();
        assert_eq!(mixed, "Y\n2\n3\n4\n5\n");
    }
}
