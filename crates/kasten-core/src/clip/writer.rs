//! A page's article as Markdown: blocks apart by a blank line, inline
//! content gathered into paragraphs, lists nested, links and images made
//! absolute against the page's address.

use std::cell::Cell;

use super::escape::{BREAK, EDGE, code_block, code_span, line, paragraph, target, text as words};
use super::html::{Element, Node};
use super::one_line;

/// Elements that are never an article's text.
const SKIP: [&str; 10] = [
    "nav", "aside", "form", "button", "select", "input", "dialog", "menu", "object", "canvas",
];
/// Page furniture, left out when there is no article or main part.
const FRAME: [&str; 2] = ["header", "footer"];

/// How deep lists and quotes go; past this they go on at the same level. Each
/// level is written again before every line in it.
const DEEPEST: usize = 20;

pub(crate) struct Writer<'a> {
    base: &'a str,
    /// Leave out headers and footers: the page has no article.
    frame: bool,
    /// How many bytes may still be written.
    room: Cell<usize>,
    /// Something did not fit, and nothing after it is written.
    full: Cell<bool>,
    /// How many quotes are around what is written now.
    quotes: Cell<usize>,
    /// And how many lists.
    lists: Cell<usize>,
}

/// Kept as blocks of their own inside a list's item.
const IN_ITEM: [&str; 6] = ["ul", "ol", "pre", "blockquote", "table", "figure"];

/// Where the parts of a list's item go.
struct Item {
    /// What stands before the item, and before what is in it.
    indent: String,
    deeper: String,
    /// How long the start of the line was before the item's own marker.
    before: usize,
    /// The last part was a block: a blank line comes after it.
    after_block: bool,
}

fn holds(e: &Element, wanted: &dyn Fn(&str) -> bool) -> bool {
    e.find(&|inside| wanted(&inside.name)).is_some()
}

fn is_block(name: &str) -> bool {
    matches!(
        name,
        "p" | "div"
            | "section"
            | "article"
            | "main"
            | "header"
            | "footer"
            | "h1"
            | "h2"
            | "h3"
            | "h4"
            | "h5"
            | "h6"
            | "ul"
            | "ol"
            | "li"
            | "blockquote"
            | "pre"
            | "table"
            | "figure"
            | "figcaption"
            | "hr"
            | "dl"
            | "dt"
            | "dd"
            | "details"
            | "summary"
            | "center"
            | "address"
    )
}

impl<'a> Writer<'a> {
    /// A writer of `most` bytes at most.
    pub fn new(base: &'a str, frame: bool, most: usize) -> Self {
        Writer {
            base,
            frame,
            room: Cell::new(most),
            full: Cell::new(false),
            quotes: Cell::new(0),
            lists: Cell::new(0),
        }
    }

    /// Whether something was left out for want of room.
    pub fn is_full(&self) -> bool {
        self.full.get()
    }

    /// Takes the room for `size` bytes on `lines` lines, or says there is none.
    fn takes(&self, size: usize, lines: usize) -> bool {
        // Each line stands behind the marks of its quotes.
        let size = size + 2 + 2 * self.quotes.get() * (lines + 1);
        match self.room.get().checked_sub(size) {
            Some(left) if !self.full.get() => self.room.set(left),
            _ => self.full.set(true),
        }
        !self.full.get()
    }

    fn fits(&self, text: &str) -> bool {
        self.takes(text.len(), text.split('\n').count())
    }

    fn skipped(&self, e: &Element) -> bool {
        SKIP.contains(&e.name.as_str())
            || (self.frame && FRAME.contains(&e.name.as_str()))
            || e.attr("hidden").is_some()
            || e.attr("aria-hidden") == Some("true")
    }

    /// The blocks of a run of nodes, inline content gathered into paragraphs.
    pub fn blocks(&self, nodes: &[Node]) -> Vec<String> {
        let mut out = Vec::new();
        let mut run: Vec<&Node> = Vec::new();
        let flush = |run: &mut Vec<&Node>, out: &mut Vec<String>| {
            out.extend(self.kept(self.paragraph(run)));
            run.clear();
        };
        for node in nodes {
            if self.is_full() {
                return out;
            }
            match node {
                Node::Element(e) if self.skipped(e) => {}
                Node::Element(e) if is_block(&e.name) => {
                    flush(&mut run, &mut out);
                    out.extend(self.block(e));
                }
                // An element of the site's own around whole paragraphs.
                Node::Element(e) if e.name != "a" && holds(e, &is_block) => {
                    flush(&mut run, &mut out);
                    out.extend(self.blocks(&e.children));
                }
                other => run.push(other),
            }
        }
        flush(&mut run, &mut out);
        out
    }

