//! A Logseq page's Markdown read as its tree of bullets, each with its
//! properties, its days and its to-do word taken off its text.

use super::outline_text::{Moment, When, property};

/// One bullet as Logseq keeps it.
#[derive(Debug, Clone, Default)]
pub(crate) struct Raw {
    pub lines: Vec<String>,
    pub props: Vec<(String, String)>,
    pub when: When,
    /// It had a clock log.
    pub logged: bool,
    pub children: Vec<Raw>,
}

impl Raw {
    pub fn prop(&self, key: &str) -> Option<&str> {
        self.props
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(key))
            .map(|(_, v)| v.as_str())
    }

    /// Whether anything is written in it, or under it.
    pub fn has_words(&self) -> bool {
        !self.props.is_empty()
            || self.lines.iter().any(|l| !l.trim().is_empty())
            || self.children.iter().any(Raw::has_words)
    }

    fn is_empty(&self) -> bool {
        self.lines.iter().all(|l| l.trim().is_empty()) && self.children.is_empty()
    }
}

/// How deep bullets nest; anything deeper stands beside its parent.
const DEEPEST: usize = 60;

fn width(line: &str) -> usize {
    line.chars()
        .take_while(|c| c.is_whitespace())
        .map(|c| if c == '\t' { 4 } else { 1 })
        .sum()
}

/// What follows a bullet's `- `, for a line that starts one.
fn bullet(line: &str) -> Option<&str> {
    let rest = line.trim_start().strip_prefix('-')?;
    if rest.trim().is_empty() {
        return Some("");
    }
    rest.strip_prefix([' ', '\t'])
}

/// A continuation line without the indent of the bullet it is in.
fn outdented(line: &str, indent: usize) -> &str {
    let mut left = indent + 2;
    let mut rest = line;
    while left > 0 {
        let Some(next) = rest.strip_prefix([' ', '\t']) else {
            break;
        };
        left = left.saturating_sub(if rest.starts_with('\t') { 4 } else { 1 });
        rest = next;
    }
    rest
}

fn fence(line: &str) -> Option<&'static str> {
    let line = line.trim_start();
    ["```", "~~~"].into_iter().find(|f| line.starts_with(f))
}

fn begins(line: &str) -> bool {
    line.trim_start().to_uppercase().starts_with("#+BEGIN_")
}

fn ends(line: &str) -> bool {
    line.trim_start().to_uppercase().starts_with("#+END_")
}

/// The page's own properties (above its first bullet), and its bullets.
pub(crate) fn read(body: &str) -> (Vec<(String, String)>, Vec<Raw>) {
    // The open bullets, outermost first, each with its indent; what is
    // written outside any bullet is one too.
    let mut stack: Vec<(usize, Raw)> = Vec::new();
    let mut tops: Vec<Raw> = Vec::new();
    let mut code: Option<&'static str> = None;
    let mut org = false;
    let mut blank = true;
    let mut outside = true;
    for line in body.lines() {
        let line = line.trim_end_matches('\r');
        let indent = width(line);
        let inside = code.is_some() || org;
        let text = match bullet(line).filter(|_| !inside) {
            Some(text) => {
                close(&mut stack, &mut tops, indent);
                stack.push((indent, Raw::default()));
                outside = false;
                text
            }
            None => {
                // Text at the margin after a blank line, or a heading there,
                // belongs to no bullet.
                let margin = indent == 0 && !line.trim().is_empty() && !inside;
                if stack.is_empty() || (margin && (line.starts_with('#') || (blank && !outside))) {
                    close(&mut stack, &mut tops, 0);
                    stack.push((0, Raw::default()));
                    outside = true;
                }
                if outside {
                    line
                } else {
                    outdented(line, stack.last().map_or(0, |(i, _)| *i))
                }
            }
        };
        if let Some((_, raw)) = stack.last_mut() {
            raw.lines.push(text.to_owned());
        }
        blank = line.trim().is_empty();
        match code {
            Some(open) if text.trim_start().starts_with(open) => code = None,
            Some(_) => {}
            None => {
                org = (org || begins(text)) && !ends(text);
                // A code span of three backticks on one line opens nothing.
                code = fence(text).filter(|f| !org && !text.trim_start()[3..].contains(f));
            }
        }
    }
    close(&mut stack, &mut tops, 0);
    for raw in &mut tops {
        take_apart(raw);
    }
    let own = tops
        .first()
        .is_some_and(|raw| raw.is_empty() && !raw.props.is_empty() && raw.prop("id").is_none());
    let props = if own {
        tops.remove(0).props
    } else {
        Vec::new()
    };
    (props, tops)
}

/// Ends every open bullet at `indent` or deeper.
fn close(stack: &mut Vec<(usize, Raw)>, tops: &mut Vec<Raw>, indent: usize) {
    while stack
        .last()
        .is_some_and(|(open, _)| *open >= indent || stack.len() >= DEEPEST)
    {
        let Some((_, done)) = stack.pop() else {
            return;
        };
        match stack.last_mut() {
            Some((_, parent)) => parent.children.push(done),
            None => tops.push(done),
        }
    }
}

