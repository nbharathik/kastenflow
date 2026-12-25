//! A page's article as Markdown: blocks apart by a blank line, inline
//! content gathered into paragraphs, lists nested, links and images made
//! absolute against the page's address.

use super::escape::{code_block, code_span, plain, target};
use super::html::{Element, Node};
use super::one_line;

/// Elements that are never an article's text.
const SKIP: [&str; 10] = [
    "nav", "aside", "form", "button", "select", "input", "dialog", "menu", "object", "canvas",
];
/// Page furniture, left out when there is no article or main part.
const FRAME: [&str; 2] = ["header", "footer"];

pub(crate) struct Writer<'a> {
    pub base: &'a str,
    /// Leave out headers and footers: the page has no article.
    pub frame: bool,
}

/// Placeholder for a line break inside a paragraph, until spaces are tidied.
const BREAK: char = '\u{1}';
/// The edge of a paragraph or another block where only inline text fits, as in
/// a table's cell: its words must not run into those beside it. One break, or
/// none at the start and the end.
const EDGE: char = '\u{2}';

/// Kept as blocks of their own inside a list's item.
const IN_ITEM: [&str; 6] = ["ul", "ol", "pre", "blockquote", "table", "figure"];

/// What an item of a list holds, in order.
enum Part {
    Text(String),
    List(String),
    Block(String),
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

impl Writer<'_> {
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
            let text = tidy(&self.inline_nodes(run));
            if !text.is_empty() {
                out.push(text);
            }
            run.clear();
        };
        for node in nodes {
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

    fn block(&self, e: &Element) -> Vec<String> {
        match e.name.as_str() {
            h if h.len() == 2 && h.starts_with('h') && h.as_bytes()[1].is_ascii_digit() => {
                let text = tidy(&self.inline(&e.children)).replace(['\n', BREAK], " ");
                if text.is_empty() {
                    return Vec::new();
                }
                vec![format!(
                    "{} {text}",
                    "#".repeat(usize::from(h.as_bytes()[1] - b'0'))
                )]
            }
            "ul" | "ol" => {
                let list = self.list(e, "");
                if list.is_empty() {
                    Vec::new()
                } else {
                    vec![list]
                }
            }
            "blockquote" => {
                let inner = self.blocks(&e.children).join("\n\n");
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
                vec![code_block(code, lang)]
            }
            "hr" => vec!["---".to_owned()],
            "table" => self.table(e),
            "figcaption" => {
                let text = tidy(&self.inline(&e.children));
                if text.is_empty() {
                    Vec::new()
                } else {
                    vec![format!("*{text}*")]
                }
            }
            "dt" => {
                let text = tidy(&self.inline(&e.children));
                if text.is_empty() {
                    Vec::new()
                } else {
                    vec![format!("**{text}**")]
                }
            }
            _ => self.blocks(&e.children),
        }
    }

    /// What the item of a list holds: its text, and the lists, code and tables
    /// in it, however many elements are around them.
    fn item(&self, nodes: &[Node], deeper: &str) -> Vec<Part> {
        let mut parts = Vec::new();
        let mut run: Vec<&Node> = Vec::new();
        let flush = |run: &mut Vec<&Node>, parts: &mut Vec<Part>| {
            let text = tidy(&self.inline_nodes(run));
            if !text.is_empty() {
                parts.push(Part::Text(text));
            }
            run.clear();
        };
        for node in nodes {
            match node {
                Node::Element(e) if self.skipped(e) => {}
                Node::Element(e) if matches!(e.name.as_str(), "ul" | "ol") => {
                    flush(&mut run, &mut parts);
                    let list = self.list(e, deeper);
                    if !list.is_empty() {
                        parts.push(Part::List(list.trim_start().to_owned()));
                    }
                }
                Node::Element(e) if IN_ITEM.contains(&e.name.as_str()) => {
                    flush(&mut run, &mut parts);
                    parts.extend(self.block(e).into_iter().map(Part::Block));
                }
                Node::Element(e) if e.name != "a" && holds(e, &|name| IN_ITEM.contains(&name)) => {
                    flush(&mut run, &mut parts);
                    parts.extend(self.item(&e.children, deeper));
                }
                other => run.push(other),
            }
        }
        flush(&mut run, &mut parts);
        parts
    }

    /// A list, its items one per line, nested lists indented under them.
    fn list(&self, list: &Element, indent: &str) -> String {
        let ordered = list.name == "ol";
        let mut lines: Vec<String> = Vec::new();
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
        for (n, item) in (first..).zip(items) {
            let marker = if ordered {
                format!("{n}. ")
            } else {
                "- ".to_owned()
            };
            let deeper = format!("{indent}{}", " ".repeat(marker.len()));
            let under = |text: &str| text.replace('\n', &format!("\n{deeper}"));
            let mut after_block = false;
            for (at, part) in self.item(&item.children, &deeper).into_iter().enumerate() {
                let is_block = matches!(part, Part::Block(_));
                let text = match &part {
                    // Its lines are indented already.
                    Part::List(list) => list.clone(),
                    Part::Text(text) | Part::Block(text) => under(text),
                };
                if at == 0 {
                    lines.push(format!("{indent}{marker}{text}"));
                } else {
                    // Without a line between, the words beside code, a quote or a table would belong to it.
                    if is_block || after_block {
                        lines.push(String::new());
                    }
                    lines.push(format!("{deeper}{text}"));
                }
                after_block = is_block;
            }
        }
        lines.join("\n")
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
                let text = tidy(&self.inline(&cell.children));
                line.push(one_line(&text).replace('|', "\\|"));
                // A cell over several columns keeps those after it in their own.
                let wide = cell
                    .attr("colspan")
                    .and_then(|n| n.trim().parse::<usize>().ok());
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
            Node::Element(e) if e.name == "caption" => Some(tidy(&self.inline(&e.children))),
            _ => None,
        });
        let mut out: Vec<String> = caption
            .filter(|text| !text.is_empty())
            .map(|text| format!("*{text}*"))
            .into_iter()
            .collect();
        let Some(width) = lines.iter().map(Vec::len).max() else {
            return out;
        };
        let line = |cells: &[String]| {
            let mut all: Vec<&str> = cells.iter().map(String::as_str).collect();
            all.resize(width, "");
            format!("| {} |", all.join(" | "))
        };
        let mut text = vec![line(&lines[0]), format!("|{}", " --- |".repeat(width))];
        text.extend(lines[1..].iter().map(|r| line(r)));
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
                    out.push_str(&plain(&text.replace(|c: char| c.is_whitespace(), " ")));
                }
                Node::Element(e) if self.skipped(e) => {}
                Node::Element(e) => out.push_str(&self.inline_element(e)),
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
            "code" | "kbd" => code_span(&one_line(&e.text())),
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
                    plain(&one_line(e.attr("alt").unwrap_or("")))
                )
            }
            "a" => {
                let text = tidy(&inner());
                let href = e.attr("href").unwrap_or("").trim();
                if href.is_empty() || href.starts_with('#') || text.is_empty() {
                    return inner();
                }
                match target(self.base, href) {
                    Some(to) => format!("[{text}]({to})"),
                    None => inner(),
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
