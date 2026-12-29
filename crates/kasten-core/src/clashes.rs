//! Two versions of one page, compared place by place and put together again:
//! the page as it is here, and the copy with what the other computer wrote.
//! Pure text in, text out; the engine finds the files and writes the result
//! (engine/clashes.rs).
//!
//! What both have alike is taken from the page here byte for byte, so a page
//! only changes where the other version is chosen.

mod fields;

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::frontmatter::{Front, join, key_blocks, set_key, split, yaml_ok};
use crate::ops::eol_of;

use fields::{Edit, Fields};

/// How a clash is settled.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ClashKind {
    /// Place by place.
    Text,
    /// One file or the other, or both (a board, a deck, a picture).
    File,
}

/// A file with a second version beside it that waits for a choice.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Clash {
    /// The other version.
    pub copy: String,
    /// The file as it is here.
    pub path: String,
    pub title: String,
    pub kind: ClashKind,
}

/// One stretch of a page, alike in both versions or not.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ClashPart {
    Same {
        text: String,
    },
    /// Lines that differ; either side may be empty.
    Lines {
        mine: String,
        theirs: String,
    },
    /// A property that differs; `both` when it can hold what both have.
    Field {
        name: String,
        mine: String,
        theirs: String,
        both: bool,
    },
}

/// A clash with all that differs. The hashes come back with the choices, so
/// that they are only used on the versions they were made for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClashView {
    #[serde(flatten)]
    pub clash: Clash,
    pub mine_hash: String,
    pub theirs_hash: String,
    /// Empty for a `File`.
    pub parts: Vec<ClashPart>,
}

/// Which version stands in one place.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ClashSide {
    Mine,
    Theirs,
    /// What is here first, then the other.
    Both,
}

/// What settling a clash did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settled {
    pub path: String,
    /// The entry that holds the choice, to take it back; none without a history.
    pub commit: Option<String>,
}

/// The id a note's text names, also when the rest of its frontmatter does
/// not read.
fn id_in(text: &str) -> Option<String> {
    let prefix = split(text).prefix;
    Front::text(&Front::read(prefix).id).or_else(|| {
        let blocks = key_blocks(prefix);
        let (_, line) = blocks.iter().find(|(key, _)| key == "id")?;
        let value = line.lines().next()?.split_once(':')?.1.trim();
        Some(value.trim_matches(['"', '\'']).to_owned()).filter(|id| !id.is_empty())
    })
}

/// The copy's `text` as the page it was made from (`original`, at `path`):
/// with that page's id, so that what points at it still does, and without the
/// words added to the title to tell the two apart.
pub(crate) fn as_the_original(text: &str, original: &str, path: &str) -> String {
    let parts = split(text);
    let front = Front::read(parts.prefix);
    let eol = eol_of(text);
    let mut prefix = parts.prefix.to_owned();
    if let (Some(id), Some(own)) = (id_in(original), Front::text(&front.id))
        && id != own
    {
        prefix = set_key(&prefix, "id", Some(&id), eol);
    }
    if let Some(title) = Front::text(&front.title)
        && let Some(plain) = crate::copies::title_before(&title)
    {
        // A page without a title of its own got one only to name the copy.
        let named = Front::text(&Front::read(split(original).prefix).title).is_some()
            || crate::note::meta_for(path, original, 0).title != plain;
        prefix = set_key(&prefix, "title", named.then_some(plain), eol);
    }
    if prefix == parts.prefix {
        return text.to_owned();
    }
    join(&prefix, parts.body, eol)
}

/// A line without its ending: a page saved with other line endings is not
/// another page.
fn bare(line: &str) -> &str {
    line.trim_end_matches(['\n', '\r'])
}

/// `text` with the line endings `eol`, when the versions differ in them.
fn with_eol(text: &str, eol: &str) -> String {
    text.split_inclusive('\n')
        .map(|line| match line.strip_suffix('\n') {
            Some(_) => format!("{}{eol}", bare(line)),
            None => line.to_owned(),
        })
        .collect()
}

/// Adds `text` on a line of its own: a last line without an ending gets one.
fn push_lines(out: &mut String, text: &str, eol: &str) {
    if !text.is_empty() && !out.is_empty() && !out.ends_with('\n') {
        out.push_str(eol);
    }
    out.push_str(text);
}

