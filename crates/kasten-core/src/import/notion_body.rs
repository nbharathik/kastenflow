//! A Notion page's text as Kasten keeps it: without the title heading
//! Notion writes first, a database row without the `Column: value` lines
//! that repeat its values, and callouts (`<aside>`) as `> [!note]` blocks.

use std::collections::HashSet;

use super::markdown::{link_path, percent_decode, without_title};
use super::notion_db::notion_moment;
use super::notion_read::{Database, Page};
use super::plan::{last_part, parent_folder};
use super::prose::map_prose;
use super::resolve::{Resolver, Target, rewrite_body};
use crate::frontmatter::split;

/// A page's body: without its title heading, callouts as KastenFlow's, days
/// as links, and links pointing where things went.
pub(crate) fn page_body(page: &Page, at: &str, title: &str, resolver: &Resolver) -> String {
    let Some(f) = &page.file else {
        return String::new();
    };
    let body = without_title(split(&page.text).body, &page.wanted);
    let body = map_prose(&callouts(&body), days);
    rewrite_body(&body, at, Some(title), f.folder(), resolver)
}

/// `@September 20, 2026 2:00 PM` as `[[2026-09-20]] 14:00`.
fn days(text: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(at) = rest.find('@') {
        out.push_str(&rest[..at]);
        rest = &rest[at + 1..];
        let glued = out.chars().next_back().is_some_and(char::is_alphanumeric);
        match notion_moment(rest).filter(|_| !glued) {
            Some((day, time, len)) => {
                out.push_str(&format!("[[{day}]]"));
                if let Some(time) = time {
                    out.push_str(&format!(" {time}"));
                }
                rest = &rest[len..];
            }
            None => out.push('@'),
        }
    }
    out + rest
}

/// The columns of a database whose every value is a file of the export.
pub(crate) fn file_values(db: &Database, resolver: &Resolver) -> HashSet<usize> {
    let folder = parent_folder(&db.dir);
    let is_file = |part: &str| matches!(resolver.markdown(part, folder), Some(Target::File(_)));
    (0..db.columns.len())
        .filter(|i| {
            let mut values = db
                .rows
                .iter()
                .filter_map(|row| row.get(i + 1))
                .flat_map(|value| value.split(','))
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .peekable();
            values.peek().is_some() && values.all(is_file)
        })
        .collect()
}

/// A row's files under their column's name, as a page shows them.
pub(crate) fn shown_files(column: &str, value: &str) -> String {
    let links: Vec<String> = value
        .split(',')
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .map(|part| {
            let path = percent_decode(part);
            let name = last_part(&path);
            let ext = name.rsplit_once('.').map_or("", |(_, ext)| ext);
            let picture = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"]
                .contains(&ext.to_lowercase().as_str());
            let bang = if picture { "!" } else { "" };
            format!("{bang}[{name}]({})", link_path(&path))
        })
        .collect();
    if links.is_empty() {
        String::new()
    } else {
        format!("**{column}:** {}\n\n", links.join(" "))
    }
}

/// A row's page repeats its values as `Column: value` lines under the title.
pub(crate) fn without_values(body: &str, headers: &[String]) -> String {
    let names: Vec<String> = headers
        .iter()
        .skip(1)
        .map(|h| h.trim().to_lowercase())
        .collect();
    if names.is_empty() {
        return body.to_owned();
    }
    let mut end = 0;
    for line in body.split_inclusive('\n') {
        let key = line.split_once(':').map(|(k, _)| k.trim().to_lowercase());
        if !key.is_some_and(|k| names.contains(&k)) {
            break;
        }
        end += line.len();
    }
    body[end..].trim_start_matches(['\n', '\r']).to_owned()
}

/// Notion's `<aside>` callouts as `> [!note]` blocks.
pub(crate) fn callouts(body: &str) -> String {
    let mut out = String::with_capacity(body.len());
    let mut inside: Option<Vec<String>> = None;
    let emit = |out: &mut String, lines: &[String]| {
        let start = lines
            .iter()
            .position(|l| !l.is_empty())
            .unwrap_or(lines.len());
        let end = lines
            .iter()
            .rposition(|l| !l.is_empty())
            .map_or(start, |i| i + 1);
        out.push_str("> [!note]\n");
        for line in &lines[start..end] {
            out.push_str(if line.is_empty() { ">\n" } else { "> " });
            if !line.is_empty() {
                out.push_str(line);
                out.push('\n');
            }
        }
    };
    for line in body.split_inclusive('\n') {
        let trimmed = line.trim();
        match inside.as_mut() {
            None if trimmed == "<aside>" => inside = Some(Vec::new()),
            None if trimmed.starts_with("<aside>") && trimmed.ends_with("</aside>") => {
                let inner = &trimmed["<aside>".len()..trimmed.len() - "</aside>".len()];
                emit(&mut out, &[inner.trim().to_owned()]);
            }
            None => out.push_str(line),
            Some(lines) if trimmed == "</aside>" => {
                emit(&mut out, lines);
                inside = None;
            }
            Some(lines) => lines.push(line.trim_end_matches(['\n', '\r']).trim_start().to_owned()),
        }
    }
    if let Some(lines) = inside {
        emit(&mut out, &lines);
    }
    out
}
