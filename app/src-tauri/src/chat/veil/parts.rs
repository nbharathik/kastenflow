//! The pieces of a message that was sent: the attached parts of its context
//! block, and the pages the summary of an older part of a chat was made from.

use std::collections::HashSet;

use kasten_core::veil::Veil;

use super::chips::hides_file;
use super::leaves::pages;
use crate::chat::compact;
use crate::chat::model::Message;

/// What stands in the place of something sent before it was hidden.
pub(super) const GONE: &str =
    "(This was about a page that is now hidden from AI, so it was taken out of this chat.)";

/// The line of a summary that says which pages it was made from.
const DRAWN: &str = "Pages this summary draws on: ";

const OPEN: &str = "<context>\n";
const CLOSE: &str = "\n</context>";

/// One attached part: where it is in the text, its tag and what the tag says.
pub(super) struct Sent<'a> {
    at: usize,
    end: usize,
    kind: &'a str,
    attrs: Vec<(&'a str, String)>,
    body: &'a str,
}

/// The parts of a message's context block. Text inside a part cannot hold a
/// tag of the block (frames.rs), so a tag at the start of a line is one.
pub(super) fn parts(text: &str) -> Vec<Sent<'_>> {
    let mut out = Vec::new();
    if !text.starts_with(OPEN) {
        return out;
    }
    let end = text.find(CLOSE).map_or(text.len(), |at| at + 1);
    let mut at = OPEN.len();
    while at < end {
        let line_end = text[at..end].find('\n').map_or(end, |n| at + n);
        let line = &text[at..line_end];
        let kind = line
            .strip_prefix('<')
            .filter(|_| line.ends_with('>'))
            .map(|rest| &rest[..rest.find([' ', '>']).unwrap_or(rest.len())])
            .filter(|kind| !kind.is_empty() && !kind.starts_with('/'));
        if let Some(kind) = kind
            && let Some(close) = text[line_end..end].find(&format!("\n</{kind}>"))
        {
            let part_end = line_end + close + kind.len() + 4;
            out.push(Sent {
                at,
                end: part_end,
                kind,
                attrs: attrs(line),
                body: &text[line_end..line_end + close],
            });
            at = part_end;
        } else {
            at = line_end + 1;
        }
    }
    out
}

fn attrs(line: &str) -> Vec<(&str, String)> {
    let mut out = Vec::new();
    let mut rest = line;
    while let Some(at) = rest.find("=\"") {
        let key = rest[..at].rsplit(' ').next().unwrap_or_default();
        rest = &rest[at + 2..];
        let end = rest.find('"').unwrap_or(rest.len());
        out.push((key, rest[..end].replace("&lt;", "<").replace("&gt;", ">")));
        rest = rest.get(end + 1..).unwrap_or_default();
    }
    out
}

impl Sent<'_> {
    fn attr(&self, key: &str) -> Option<&str> {
        let found = self.attrs.iter().find(|(k, _)| *k == key);
        found.map(|(_, value)| value.as_str())
    }

    /// The pages and files it was read from.
    pub(super) fn sources(&self) -> Vec<String> {
        let mut out: Vec<String> = ["path", "deck", "doc"]
            .iter()
            .filter_map(|key| self.attr(key))
            .map(str::to_owned)
            .collect();
        if let (Some(doc), Some(file)) = (self.attr("doc"), self.attr("file")) {
            out.push(format!("{doc}/{file}"));
        }
        // A selection's place is `page:library/x.md`.
        if let Some(source) = self.attr("source") {
            let path = source.split_once(':').map_or(source, |(_, path)| path);
            out.push(path.to_owned());
        }
        if matches!(self.kind, "tag" | "search") {
            out.extend(self.body.lines().filter_map(listed).map(str::to_owned));
        }
        out
    }

    fn hidden(&self, veil: &Veil) -> bool {
        self.sources().iter().any(|path| hides_file(veil, path))
            || self.attr("title").is_some_and(|t| veil.hides_title(t))
            || self.kind == "selection" && self.attr("id").is_some_and(|id| veil.hides_id(id))
            || self.kind == "attachment"
                && self
                    .attr("name")
                    .is_some_and(|name| veil.names_hidden(name))
    }
}

/// The path in a line of a tag's or a search's list: `- “Title” (path) · …`.
fn listed(line: &str) -> Option<&str> {
    let line = line
        .strip_prefix("- “")
        .or_else(|| line.strip_prefix("## “"))?;
    let rest = &line[line.find("” (")? + "” (".len()..];
    let end = rest.find(") · ").or_else(|| rest.rfind(')'))?;
    Some(&rest[..end])
}

/// `text` without the parts about something hidden, when there are any.
pub(super) fn text_without(veil: &Veil, text: &str) -> Option<String> {
    let gone: Vec<(usize, usize)> = parts(text)
        .iter()
        .filter(|part| part.hidden(veil))
        .map(|part| (part.at, part.end))
        .collect();
    if gone.is_empty() {
        return None;
    }
    let mut out = String::with_capacity(text.len());
    let mut from = 0;
    for (at, end) in gone {
        out.push_str(&text[from..at]);
        out.push_str(GONE);
        from = end;
    }
    out.push_str(&text[from..]);
    Some(out)
}

/// A summary made from a page that is hidden now keeps nothing of its record.
pub(super) fn summary_without(veil: &Veil, text: &str) -> Option<String> {
    let drawn = text.lines().find_map(|line| line.strip_prefix(DRAWN))?;
    drawn
        .split("”, “")
        .map(|path| path.trim_matches(['“', '”']))
        .any(|path| hides_file(veil, path))
        .then(|| format!("{}\n\n{GONE}", compact::SUMMARY_HEAD))
}

/// The line that says which pages a summary of `messages` draws on.
pub(crate) fn pages_in(messages: &[Message]) -> Option<String> {
    let mut found: Vec<String> = Vec::new();
    for message in messages {
        match message {
            Message::User(text) | Message::UserImages { text, .. } => {
                for part in parts(text) {
                    found.extend(part.sources());
                }
                // A summary of a summary draws on the same pages.
                let before = text.lines().find_map(|line| line.strip_prefix(DRAWN));
                found.extend(before.into_iter().flat_map(|line| {
                    line.split("”, “")
                        .map(|path| path.trim_matches(['“', '”']).to_owned())
                }));
            }
            Message::Assistant(reply) => {
                for call in &reply.calls {
                    pages(&call.arguments, &mut found);
                }
            }
            Message::Results(results) => {
                for result in results {
                    pages(&result.content, &mut found);
                }
            }
        }
    }
    let mut seen = HashSet::new();
    found.retain(|path| {
        !path.trim().is_empty() && !path.contains('\n') && seen.insert(path.clone())
    });
    (!found.is_empty()).then(|| {
        let quoted: Vec<String> = found.iter().map(|path| format!("“{path}”")).collect();
        format!("{DRAWN}{}", quoted.join(", "))
    })
}