    /// `text` as a block, unless it is empty or there is no room for it.
    fn kept(&self, text: String) -> Vec<String> {
        if text.is_empty() || !self.fits(&text) {
            return Vec::new();
        }
        vec![text]
    }

    fn block(&self, e: &Element) -> Vec<String> {
        match e.name.as_str() {
            h if h.len() == 2 && h.starts_with('h') && h.as_bytes()[1].is_ascii_digit() => {
                let text = self.one_line(&e.children);
                if text.is_empty() {
                    return Vec::new();
                }
                let level = usize::from(h.as_bytes()[1] - b'0');
                self.kept(format!("{} {text}", "#".repeat(level)))
            }
            "ul" | "ol" => {
                let mut lines = Vec::new();
                self.list(e, "", &mut String::new(), &mut lines);
                if lines.is_empty() {
                    Vec::new()
                } else {
                    vec![lines.join("\n")]
                }
            }
            "blockquote" if self.quotes.get() < DEEPEST => {
                self.quotes.set(self.quotes.get() + 1);
                let inner = self.blocks(&e.children).join("\n\n");
                self.quotes.set(self.quotes.get() - 1);
                if inner.is_empty() {
                    return Vec::new();
                }
                vec![
                    inner
                        .lines()
                        .map(|l| {
                            if l.is_empty() {
                                ">".to_owned()
                            } else {
                                format!("> {l}")
                            }
                        })
                        .collect::<Vec<_>>()
                        .join("\n"),
                ]
            }
            "pre" => {
                let code = e.text();
                let code = code.strip_prefix('\n').unwrap_or(&code).trim_end();
                let lang = e
                    .find(&|c| c.name == "code")
                    .and_then(|c| c.attr("class"))
                    .and_then(|class| {
                        class
                            .split_whitespace()
                            .find_map(|c| c.strip_prefix("language-"))
                    })
                    .unwrap_or("");
                self.kept(code_block(code, lang))
            }
            "hr" => self.kept("---".to_owned()),
            "table" => self.table(e),
            "figcaption" => self.wrapped(e, "*"),
            "dt" => self.wrapped(e, "**"),
            _ => self.blocks(&e.children),
        }
    }

    /// The words of `e` as a paragraph between two marks.
    fn wrapped(&self, e: &Element, mark: &str) -> Vec<String> {
        let text = tidy(&self.inline(&e.children));
        if text.is_empty() {
            return Vec::new();
        }
        self.kept(paragraph(&format!("{mark}{text}{mark}")))
    }

    /// Inline content as a paragraph.
    fn paragraph(&self, nodes: &[&Node]) -> String {
        paragraph(&tidy(&self.inline_nodes(nodes)))
    }

    /// Inline content on one line, for a heading or a table's cell.
    fn one_line(&self, nodes: &[Node]) -> String {
        line(&one_line(&tidy(&self.inline(nodes))))
    }

    /// Writes what the item of a list holds: its text, and the lists, code and
    /// tables in it, however many elements are around them. `lead` is what the
    /// next line starts with while the item has none yet.
    fn item(&self, nodes: &[Node], at: &mut Item, lead: &mut String, out: &mut Vec<String>) {
        let mut run: Vec<&Node> = Vec::new();
        for node in nodes {
            match node {
                Node::Element(e) if self.skipped(e) => {}
                Node::Element(e) if matches!(e.name.as_str(), "ul" | "ol") => {
                    self.words_in_item(&mut run, at, lead, out);
                    self.list_in_item(e, at, lead, out);
                }
                Node::Element(e) if IN_ITEM.contains(&e.name.as_str()) => {
                    self.words_in_item(&mut run, at, lead, out);
                    for block in self.block(e) {
                        self.part(&block, true, at, lead, out);
                    }
                }
                Node::Element(e) if e.name != "a" && holds(e, &|name| IN_ITEM.contains(&name)) => {
                    self.words_in_item(&mut run, at, lead, out);
                    self.item(&e.children, at, lead, out);
                }
                other => run.push(other),
            }
        }
        self.words_in_item(&mut run, at, lead, out);
    }

    fn words_in_item(
        &self,
        run: &mut Vec<&Node>,
        at: &mut Item,
        lead: &mut String,
        out: &mut Vec<String>,
    ) {
        let text = self.paragraph(run);
        run.clear();
        if !text.is_empty() {
            self.part(&text, false, at, lead, out);
        }
    }

