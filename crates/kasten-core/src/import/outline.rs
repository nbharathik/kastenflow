//! An outline of bullets as a page that reads as text. The rule, for what
//! stands on a page or under one of its headings:
//!
//! - a heading is a heading, and what was under it follows it;
//! - an outermost bullet is a paragraph, with what was under it as a list
//!   of bullets below, nested as it was;
//! - a plain list (two or more short bullets with nothing under them), and
//!   one with to-dos or numbered items in it, stays a list.
//!
//! Nothing is left out: every bullet's words are on the page, in order.

/// One bullet, its text in Markdown already.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Block {
    /// May run over several lines, with a code block or a table in it.
    pub text: String,
    /// An item of a numbered list.
    pub numbered: bool,
    pub children: Vec<Block>,
}

impl Block {
    fn todo(&self) -> bool {
        self.text.starts_with("[ ] ") || self.text.starts_with("[x] ")
    }

    /// Whether it starts with something a list item cannot start with well.
    fn stands_alone(&self) -> bool {
        starts_block(self.text.lines().next().unwrap_or(""))
    }
}

/// The longest bullet of a list that is kept as one.
const SHORT: usize = 90;

/// `### Words` as its level and words.
pub(crate) fn heading(text: &str) -> Option<(usize, &str)> {
    let level = text.bytes().take_while(|&b| b == b'#').count();
    let words = text.get(level..)?.strip_prefix(' ')?.trim();
    ((1..=6).contains(&level) && !words.is_empty()).then_some((level, words))
}

fn is_fence(line: &str) -> bool {
    line.starts_with("```") || line.starts_with("~~~") || line.trim() == "$$"
}

/// A code block, a table, a quote, a callout or a rule.
fn starts_block(line: &str) -> bool {
    is_fence(line) || line.starts_with('>') || line.starts_with('|') || line == "---"
}

/// Whether a line runs on from the one before it: prose, not a list item or a block.
fn runs_on(line: &str) -> bool {
    let line = line.trim_start();
    let marker = line.split_once(' ').map_or("", |(marker, _)| marker);
    let numbered = marker
        .strip_suffix(['.', ')'])
        .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
    !line.is_empty()
        && !starts_block(line)
        && heading(line).is_none()
        && !matches!(marker, "-" | "*" | "+")
        && !numbered
}

/// A bullet's text with its line breaks kept: the outliners show each line
/// on its own, Markdown would run them together.
fn with_breaks(text: &str) -> String {
    let lines: Vec<&str> = text.lines().collect();
    let mut out = String::new();
    let mut code = false;
    for (i, line) in lines.iter().enumerate() {
        let fence = is_fence(line);
        let was_code = code;
        code ^= fence;
        out.push_str(line);
        let Some(next) = lines.get(i + 1) else {
            break;
        };
        let prose = !was_code && !fence;
        if prose && runs_on(line) && runs_on(next) {
            out.push('\\');
        } else if prose && runs_on(line) && next.starts_with('|') {
            // A table needs a line of its own before it.
            out.push('\n');
        }
        out.push('\n');
    }
    out
}

/// What the page's rendering had to change, to tell.
#[derive(Debug, Default)]
pub(crate) struct Reshaped {
    /// Bullets that are paragraphs now.
    pub paragraphs: usize,
    /// Headings that stood inside a list and are bold now.
    pub bold: usize,
}

/// The blocks as Markdown.
pub(crate) fn render(blocks: &[Block], reshaped: &mut Reshaped) -> String {
    let mut parts: Vec<String> = Vec::new();
    group(blocks, &mut parts, reshaped);
    let mut out = parts.join("\n\n");
    if !out.is_empty() {
        out.push('\n');
    }
    out
}

/// Appends the parts of one group, apart by blank lines.
fn group(blocks: &[Block], parts: &mut Vec<String>, reshaped: &mut Reshaped) {
    let mut run: Vec<&Block> = Vec::new();
    for block in blocks {
        if heading(block.text.lines().next().unwrap_or("")).is_some() {
            flush(&run, parts, reshaped);
            run.clear();
            let (first, rest) = block.text.split_once('\n').unwrap_or((&block.text, ""));
            parts.push(first.trim_end().to_owned());
            if !rest.trim().is_empty() {
                parts.push(with_breaks(rest.trim_matches('\n')));
            }
            group(&block.children, parts, reshaped);
        } else {
            run.push(block);
        }
    }
    flush(&run, parts, reshaped);
}

fn flush(run: &[&Block], parts: &mut Vec<String>, reshaped: &mut Reshaped) {
    if run.is_empty() {
        return;
    }
    let short = |b: &&Block| {
        b.children.is_empty()
            && !b.text.contains('\n')
            && !b.stands_alone()
            && b.text.chars().count() <= SHORT
    };
    let marked = run.iter().any(|b| b.todo() || b.numbered);
    if marked || (run.len() > 1 && run.iter().all(short)) {
        parts.push(list(run.iter().copied(), "", reshaped));
        return;
    }
    for block in run {
        if !block.text.trim().is_empty() {
            reshaped.paragraphs += 1;
            parts.push(with_breaks(&block.text));
        }
        if !block.children.is_empty() {
            parts.push(list(block.children.iter(), "", reshaped));
        }
    }
}

/// The blocks as a list, each item's children nested under it.
fn list<'a>(
    blocks: impl Iterator<Item = &'a Block>,
    indent: &str,
    reshaped: &mut Reshaped,
) -> String {
    let mut lines: Vec<String> = Vec::new();
    let mut n = 0;
    // A blank line sets a block of its own apart from the items around it.
    let mut apart = false;
    for block in blocks {
        if block.text.trim().is_empty() {
            // An empty bullet only held what is under it.
            if !block.children.is_empty() {
                lines.push(list(block.children.iter(), indent, reshaped));
            }
            continue;
        }
        if block.stands_alone() {
            if !lines.is_empty() {
                lines.push(String::new());
            }
            lines.push(indented(&with_breaks(&block.text), indent));
            if !block.children.is_empty() {
                lines.push(String::new());
                lines.push(list(block.children.iter(), indent, reshaped));
            }
            apart = true;
            continue;
        }
        if apart {
            lines.push(String::new());
            apart = false;
        }
        n = if block.numbered { n + 1 } else { 0 };
        let marker = if block.numbered {
            format!("{n}. ")
        } else {
            "- ".to_owned()
        };
        let text = match heading(block.text.lines().next().unwrap_or("")) {
            Some((_, words)) => {
                reshaped.bold += 1;
                let rest = block.text.split_once('\n').map_or("", |(_, rest)| rest);
                let bold = if words.starts_with("**") {
                    words.to_owned()
                } else {
                    format!("**{words}**")
                };
                format!("{bold}\n{rest}").trim_end().to_owned()
            }
            None => block.text.clone(),
        };
        let deeper = format!("{indent}{}", " ".repeat(marker.len()));
        let text = indented(&with_breaks(&text), &deeper);
        lines.push(format!("{indent}{marker}{}", text.trim_start()));
        if !block.children.is_empty() {
            let under = list(block.children.iter(), &deeper, reshaped);
            let blank = block.children.iter().find(|c| !c.text.trim().is_empty());
            if blank.is_some_and(Block::stands_alone) {
                lines.push(String::new());
            }
            lines.push(under);
        }
    }
    lines.join("\n")
}

fn indented(text: &str, indent: &str) -> String {
    text.lines()
        .map(|line| {
            if line.is_empty() {
                String::new()
            } else {
                format!("{indent}{line}")
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg(test)]
#[path = "outline_tests.rs"]
mod tests;
