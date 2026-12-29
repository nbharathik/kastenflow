//! `.codex/config.toml`: KastenFlow's settings stand in a part of their own
//! at the top. A value the person gave the same settings is kept in a comment
//! where it stood, and counts again when the part is taken out.

use toml_edit::Document;

use super::block::{Block, bom, line_break, without_break};
use super::rules::CODEX;

const BLOCK: Block = Block {
    begin: "# kastenflow:begin",
    end: "# kastenflow:end",
    body: CODEX,
};
const KEPT: &str = "# kept by kastenflow: ";
const OURS: [&str; 2] = ["sandbox_mode", "approval_policy"];

pub(super) fn is_in(text: &str) -> bool {
    BLOCK.is_in(bom(text).1)
}

fn reads(text: &str) -> bool {
    Document::parse(text).is_ok()
}

/// `text` with the person's own values of `OURS` in comments; None when it does not read.
fn set_aside(text: &str) -> Option<String> {
    let parsed = Document::parse(text).ok()?;
    let mut spans = Vec::new();
    for name in OURS {
        if let Some((key, item)) = parsed.as_table().get_key_value(name) {
            spans.push(key.span()?.start..item.span()?.end);
        }
    }
    let mut out = String::new();
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        let end = at + line.len();
        if spans.iter().any(|span| span.start < end && span.end > at) {
            out.push_str(KEPT);
        }
        out.push_str(line);
        at = end;
    }
    Some(out)
}

/// The settings with KastenFlow's; None when the file does not read as TOML.
pub(super) fn with(text: &str) -> Option<String> {
    if !text.is_empty() && !reads(bom(text).1) {
        return None;
    }
    let plain = without(text);
    let (mark, theirs) = bom(&plain);
    let theirs = set_aside(theirs)?;
    let eol = line_break(text);
    let block = BLOCK.text(eol);
    let gap = if theirs.is_empty() { "" } else { eol };
    let all = format!("{block}{eol}{gap}{theirs}");
    reads(&all).then(|| format!("{mark}{all}"))
}

/// The person's settings as they were.
pub(super) fn without(text: &str) -> String {
    let (mark, inner) = bom(text);
    if !BLOCK.is_in(inner) {
        return text.to_owned();
    }
    let block = BLOCK.text(line_break(inner));
    let theirs = match inner.strip_prefix(&block) {
        // As it was written: the part, and one blank line when something follows.
        Some(rest) => {
            let rest = skip_break(rest);
            skip_break(rest).to_owned()
        }
        None => BLOCK.without(inner),
    };
    let back: String = theirs
        .split_inclusive('\n')
        .map(|line| line.strip_prefix(KEPT).unwrap_or(line))
        .collect();
    // The person may have set the same thing anew: then the old value stays a comment.
    let theirs = if reads(&back) { back } else { theirs };
    format!("{mark}{theirs}")
}

fn skip_break(text: &str) -> &str {
    let line = text.split_inclusive('\n').next().unwrap_or_default();
    if line.ends_with('\n') && without_break(line).is_empty() {
        &text[line.len()..]
    } else {
        text
    }
}

/// The settings for a copy of the vault the agent may write in. For safe mode.
pub(super) fn for_copy(text: &str) -> String {
    text.replacen(
        "sandbox_mode = \"read-only\"",
        "sandbox_mode = \"workspace-write\"",
        1,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_persons_settings_come_back_byte_for_byte() {
        for text in [
            "",
            "model = \"x\"\n",
            "\n\n# mine\nmodel = \"x\"",
            "# why\nsandbox_mode = \"workspace-write\" # because\n\n[tui]\ntheme = 'a'\n",
            "approval_policy = { granular = { rules = true } }\r\nmodel = \"x\"\r\n",
            "sandbox_mode = \"\"\"\nread-only\"\"\"\napproval_policy=\"never\"",
            "\u{feff}[sandbox_workspace_write]\nnetwork_access = true\n",
        ] {
            let with = with(text).unwrap_or_else(|| panic!("reads: {text:?}"));
            let parsed = Document::parse(bom(&with).1).unwrap();
            assert_eq!(parsed["sandbox_mode"].as_str(), Some("read-only"));
            assert_eq!(parsed["approval_policy"].as_str(), Some("on-request"));
            assert_eq!(super::with(&with).as_deref(), Some(with.as_str()));
            assert_eq!(without(&with), text);
        }
        assert_eq!(with("model = "), None);
    }

    #[test]
    fn a_value_changed_inside_the_part_is_the_persons() {
        let changed = with("model = \"x\"\n")
            .unwrap()
            .replace("\"read-only\"", "\"workspace-write\"");
        let again = with(&changed).unwrap();
        assert!(again.contains(&format!("{KEPT}sandbox_mode = \"workspace-write\"")));
        assert!(
            without(&again)
                .lines()
                .any(|line| line == "sandbox_mode = \"workspace-write\"")
        );
    }
}