    /// Adds the text or the block `text` to an item, when there is room.
    fn part(
        &self,
        text: &str,
        is_block: bool,
        at: &mut Item,
        lead: &mut String,
        out: &mut Vec<String>,
    ) {
        let deeper = &at.deeper;
        let breaks = text.matches('\n').count();
        // A block took the room for itself already.
        let size = if is_block { 0 } else { text.len() };
        if !self.takes(size + lead.len() + deeper.len() * (breaks + 1), breaks + 2) {
            return;
        }
        if lead.is_empty() {
            // Without a line between, the words beside code, a quote or a table would belong to it.
            if is_block || at.after_block {
                out.push(String::new());
            }
            lead.push_str(deeper);
        }
        let text = text.replace('\n', &format!("\n{deeper}"));
        out.push(format!("{}{text}", std::mem::take(lead)));
        at.after_block = is_block;
    }

    fn list_in_item(
        &self,
        list: &Element,
        at: &mut Item,
        lead: &mut String,
        out: &mut Vec<String>,
    ) {
        let apart = lead.is_empty() && at.after_block;
        if apart {
            out.push(String::new());
        }
        let had = out.len();
        if self.lists.get() < DEEPEST {
            self.list(list, &at.deeper, lead, out);
        } else {
            // Its items go on as items of the list it is in.
            lead.truncate(at.before);
            self.list(list, &at.indent, lead, out);
        }
        if out.len() > had {
            at.after_block = false;
        } else if apart {
            out.pop();
        }
    }

    /// The lines of a list, each item on one with its nested lists indented
    /// under it, added to `out`. `lead` is what the next line starts with when
    /// it already starts an item: a list can be the first thing in one.
    fn list(&self, list: &Element, indent: &str, lead: &mut String, out: &mut Vec<String>) {
        let ordered = list.name == "ol";
        // Markdown counts from 0 up to nine digits.
        let first = list
            .attr("start")
            .and_then(|start| start.trim().parse::<u32>().ok())
            .filter(|start| *start < 100_000_000)
            .unwrap_or(1);
        let items = list.children.iter().filter_map(|c| match c {
            Node::Element(e) if e.name == "li" => Some(e),
            _ => None,
        });
        self.lists.set(self.lists.get() + 1);
        for (n, item) in (first..).zip(items) {
            if self.is_full() {
                break;
            }
            let marker = if ordered {
                format!("{n}. ")
            } else {
                "- ".to_owned()
            };
            let mut at = Item {
                indent: indent.to_owned(),
                deeper: format!("{indent}{}", " ".repeat(marker.len())),
                before: lead.len(),
                after_block: false,
            };
            if lead.is_empty() {
                lead.push_str(indent);
            }
            lead.push_str(&marker);
            self.item(&item.children, &mut at, lead, out);
            // An item with nothing in it is left out.
            lead.truncate(at.before);
        }
        self.lists.set(self.lists.get() - 1);
    }

    /// The rows of a table, not those of a table in one of its cells.
    fn rows(table: &Element) -> Vec<&Element> {
        let mut rows = Vec::new();
        for child in &table.children {
            if let Node::Element(e) = child {
                match e.name.as_str() {
                    "tr" => rows.push(e),
                    "thead" | "tbody" | "tfoot" => {
                        rows.extend(e.children.iter().filter_map(|c| match c {
                            Node::Element(r) if r.name == "tr" => Some(r),
                            _ => None,
                        }));
                    }
                    _ => {}
                }
            }
        }
        rows
    }

    fn table(&self, table: &Element) -> Vec<String> {
        let rows: Vec<Vec<&Element>> = Self::rows(table)
            .into_iter()
            .map(|row| {
                row.children
                    .iter()
                    .filter_map(|c| match c {
                        Node::Element(e) if matches!(e.name.as_str(), "td" | "th") => Some(e),
                        _ => None,
                    })
                    .collect()
            })
            .collect();
        // Older pages are laid out with tables: what is in those is the page.
        let layout = table.attr("role") == Some("presentation")
            || rows
                .iter()
                .flatten()
                .any(|cell| holds(cell, &|name| name == "table"));
        if layout {
            return rows
                .iter()
                .flatten()
                .flat_map(|cell| self.blocks(&cell.children))
                .collect();
        }
        let mut lines: Vec<Vec<String>> = Vec::new();
        for row in &rows {
            let mut line = Vec::new();
            for cell in row {
                // A cell over several columns keeps those after it in their own.
                let wide = cell
                    .attr("colspan")
                    .and_then(|n| n.trim().parse::<usize>().ok());
                let text = in_cell(&self.one_line(&cell.children));
                if !self.takes(text.len() + 3 * wide.unwrap_or(1).clamp(1, 50), 0) {
                    return Vec::new();
                }
                line.push(text);
                line.resize(
                    line.len() + wide.unwrap_or(1).clamp(1, 50) - 1,
                    String::new(),
                );
            }
            if !line.is_empty() {
                lines.push(line);
            }
        }
        let caption = table.children.iter().find_map(|c| match c {
            Node::Element(e) if e.name == "caption" => Some(self.wrapped(e, "*")),
            _ => None,
        });
        let mut out = caption.unwrap_or_default();
        let Some(width) = lines.iter().map(Vec::len).max() else {
            return out;
        };
        let line = |cells: &[String]| {
            let mut all: Vec<&str> = cells.iter().map(String::as_str).collect();
            all.resize(width, "");
            format!("| {} |", all.join(" | "))
        };
        // Short rows are filled up: asked before they are written.
        let fits = |r: &[String]| self.takes(3 * (width - r.len()), 1);
        if !fits(&lines[0]) || !self.takes(6 * width, 1) {
            return out;
        }
        let mut text = vec![line(&lines[0]), format!("|{}", " --- |".repeat(width))];
        text.extend(lines[1..].iter().take_while(|r| fits(r)).map(|r| line(r)));
        out.push(text.join("\n"));
        out
    }

