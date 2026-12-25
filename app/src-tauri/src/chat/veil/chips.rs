//! What a person attached, looked at before any of it is read: a page, a
//! passage, a slide or a file that is hidden from AI is not sent, and the
//! chat says which. Every kind of chip is looked at the same way (anything it
//! names), so a new kind is covered from its first day.

use kasten_core::Kasten;
use kasten_core::veil::Veil;

use super::NOT_SENT;
use crate::chat::ContextChip;
use crate::chat::context::{Part, quoted};

/// The tag a hidden thing leaves in the context block.
const TAG: &str = "hidden-from-ai";

/// Kinds whose `ref` is words to look for, not a page or a file. What they
/// find is read as an AI sees the vault.
const LOOKS_FOR: [&str; 2] = ["tag", "search"];

/// Why text that could be anybody's is not sent.
const NOWHERE: &str = "Some pages here are hidden from AI, and this text does not say which page it is from, so nothing was sent.";

/// Whether the file at `path` (a vault path) is hidden.
pub(crate) fn hides_file(veil: &Veil, path: &str) -> bool {
    let path = path.trim();
    !path.is_empty() && !veil.is_empty() && (veil.names_hidden(path) || veil.hides(path))
}

/// Whether `name` (a path, an id or a title) is that of something hidden.
pub(crate) fn hides_page(veil: &Veil, name: &str) -> bool {
    hides_file(veil, name) || veil.hides_title(name)
}

/// Whether anything `chip` names is hidden.
pub(crate) fn hides_chip(veil: &Veil, chip: &ContextChip) -> bool {
    if veil.is_empty() {
        return false;
    }
    if let Some(selection) = &chip.selection {
        let source = &selection.source;
        // A passage of nowhere cannot be known to be shown.
        if source.path.trim().is_empty()
            || hides_page(veil, &source.path)
            || source.id.as_deref().is_some_and(|id| veil.hides_id(id))
        {
            return true;
        }
    }
    if LOOKS_FOR.contains(&chip.kind.as_str()) {
        return false;
    }
    match chip.refs.split_first() {
        Some((first, more)) => {
            hides_page(veil, first) || more.iter().any(|name| veil.names_hidden(name))
        }
        None => false,
    }
}

/// What stands in the context block for something hidden: not its name.
pub(crate) fn not_sent_part() -> Part {
    Part {
        name: "something hidden from AI".to_owned(),
        open: format!("<{TAG}>"),
        body: NOT_SENT.to_owned(),
        close: format!("</{TAG}>"),
    }
}

/// Something attached that was not sent.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Withheld {
    /// Its name, for the person.
    pub name: String,
    /// Its path, or an attached file's name.
    pub at: String,
}

/// What in `chips` and `files` is hidden. Reads the vault.
pub(crate) fn withheld(kasten: &Kasten, chips: &[ContextChip], files: &[&str]) -> Vec<Withheld> {
    let veil = kasten.veil();
    if veil.is_empty() {
        return Vec::new();
    }
    let mut out = Vec::new();
    for chip in chips {
        if chip.kind == "cards" {
            let gone = chip.refs.iter().filter(|path| hides_page(&veil, path));
            out.extend(gone.map(|path| Withheld {
                name: title_of(kasten, path),
                at: path.clone(),
            }));
        } else if hides_chip(&veil, chip) {
            let at = match &chip.selection {
                Some(selection) => selection.source.path.as_str(),
                None => chip.refs.first().map_or("", String::as_str),
            };
            out.push(Withheld {
                name: match chip.label.trim() {
                    "" => title_of(kasten, at),
                    label => label.to_owned(),
                },
                at: at.to_owned(),
            });
        }
    }
    out.extend(
        files
            .iter()
            .filter(|name| veil.names_hidden(name))
            .map(|name| Withheld {
                name: (*name).to_owned(),
                at: (*name).to_owned(),
            }),
    );
    out.dedup();
    out
}

fn title_of(kasten: &Kasten, path: &str) -> String {
    kasten
        .read(path)
        .map_or_else(|_| path.to_owned(), |note| note.meta.title)
}

/// What the chat says about what was not sent.
pub(crate) fn told(withheld: &[Withheld]) -> Option<String> {
    let quoted: Vec<String> = withheld.iter().map(|one| quoted(&one.name)).collect();
    let (last, rest) = quoted.split_last()?;
    Some(if rest.is_empty() {
        format!("{last} is hidden from AI, so it was not sent.")
    } else {
        format!(
            "{} and {last} are hidden from AI, so they were not sent.",
            rest.join(", ")
        )
    })
}

/// Why text of the pages in `from` is not sent, when one of them is hidden.
pub(crate) fn refused(veil: &Veil, from: &[String]) -> Result<(), String> {
    if from.iter().any(|path| hides_page(veil, path)) {
        return Err(
            "This page is hidden from AI, so nothing was sent. You can show it to AI in the page's menu."
                .to_owned(),
        );
    }
    // A passage whose page the window does not know.
    if !veil.is_empty() && from.iter().any(|path| path.trim().is_empty()) {
        return Err(NOWHERE.to_owned());
    }
    Ok(())
}

/// `refused` for a request that carries text of a page (`text`): while
/// something is hidden, text that does not say where it is from stays here.
pub(crate) fn refuse_text(
    veil: &Veil,
    from: &[String],
    title: &str,
    text: &[&str],
) -> Result<(), String> {
    if veil.is_empty() {
        return Ok(());
    }
    refused(veil, from)?;
    let has_text = text.iter().any(|t| !t.trim().is_empty());
    let nowhere = from.iter().all(|path| path.trim().is_empty());
    if has_text && nowhere {
        return Err(if veil.hides_title(title) {
            "This page is hidden from AI, so nothing was sent. You can show it to AI in the page's menu."
        } else {
            NOWHERE
        }
        .to_owned());
    }
    Ok(())
}
