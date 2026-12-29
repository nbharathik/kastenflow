//! What a person chose for a slide, as the page keeps it: comments on lines of their own, which every other editor
//! hides. `<!-- look: steps -->` after a heading gives its slide another look; `<!-- say -->` and `<!-- show -->`
//! before a block say where it goes when the rule would put it elsewhere.

/// A comment of the page that means something for its slides.
#[derive(Clone, Debug, PartialEq)]
pub(super) enum Choice {
    /// The looks of the section's slides, one for each part it is split in; empty for the usual one.
    Look(Vec<String>),
    /// The next block is said, not shown.
    Say,
    /// The next block is on the slide.
    Show,
}

/// The choice a line makes, if it is one of the comments above.
pub(super) fn choice_of(line: &str) -> Option<Choice> {
    let inner = line.trim().strip_prefix("<!--")?.strip_suffix("-->")?;
    let words = inner.trim().to_ascii_lowercase();
    match words.as_str() {
        "say" => Some(Choice::Say),
        "show" => Some(Choice::Show),
        _ => {
            let looks = words.strip_prefix("look")?.trim_start().strip_prefix(':')?;
            Some(Choice::Look(
                looks
                    .split(',')
                    .map(|look| look.trim().to_owned())
                    .collect(),
            ))
        }
    }
}
