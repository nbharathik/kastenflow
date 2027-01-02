//! The words inside a block: wiki links as links to `page:`, the HTML a page may hold taken off, and then the inline Markdown of the slides.

use crate::markdown::inline_runs;
use crate::model::Run;

fn encode_target(target: &str) -> String {
    let mut out = String::with_capacity(target.len());
    for c in target.chars() {
        match c {
            ' ' => out.push_str("%20"),
            '(' => out.push_str("%28"),
            ')' => out.push_str("%29"),
            '%' => out.push_str("%25"),
            '#' => out.push_str("%23"),
            c if c.is_control() => {}
            c => out.push(c),
        }
    }
    out
}

/// The address of a link to a page of the host: `page:` and the page's path (spaces and the marks of Markdown written as
/// `%20` and the like), then `#` and the heading when it points at a section.
pub fn page_link(path: &str, section: Option<&str>) -> String {
    match section.map(str::trim).filter(|s| !s.is_empty()) {
        Some(heading) => format!(
            "page:{}#{}",
            encode_target(path.trim()),
            encode_target(heading)
        ),
        None => format!("page:{}", encode_target(path.trim())),
    }
}

const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// "Jan 9, 2027" for `2027-01-09`; nothing for what is no day.
fn day_words(text: &str) -> Option<String> {
    let parts: Vec<&str> = text.split('-').collect();
    let [year, month, day] = parts[..] else {
        return None;
    };
    let digits =
        |part: &str, long: usize| part.len() == long && part.bytes().all(|b| b.is_ascii_digit());
    if !digits(year, 4) || !digits(month, 2) || !digits(day, 2) {
        return None;
    }
    let name = MONTHS.get(month.parse::<usize>().ok()?.checked_sub(1)?)?;
    let day: u32 = day.parse().ok()?;
    (1..=31)
        .contains(&day)
        .then(|| format!("{name} {day}, {year}"))
}

/// `@2027-01-09` at `i`, a day named in the page: its words and where it ends. Not in an address or a longer word.
fn day_mark(c: &[char], i: usize) -> Option<(String, usize)> {
    if i > 0 && !c[i - 1].is_whitespace() && c[i - 1] != '(' {
        return None;
    }
    let end = i + 11;
    let text: String = c.get(i + 1..end)?.iter().collect();
    if c.get(end)
        .is_some_and(|&x| x.is_alphanumeric() || matches!(x, '_' | '/' | '-'))
    {
        return None;
    }
    Some((day_words(&text)?, end))
}

/// Files a page can show or point at; on a slide each reads as its name, not as its place in the vault.
const FILES: [&str; 5] = [".canvas", ".drawio", ".deck", ".pdf", ".md"];

/// What stands before the name of a live view in a link (`[[Trip#view:Board]]`), which is no heading then.
const VIEW: &str = "view:";

/// The live view a link names after its `#`, if it names one.
fn view_in(heading: &str) -> Option<&str> {
    let heading = heading.trim();
    let start = heading.get(..VIEW.len())?;
    let name = heading[VIEW.len()..].trim();
    (start.eq_ignore_ascii_case(VIEW) && !name.is_empty()).then_some(name)
}

/// What a link without words of its own reads as: a day in words, a file by its name, a page as `Page › Heading`.
fn target_words(target: &str) -> String {
    if let Some(day) = day_words(target) {
        return day;
    }
    let file = target.split('#').next().unwrap_or(target).trim();
    let name = file.rsplit('/').next().unwrap_or(file);
    let lower = name.to_ascii_lowercase();
    match FILES.iter().find(|end| lower.ends_with(*end)) {
        Some(end) if name.len() > end.len() => name[..name.len() - end.len()].to_owned(),
        _ => target
            .split('#')
            .map(|part| view_in(part).unwrap_or(part.trim()))
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join(" \u{203a} "),
    }
}

/// `[[Target]]`, `[[Target|words]]` or `[[Target#Heading]]` at `i`: the words, the target and where it ends.
fn wikilink(c: &[char], i: usize) -> Option<(String, String, usize)> {
    let mut j = i + 2;
    while j + 1 < c.len() {
        if c[j] == '[' && c[j + 1] == '[' {
            return None;
        }
        if c[j] == ']' && c[j + 1] == ']' {
            let inner: String = c[i + 2..j].iter().collect();
            if inner.trim().is_empty() {
                return None;
            }
            let (target, words) = match inner.split_once('|') {
                Some((target, words)) => (target.trim().to_owned(), words.trim().to_owned()),
                None => (inner.trim().to_owned(), target_words(inner.trim())),
            };
            let words = if words.is_empty() {
                target.clone()
            } else {
                words
            };
            return Some((words, target, j + 2));
        }
        j += 1;
    }
    None
}