    fn inline(&self, nodes: &[Node]) -> String {
        self.inline_nodes(&nodes.iter().collect::<Vec<_>>())
    }

    fn inline_nodes(&self, nodes: &[&Node]) -> String {
        let mut out = String::new();
        for node in nodes {
            match node {
                Node::Text(text) => {
                    out.push_str(&words(&text.replace(|c: char| c.is_whitespace(), " ")));
                }
                Node::Element(e) if self.skipped(e) => {}
                Node::Element(e) => {
                    let part = self.inline_element(e);
                    // The backticks of two pieces of code side by side would run together.
                    if out.ends_with('`') && part.starts_with('`') {
                        out.push(' ');
                    }
                    out.push_str(&part);
                }
            }
        }
        out
    }

    fn inline_element(&self, e: &Element) -> String {
        let inner = || self.inline(&e.children);
        let wrap = |mark: &str| {
            let text = inner();
            let blank = |c: char| c.is_whitespace() || matches!(c, BREAK | EDGE);
            let trimmed = text.trim_matches(blank);
            if trimmed.is_empty() {
                text
            } else {
                let lead = &text[..text.len() - text.trim_start_matches(blank).len()];
                let tail = &text[text.trim_end_matches(blank).len()..];
                format!("{lead}{mark}{trimmed}{mark}{tail}")
            }
        };
        match e.name.as_str() {
            "br" => BREAK.to_string(),
            "strong" | "b" => wrap("**"),
            "em" | "i" => wrap("*"),
            "del" | "s" | "strike" => wrap("~~"),
            "code" | "kbd" => code_span(&e.text()),
            "img" => {
                // A picture that loads late has a stand-in (`data:`) in its `src`.
                let Some(src) = ["src", "data-src"]
                    .iter()
                    .filter_map(|name| e.attr(name).map(str::trim))
                    .filter(|s| !s.is_empty())
                    .find_map(|s| target(self.base, s))
                else {
                    return String::new();
                };
                format!(
                    "![{}]({src})",
                    words(&one_line(e.attr("alt").unwrap_or("")))
                )
            }
            "a" => {
                let inner = inner();
                let text = tidy(&inner);
                let href = e.attr("href").unwrap_or("").trim();
                // One that starts with a link of its own would open with `[[`.
                if href.is_empty()
                    || href.starts_with('#')
                    || text.is_empty()
                    || text.starts_with('[')
                {
                    return inner;
                }
                match target(self.base, href) {
                    Some(to) => format!("[{text}]({to})"),
                    None => inner,
                }
            }
            name if is_block(name) || name == "tr" => format!("{EDGE}{}{EDGE}", inner()),
            "td" | "th" => format!("{} ", inner()),
            _ => inner(),
        }
    }
}

/// Spaces tidied: one between words, none around line breaks or at the ends.
fn tidy(text: &str) -> String {
    let text = text
        .split(EDGE)
        .filter(|part| !part.trim().is_empty())
        .collect::<Vec<_>>()
        .join(&BREAK.to_string());
    let lines: Vec<String> = text.split(BREAK).map(one_line).collect();
    let joined = lines.join("  \n");
    joined
        .trim_matches(|c: char| c.is_whitespace() && c != '\n')
        .trim_end_matches("  \n")
        .to_owned()
}

/// `text` for a table's cell. A `|` takes a backslash of its own, also after
/// one that code holds, or it would end the cell.
fn in_cell(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut slashes = 0;
    for c in text.chars() {
        if c == '|' {
            out.push_str(if slashes % 2 == 1 { "\\\\" } else { "\\" });
        }
        slashes = if c == '\\' { slashes + 1 } else { 0 };
        out.push(c);
    }
    out
}
