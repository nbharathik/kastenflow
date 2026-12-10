//! What a saved script reads: the `// @input` lines at the top of its code.

use serde_json::Map;

use super::ToolError;
use crate::model::{GeneratorInput, GeneratorInputKind};

/// The most inputs a script may declare, and the longest an input's name may be.
const MOST_INPUTS: usize = 16;
const MOST_INPUT_NAME: usize = 40;

fn invalid(message: impl Into<String>) -> ToolError {
    ToolError::new(message)
}

/// The first word of `text` and what follows it (without the spaces between); none when there is no word.
fn words(text: &str) -> Option<(&str, &str)> {
    let text = text.trim_start();
    if text.is_empty() {
        return None;
    }
    let end = text.find(char::is_whitespace).unwrap_or(text.len());
    Some((&text[..end], text[end..].trim_start()))
}

fn input_name_fine(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && name.len() <= MOST_INPUT_NAME
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// What a script reads, from its leading comment lines `// @input <name> asset <path>` and
/// `// @input <name> note <path>`: the script reads `inputs.<name>` as text. Lines of code end the list.
pub(super) fn inputs_of(code: &str) -> Result<Vec<GeneratorInput>, ToolError> {
    let mut out: Vec<GeneratorInput> = Vec::new();
    for (n, line) in code.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Some(comment) = line.strip_prefix("//") else {
            break;
        };
        let Some(spec) = comment.trim().strip_prefix("@input") else {
            continue;
        };
        let told = || {
            invalid(format!(
                "Line {}: an input is written `// @input <name> asset <path in assets/>` or `// @input <name> note <note path>`.",
                n + 1
            ))
        };
        // The path is the rest of the line, so a note or an asset with spaces in its name can be read.
        let (name, kind, value) = match words(spec) {
            Some((name, rest)) => match words(rest) {
                Some((kind, value)) if !value.trim().is_empty() => (name, kind, value.trim()),
                _ => return Err(told()),
            },
            None => return Err(told()),
        };
        let kind = match kind {
            "asset" => GeneratorInputKind::Asset,
            "note" => GeneratorInputKind::Note,
            _ => return Err(told()),
        };
        if !input_name_fine(name) {
            return Err(invalid(format!(
                "Line {}: `{name}` cannot name an input: letters, digits and _, starting with a letter.",
                n + 1
            )));
        }
        if out.iter().any(|i| i.name == name) {
            return Err(invalid(format!(
                "Line {}: two inputs are called `{name}`.",
                n + 1
            )));
        }
        if out.len() >= MOST_INPUTS {
            return Err(invalid(format!(
                "A script may have at most {MOST_INPUTS} inputs."
            )));
        }
        out.push(GeneratorInput {
            name: name.to_owned(),
            kind,
            value: value.to_owned(),
            extra: Map::new(),
        });
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::super::scripts::note_of;
    use super::*;

    #[test]
    fn inputs_are_read_from_the_leading_comment_lines_only() {
        let code = "// note: a table\n// @input rows asset assets/r.csv\n\n// @input page note notes/p.md\nreturn 1;\n// @input late asset assets/x.csv\n";
        let inputs = inputs_of(code).unwrap();
        let names: Vec<&str> = inputs.iter().map(|i| i.name.as_str()).collect();
        assert_eq!(names, ["rows", "page"]);
        assert_eq!(inputs[1].kind, GeneratorInputKind::Note);
        assert_eq!(note_of(code).as_deref(), Some("a table"));
        let bad = inputs_of("// @input x file a.csv\n").unwrap_err().message;
        assert!(bad.starts_with("Line 1:"), "{bad}");
        assert!(inputs_of("// @input a asset x\n// @input a note y\n").is_err());
        assert!(inputs_of("// @input 1a asset x\n").is_err());
    }

    #[test]
    fn an_input_path_may_have_spaces_in_it_and_runs_to_the_end_of_the_line() {
        let code = "// @input page note notes/Q3 Review.md  \n//   @input   rows   asset   assets/my rows.csv\nreturn 1;\n";
        let inputs = inputs_of(code).unwrap();
        assert_eq!(inputs[0].value, "notes/Q3 Review.md");
        assert_eq!(inputs[0].kind, GeneratorInputKind::Note);
        assert_eq!(inputs[1].name, "rows");
        assert_eq!(inputs[1].value, "assets/my rows.csv");
        // A line with no path, or no kind, still says which line is wrong.
        for bad in ["// @input a asset\n", "// @input a\n", "// @input\n"] {
            let told = inputs_of(bad).unwrap_err().message;
            assert!(told.starts_with("Line 1:"), "{bad:?}: {told}");
        }
    }
}