/// Moves a bullet's properties, days and clock log off its lines.
fn take_apart(raw: &mut Raw) {
    let mut kept: Vec<String> = Vec::new();
    let (mut code, mut org, mut log) = (false, false, false);
    for line in std::mem::take(&mut raw.lines) {
        let trimmed = line.trim();
        if code || org {
            code ^= code && fence(trimmed).is_some();
            org &= !ends(trimmed);
            kept.push(line);
            continue;
        }
        if log {
            log = trimmed != ":END:";
            continue;
        }
        if trimmed == ":LOGBOOK:" {
            (log, raw.logged) = (true, true);
        } else if let Some((key, value)) = property(trimmed) {
            raw.props.push((key.to_owned(), value.to_owned()));
        } else if !planned(trimmed, &mut raw.when) {
            code = fence(trimmed).is_some_and(|f| !trimmed[3..].contains(f));
            org = begins(trimmed);
            kept.push(line);
        }
    }
    while kept.last().is_some_and(|l| l.trim().is_empty()) {
        kept.pop();
    }
    while kept.first().is_some_and(|l| l.trim().is_empty()) {
        kept.remove(0);
    }
    raw.lines = kept;
    for child in &mut raw.children {
        take_apart(child);
    }
}

/// `SCHEDULED: <2026-10-02 Fri 14:30 .+1w>`, kept in `when`.
fn planned(line: &str, when: &mut When) -> bool {
    let (slot, rest) = if let Some(rest) = line.strip_prefix("SCHEDULED:") {
        (&mut when.scheduled, rest)
    } else if let Some(rest) = line.strip_prefix("DEADLINE:") {
        (&mut when.deadline, rest)
    } else {
        return false;
    };
    let inner = rest.trim();
    let Some(inner) = inner.strip_prefix('<').and_then(|r| r.strip_suffix('>')) else {
        return false;
    };
    let mut parts = inner.split_whitespace();
    let Some(day) = parts
        .next()
        .and_then(|d| super::days::parse_day("YYYY-MM-DD", d))
    else {
        return false;
    };
    let mut moment = Moment {
        day,
        ..Moment::default()
    };
    for part in parts {
        let clock = part.split_once(':').is_some_and(|(h, m)| {
            (1..=2).contains(&h.len())
                && m.len() == 2
                && part.replace(':', "").parse::<u32>().is_ok()
        });
        if clock {
            moment.time = Some(part.to_owned());
        } else if part.contains('+') {
            moment.repeat = repeat(part);
        }
    }
    *slot = Some(moment);
    true
}

/// `.+2w` as "repeats every 2 weeks".
fn repeat(part: &str) -> Option<String> {
    let step = part.trim_start_matches(['.', '+']);
    let unit = match step.chars().last()? {
        'h' => "hour",
        'd' => "day",
        'w' => "week",
        'm' => "month",
        'y' => "year",
        _ => return None,
    };
    let count: u32 = step[..step.len() - 1].parse().ok()?;
    Some(if count == 1 {
        format!("repeats every {unit}")
    } else {
        format!("repeats every {count} {unit}s")
    })
}

/// Org-mode blocks (`#+BEGIN_QUOTE` … `#+END_QUOTE`) as quotes, callouts and
/// code, and how many of them were queries.
pub(crate) fn org_blocks(text: &str) -> (String, usize) {
    if !text.contains("#+") {
        return (text.to_owned(), 0);
    }
    let mut out: Vec<String> = Vec::new();
    let mut queries = 0;
    let mut open: Option<&'static str> = None;
    for line in text.lines() {
        let trimmed = line.trim();
        if let Some(kind) = open {
            if ends(trimmed) {
                if kind == "code" {
                    out.push("```".to_owned());
                }
                open = None;
            } else if kind == "code" {
                out.push(line.to_owned());
            } else {
                out.push(format!("> {line}").trim_end().to_owned());
            }
            continue;
        }
        if !begins(trimmed) {
            out.push(line.to_owned());
            continue;
        }
        let rest = &trimmed["#+BEGIN_".len()..];
        let (name, given) = rest.split_once(' ').unwrap_or((rest, ""));
        let name = name.to_uppercase();
        let kind = match name.as_str() {
            "SRC" | "EXAMPLE" | "QUERY" | "EXPORT" | "COMMENT" => "code",
            _ => "quote",
        };
        match name.as_str() {
            "QUERY" => {
                queries += 1;
                out.push("```clojure".to_owned());
            }
            "SRC" | "EXPORT" => out.push(format!("```{}", given.trim())),
            "EXAMPLE" => out.push("```".to_owned()),
            "COMMENT" => out.push("```comment".to_owned()),
            "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION" => {
                out.push(format!("> [!{}]", name.to_lowercase()));
            }
            "PINNED" => out.push("> [!important]".to_owned()),
            _ => {}
        }
        open = Some(kind);
    }
    if open == Some("code") {
        out.push("```".to_owned());
    }
    (out.join("\n"), queries)
}

#[cfg(test)]
#[path = "logseq_text_tests.rs"]
mod tests;