/// The stretches of two texts, alike and not, in order.
fn stretches(mine: &str, theirs: &str) -> Vec<ClashPart> {
    let (a, b): (Vec<&str>, Vec<&str>) = (
        mine.split_inclusive('\n').collect(),
        theirs.split_inclusive('\n').collect(),
    );
    let kept = crate::diff::kept_lines(
        &a.iter().map(|line| bare(line)).collect::<Vec<_>>(),
        &b.iter().map(|line| bare(line)).collect::<Vec<_>>(),
    );
    let mut out: Vec<ClashPart> = Vec::new();
    let differs = |out: &mut Vec<ClashPart>, mine: &[&str], theirs: &[&str]| {
        if !mine.is_empty() || !theirs.is_empty() {
            out.push(ClashPart::Lines {
                mine: mine.concat(),
                theirs: theirs.concat(),
            });
        }
    };
    let (mut ia, mut ib) = (0, 0);
    for (i, there) in kept.iter().enumerate() {
        let Some(j) = *there else { continue };
        differs(&mut out, &a[ia..i], &b[ib..j]);
        match out.last_mut() {
            Some(ClashPart::Same { text }) => text.push_str(a[i]),
            _ => out.push(ClashPart::Same {
                text: a[i].to_owned(),
            }),
        }
        (ia, ib) = (i + 1, j + 1);
    }
    differs(&mut out, &a[ia..], &b[ib..]);
    out
}

/// Two versions of a text, compared.
pub(crate) struct Compared {
    /// The frontmatter here, and what differs in it; none for a text that has
    /// none to read, which is compared as lines from its first one.
    front: Option<(String, Fields)>,
    body: Vec<ClashPart>,
    eol: &'static str,
}

impl Compared {
    /// Compares the page here with the other version, read as the page
    /// (`as_the_original`). `note` says whether it can have frontmatter.
    pub(crate) fn new(mine: &str, theirs: &str, note: bool) -> Compared {
        let eol = eol_of(mine);
        let same_endings = eol == eol_of(theirs);
        let theirs = if same_endings || !mine.contains('\n') {
            theirs.to_owned()
        } else {
            with_eol(theirs, eol)
        };
        let (m, t) = (split(mine), split(&theirs));
        // Frontmatter that does not read is shown as it is written, line by line.
        let fields = if note && yaml_ok(m.prefix) && yaml_ok(t.prefix) {
            Fields::between(m.prefix, t.prefix)
        } else {
            None
        };
        match fields {
            Some(fields) => Compared {
                front: Some((m.prefix.to_owned(), fields)),
                body: stretches(m.body, t.body),
                eol,
            },
            None => Compared {
                front: None,
                body: stretches(mine, &theirs),
                eol,
            },
        }
    }

    /// All there is to show: the properties that differ, then the text.
    pub(crate) fn parts(&self) -> Vec<ClashPart> {
        let fields = self.front.iter().flat_map(|(_, fields)| fields.parts());
        fields.chain(self.body.iter().cloned()).collect()
    }

    /// The page with one choice for each place that differs, in order.
    pub(crate) fn settled(&self, choices: &[ClashSide]) -> Result<String> {
        let places = self
            .parts()
            .iter()
            .filter(|part| !matches!(part, ClashPart::Same { .. }))
            .count();
        if places != choices.len() {
            return Err(Error::Invalid(format!(
                "Choose a version for each place that differs: there are {places}, and {} were chosen",
                choices.len()
            )));
        }
        let fields = self.front.as_ref().map_or(0, |(_, f)| f.count());
        let (of_fields, of_body) = choices.split_at(fields);
        let prefix = match &self.front {
            Some((prefix, fields)) => {
                let edits: Vec<Edit> = fields.edits(of_fields, self.eol)?;
                let now = fields::edited(prefix, edits, self.eol);
                crate::frontmatter::still_readable(prefix, &now)?;
                now
            }
            None => String::new(),
        };
        let mut body = String::new();
        let mut of_body = of_body.iter();
        for part in &self.body {
            match part {
                ClashPart::Same { text } => push_lines(&mut body, text, self.eol),
                ClashPart::Lines { mine, theirs } => {
                    let side = of_body.next().copied().unwrap_or(ClashSide::Mine);
                    if side != ClashSide::Theirs {
                        push_lines(&mut body, mine, self.eol);
                    }
                    if side != ClashSide::Mine {
                        push_lines(&mut body, theirs, self.eol);
                    }
                }
                ClashPart::Field { .. } => {}
            }
        }
        Ok(match self.front {
            Some(_) => join(&prefix, &body, self.eol),
            // The whole text, frontmatter that does not read included.
            None => body,
        })
    }
}

#[cfg(test)]
mod tests;
