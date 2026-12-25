//! HTML notes as Markdown: Evernote's own kind (ENML, with its checkboxes,
//! pictures and code blocks) and plain pages, as Apple Notes' exporters write.

use std::collections::HashSet;

use crate::clip::{Element, Node, Writer, parse};

/// Stands before every address within the export, so the writer, which keeps
/// only web addresses, keeps it; taken off again after.
const HERE: &str = "https://import.invalid/";
/// Marks that no text holds, for what the writer has no element for.
const OPEN: char = '\u{e000}';
const DONE: char = '\u{e001}';
const YELLOW: char = '\u{e002}';
const PLAIN: char = '\u{e003}';
const LINK: char = '\u{e004}';
const LINK_END: char = '\u{e005}';

/// The path in the export of the file with this MD5.
type FileByHash<'a> = &'a dyn Fn(&str) -> Option<String>;

/// The to-dos of a group by its id, each with whether it is done.
type TasksById<'a> = &'a dyn Fn(&str) -> Option<Vec<(bool, String)>>;

/// What a note's HTML names: its files by hash, its tasks, and the titles of
/// the other notes.
#[derive(Default)]
pub(crate) struct Around<'a> {
    pub file: Option<FileByHash<'a>>,
    pub tasks: Option<TasksById<'a>>,
    pub titles: Option<&'a HashSet<String>>,
}

/// A note as Markdown, and what was found on the way.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Shown {
    pub text: String,
    /// The hashes of the files it shows.
    pub files: Vec<String>,
    /// Those that are not in the export.
    pub missing: usize,
    /// Encrypted parts, which are left out.
    pub encrypted: usize,
}

fn element(name: &str, attrs: &[(&str, &str)], children: Vec<Node>) -> Element {
    Element {
        name: name.to_owned(),
        attrs: attrs
            .iter()
            .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
            .collect(),
        children,
    }
}

/// An address within the export, or one on the web as it is. `..` is hidden
/// from the writer, which would work it out against the made-up address.
fn local(address: &str) -> String {
    let scheme = address.split(':').next().unwrap_or("");
    let web = address.contains(':')
        && scheme.len() > 1
        && scheme.chars().all(|c| c.is_ascii_alphanumeric());
    if web || address.starts_with('#') || address.starts_with("//") {
        address.to_owned()
    } else {
        format!("{HERE}{}", address.replace("../", "%2E%2E/"))
    }
}

struct Reader<'a> {
    around: &'a Around<'a>,
    shown: Shown,
}

impl Reader<'_> {
    fn all(&mut self, nodes: Vec<Node>) -> Vec<Node> {
        let mut out = Vec::with_capacity(nodes.len());
        for node in nodes {
            match node {
                Node::Element(e) => out.extend(self.one(e)),
                text => out.push(text),
            }
        }
        out
    }

    /// An element as ones the writer knows.
    fn one(&mut self, mut e: Element) -> Vec<Node> {
        let style = e.attr("style").unwrap_or("").replace(' ', "");
        match e.name.as_str() {
            // Not closed the HTML way, these may have swallowed what follows.
            "en-todo" => {
                let mark = if e.attr("checked") == Some("true") {
                    DONE
                } else {
                    OPEN
                };
                let mut out = vec![Node::Text(mark.to_string())];
                out.extend(self.all(e.children));
                out
            }
            // A plain page's own box to tick.
            "input"
                if e.attr("type")
                    .is_some_and(|t| t.eq_ignore_ascii_case("checkbox")) =>
            {
                let done = e.attr("checked").is_some();
                vec![Node::Text((if done { DONE } else { OPEN }).to_string())]
            }
            "en-media" => {
                let hash = e.attr("hash").unwrap_or("").to_lowercase();
                let picture = e.attr("type").is_some_and(|t| t.starts_with("image/"));
                let file = self.around.file.and_then(|find| find(&hash));
                let mut out = Vec::new();
                match file {
                    Some(rel) => {
                        let at = format!("{HERE}{}", super::markdown::link_path(&rel));
                        let name = super::plan::last_part(&rel).to_owned();
                        self.shown.files.push(hash);
                        out.push(Node::Element(if picture {
                            element("img", &[("src", &at)], Vec::new())
                        } else {
                            element("a", &[("href", &at)], vec![Node::Text(name)])
                        }));
                    }
                    None => self.shown.missing += 1,
                }
                out.extend(self.all(e.children));
                out
            }
            "en-crypt" => {
                self.shown.encrypted += 1;
                Vec::new()
            }
            "head" | "title" => Vec::new(),
            // What holds the whole note: its parts are the page's blocks.
            "en-note" | "html" | "body" => self.all(e.children),
            "li" => {
                if let Some(at) = style.find("--en-checked:") {
                    let done = style[at..].starts_with("--en-checked:true");
                    let mark = if done { DONE } else { OPEN };
                    e.children.insert(0, Node::Text(mark.to_string()));
                }
                e.children = self.all(std::mem::take(&mut e.children));
                // Evernote keeps each item's words in a block of their own.
                e.children = unwrapped(std::mem::take(&mut e.children));
                vec![Node::Element(e)]
            }
            "div" if style.contains("--en-task-group:true") => {
                let id = style.split("--en-id:").nth(1).unwrap_or("");
                let id = id.split(';').next().unwrap_or("");
                let tasks = self.around.tasks.and_then(|find| find(id));
                let items = tasks.unwrap_or_default().into_iter().map(|(done, words)| {
                    let mark = if done { DONE } else { OPEN };
                    let words = Node::Text(format!("{mark}{words}"));
                    Node::Element(element("li", &[], vec![words]))
                });
                let mut out = vec![Node::Element(element("ul", &[], items.collect()))];
                out.extend(self.all(e.children));
                out
            }
            "div" if style.contains("-en-codeblock:true") => {
                let lines: Vec<String> = e
                    .children
                    .iter()
                    .filter_map(|n| match n {
                        Node::Element(line) => Some(line.text()),
                        Node::Text(text) if !text.trim().is_empty() => Some(text.clone()),
                        Node::Text(_) => None,
                    })
                    .collect();
                let code = Node::Text(lines.join("\n"));
                vec![Node::Element(element("pre", &[], vec![code]))]
            }
            "span" | "font" if style.contains("-en-highlight:") => {
                let mut out = vec![Node::Text(YELLOW.to_string())];
                out.extend(self.all(e.children));
                out.push(Node::Text(PLAIN.to_string()));
                out
            }
            "span" if style.contains("font-weight:bold") || style.contains("font-weight:700") => {
                let children = self.all(e.children);
                vec![Node::Element(element("strong", &[], children))]
            }
            "span" if style.contains("font-style:italic") => {
                let children = self.all(e.children);
                vec![Node::Element(element("em", &[], children))]
            }
            "a" => {
                let href = e.attr("href").unwrap_or("").to_owned();
                let words = e.text().trim().to_owned();
                let note = href.starts_with("evernote:") || href.contains("evernote.com/shard/");
                let known = |titles: &HashSet<String>| titles.contains(&words.to_lowercase());
                if note && self.around.titles.is_some_and(known) {
                    return vec![Node::Text(format!("{LINK}{words}{LINK_END}"))];
                }
                let children = self.all(e.children);
                vec![Node::Element(element(
                    "a",
                    &[("href", &local(&href))],
                    children,
                ))]
            }
            "img" => {
                let src = local(e.attr("src").unwrap_or(""));
                let alt = e.attr("alt").unwrap_or("").to_owned();
                let mut out = vec![Node::Element(element(
                    "img",
                    &[("src", &src), ("alt", &alt)],
                    Vec::new(),
                ))];
                out.extend(self.all(e.children));
                out
            }
            _ => {
                e.children = self.all(std::mem::take(&mut e.children));
                vec![Node::Element(e)]
            }
        }
    }
}