/// The end of the HTML tag at `i` and whether it is a line break, for the few tags that are dropped: `span`, `mark`, `font`, `br`.
fn dropped_tag(c: &[char], i: usize) -> Option<(usize, bool)> {
    let close = c[i..].iter().position(|&x| x == '>')? + i;
    let inner: String = c[i + 1..close].iter().collect();
    let name: String = inner
        .trim_start_matches('/')
        .chars()
        .take_while(char::is_ascii_alphanumeric)
        .collect::<String>()
        .to_ascii_lowercase();
    match name.as_str() {
        "span" | "mark" | "font" | "sup" | "sub" => Some((close + 1, false)),
        "br" => Some((close + 1, true)),
        _ => None,
    }
}

/// A line of the page made ready for the inline reader: wiki links as links to `page:`, days in words, and the HTML a page may hold taken off.
fn prepare(text: &str) -> String {
    let c: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < c.len() {
        match c[i] {
            '`' => {
                let n = c[i..].iter().take_while(|&&x| x == '`').count();
                let mut j = i + n;
                let mut end = None;
                while j < c.len() {
                    let run = c[j..].iter().take_while(|&&x| x == '`').count();
                    if run == n {
                        end = Some(j + n);
                        break;
                    }
                    j += run.max(1);
                }
                let stop = end.unwrap_or(i + n);
                out.extend(&c[i..stop]);
                i = stop;
            }
            '!' if c.get(i + 1) == Some(&'[') && c.get(i + 2) == Some(&'[') => i += 1,
            '[' if c.get(i + 1) == Some(&'[') => {
                if let Some((words, target, end)) = wikilink(&c, i) {
                    let words: String = words.chars().filter(|&x| x != '[' && x != ']').collect();
                    let (page, heading) = match target.split_once('#') {
                        Some((page, heading)) => (page.trim(), Some(heading)),
                        None => (target.as_str(), None),
                    };
                    // A view has no place of its own, and what names no page is on the page the slide was made from.
                    let heading = heading.filter(|h| view_in(h).is_none());
                    if page.is_empty() {
                        out.push_str(&words);
                    } else {
                        out.push_str(&format!("[{words}]({})", page_link(page, heading)));
                    }
                    i = end;
                } else {
                    out.push('[');
                    i += 1;
                }
            }
            '@' => match day_mark(&c, i) {
                Some((words, end)) => {
                    out.push_str(&words);
                    i = end;
                }
                None => {
                    out.push('@');
                    i += 1;
                }
            },
            '<' => match dropped_tag(&c, i) {
                Some((end, line_break)) => {
                    if line_break {
                        out.push('\n');
                    }
                    i = end;
                }
                None => {
                    out.push('<');
                    i += 1;
                }
            },
            x => {
                out.push(x);
                i += 1;
            }
        }
    }
    out
}

/// The scheme of the host's links to a place that is no page of words: a PDF at a highlight, a board at a card.
const PLACE: &str = "kasten:";

/// The runs of a line of a page: its marks read, its wiki links made links, its stray HTML gone. A link to a place of the
/// host is `page:` and the place, as every link into the host is, so that a slide leads there too.
pub(super) fn runs(text: &str) -> Vec<Run> {
    let mut found = inline_runs(&prepare(text));
    for run in &mut found {
        if let Some(place) = run.link.as_deref().filter(|l| l.starts_with(PLACE)) {
            run.link = Some(page_link(place, None));
        }
    }
    found
}

/// The same for the links of some Markdown that stays Markdown.
pub(super) fn with_places(markdown: &str) -> String {
    let start = format!("]({PLACE}");
    let mut out = String::with_capacity(markdown.len());
    let mut rest = markdown;
    while let Some(at) = rest.find(&start) {
        let (before, from) = rest.split_at(at + 2);
        let Some(end) = from.find([')', ' ', '\n']) else {
            break;
        };
        out.push_str(before);
        out.push_str(&page_link(&from[..end], None));
        rest = &from[end..];
    }
    out + rest
}

/// The same, all of it bold.
pub(super) fn bold(text: &str) -> Vec<Run> {
    let mut found = runs(text);
    for run in &mut found {
        run.bold = true;
    }
    found
}