/// The nodes with plain `<div>`s taken off around them.
fn unwrapped(nodes: Vec<Node>) -> Vec<Node> {
    let mut out = Vec::new();
    for node in nodes {
        match node {
            Node::Element(e) if e.name == "div" || e.name == "p" => {
                if out.iter().any(|n| !matches!(n, Node::Text(t) if t.trim_matches([OPEN, DONE]).trim().is_empty()))
                {
                    out.push(Node::Element(element("br", &[], Vec::new())));
                }
                out.extend(unwrapped(e.children));
            }
            other => out.push(other),
        }
    }
    out
}

/// A note's HTML as Markdown.
pub(crate) fn markdown(html: &str, around: &Around) -> Shown {
    let mut reader = Reader {
        around,
        shown: Shown::default(),
    };
    let nodes = reader.all(parse(html).children);
    let writer = Writer {
        base: HERE,
        frame: false,
    };
    let mut out = String::new();
    let mut listed = false;
    for block in writer.blocks(&nodes) {
        let block = marked(&block);
        if block.trim().is_empty() {
            continue;
        }
        let list = block.starts_with("- ");
        if !out.is_empty() {
            out.push_str(if list && listed { "\n" } else { "\n\n" });
        }
        listed = list;
        out.push_str(&block);
    }
    if !out.is_empty() {
        out.push('\n');
    }
    reader.shown.text = out;
    reader.shown
}

/// A block with the marks as Markdown: a box at a line's start is a to-do.
fn marked(block: &str) -> String {
    let lines: Vec<String> = block
        .lines()
        .map(|line| {
            let words = line.trim_start();
            let lead = &line[..line.len() - words.len()];
            let (bullet, words) = match words.strip_prefix("- ") {
                Some(rest) => (true, rest.trim_start()),
                None => (false, words),
            };
            let line = match words
                .strip_prefix(OPEN)
                .map(|r| (r, "- [ ] "))
                .or_else(|| words.strip_prefix(DONE).map(|r| (r, "- [x] ")))
            {
                Some((rest, mark)) => format!("{lead}{mark}{}", rest.trim_start()),
                None if bullet => format!("{lead}- {words}"),
                None => line.to_owned(),
            };
            line.replace(OPEN, "☐ ").replace(DONE, "☑ ")
        })
        .collect();
    lines
        .join("\n")
        .replace(YELLOW, "<span style=\"background-color: yellow\">")
        .replace(PLAIN, "</span>")
        .replace(LINK, "[[")
        .replace(LINK_END, "]]")
        .replace(HERE, "")
}

/// A page of HTML from another notes app as Markdown.
pub(crate) fn html_markdown(html: &str) -> String {
    markdown(html, &Around::default()).text
}

#[cfg(test)]
#[path = "enml_tests.rs"]
mod tests;
