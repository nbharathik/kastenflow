//! A Notion database's rows and their pages. The CSV has the rows, the folder
//! beside it a page for each, which repeats the row's values as `Column: value`
//! lines under its title. Rows with the same title are told apart by those
//! lines, and the lines go once their values are the row's.

use std::collections::{HashMap, HashSet, VecDeque};

use super::markdown::percent_decode;
use super::notion_links::relations;
use super::notion_read::{Database, Page, Role};
use super::plan::{clean_title, last_part};
use crate::frontmatter::split;
use crate::note::content_hash;

/// A page's title heading, if it begins with one, and what follows it.
pub(crate) fn titled<'a>(body: &'a str, title: &str) -> (Option<&'a str>, &'a str) {
    let body = body.trim_start_matches(['\n', '\r']);
    let (first, after) = body.split_once('\n').unwrap_or((body, ""));
    match first.trim_end().strip_prefix("# ") {
        Some(heading) if clean_title(heading).to_lowercase() == title.to_lowercase() => {
            (Some(heading.trim()), after.trim_start_matches(['\n', '\r']))
        }
        _ => (None, body),
    }
}

/// The `Column: value` lines a row's page begins with, as they are.
fn lines_of(page: &Page) -> &str {
    let (_, rest) = titled(split(&page.text).body, &page.wanted);
    rest.split_once("\n\n").map_or(rest, |(head, _)| head)
}

/// The column whose line this is, and the value on it: the longest name that fits.
fn column_of<'a>(line: &'a str, headers: &[String]) -> Option<(usize, &'a str)> {
    headers
        .iter()
        .enumerate()
        .skip(1)
        .filter(|(_, name)| !name.trim().is_empty())
        .filter_map(|(i, name)| {
            let value = line.strip_prefix(name.trim())?.strip_prefix(':')?;
            Some((name.len(), i, value.trim()))
        })
        .max_by_key(|(len, i, _)| (*len, usize::MAX - i))
        .map(|(_, i, value)| (i, value))
}

/// Whether two ways to write a value say the same: a link is written from
/// where the page is, so only what it leads to counts.
fn same(a: &str, b: &str) -> bool {
    if a.trim() == b.trim() {
        return true;
    }
    if let (Some(a), Some(b)) = (relations(a), relations(b)) {
        let pages = |all: &[super::notion_links::Named]| -> Vec<Option<String>> {
            all.iter().map(|n| n.id.clone()).collect()
        };
        return pages(&a) == pages(&b);
    }
    let files = |text: &str| -> Option<Vec<String>> {
        text.split(", ")
            .map(|part| {
                let path = percent_decode(part.trim());
                let name = last_part(&path);
                let (_, ext) = name.rsplit_once('.')?;
                let named = (2..=5).contains(&ext.len())
                    && ext.starts_with(|c: char| c.is_ascii_alphabetic());
                (named && !part.trim().contains(' ')).then(|| name.to_owned())
            })
            .collect()
    };
    files(a).is_some_and(|names| Some(names) == files(b))
}

/// The page's text without the lines that repeat `row`. A line that says
/// something else than the row stays.
pub(crate) fn without_values(text: &str, headers: &[String], row: &[String]) -> String {
    let mut kept = String::new();
    let mut rest = text;
    while !rest.is_empty() {
        let line_end = rest.find('\n').map_or(rest.len(), |at| at + 1);
        let line = rest[..line_end].trim_end();
        if line.is_empty() {
            break;
        }
        let found = column_of(line, headers)
            .map(|(i, value)| (i, value, row.get(i).map_or("", |v| v.trim())))
            .filter(|(_, _, cell)| !cell.is_empty());
        let mut taken = None;
        if let Some((i, value, cell)) = found {
            // The whole value, over several lines or blank ones too.
            let start = headers[i].trim().len() + 1;
            let after = rest[start..].trim_start_matches(' ');
            let whole = after
                .strip_prefix(cell)
                .map(|tail| tail.trim_start_matches([' ', '\t']))
                .filter(|tail| tail.is_empty() || tail.starts_with('\n'));
            taken = match whole {
                Some(tail) => Some(tail.strip_prefix('\n').unwrap_or(tail)),
                None => same(value, cell).then(|| &rest[line_end..]),
            };
        }
        if taken.is_none() {
            kept.push_str(&rest[..line_end]);
        }
        rest = taken.unwrap_or(&rest[line_end..]);
    }
    let rest = rest.trim_start_matches('\n');
    if kept.is_empty() || rest.is_empty() {
        return kept + rest;
    }
    format!("{}\n\n{rest}", kept.trim_end())
}

/// The lines a row's page would begin with, in no order.
fn expected(headers: &[String], row: &[String]) -> Vec<String> {
    let mut lines: Vec<String> = headers
        .iter()
        .zip(row)
        .skip(1)
        .filter(|(_, value)| !value.trim().is_empty())
        .flat_map(|(name, value)| {
            let line = format!("{}: {}", name.trim(), value.trim());
            line.lines()
                .map(|l| l.trim().to_owned())
                .collect::<Vec<_>>()
        })
        .collect();
    lines.sort();
    lines
}

fn written(page: &Page) -> Vec<String> {
    let mut lines: Vec<String> = lines_of(page)
        .lines()
        .map(|l| l.trim().to_owned())
        .collect();
    lines.sort();
    lines
}

/// How well a page's lines fit a row: each value that is the same counts for
/// it, each that differs against.
fn fit(page: &Page, headers: &[String], row: &[String]) -> i64 {
    let mut left = row.iter().skip(1).filter(|v| !v.trim().is_empty()).count() as i64;
    let mut score = 0;
    for (i, value) in lines_of(page).lines().filter_map(|l| column_of(l, headers)) {
        let cell = row.get(i).map_or("", String::as_str);
        let first = cell.lines().next().unwrap_or("");
        score += if same(value, cell) || same(value, first) && !first.is_empty() {
            left -= 1;
            2
        } else {
            -2
        };
    }
    score - left
}

/// More pairs than this are not weighed against each other.
const MOST_PAIRS: usize = 250_000;

/// Which page is which row's, of pages and rows with one title.
fn pairs(
    db: &Database,
    pages: &[Page],
    mut of_rows: Vec<usize>,
    mut of_pages: Vec<usize>,
) -> Vec<(usize, usize)> {
    if let ([row], [page]) = (of_rows.as_slice(), of_pages.as_slice()) {
        return vec![(*row, *page)];
    }
    let mut out = Vec::new();
    let mut by_lines: HashMap<Vec<String>, VecDeque<usize>> = HashMap::new();
    for &page in &of_pages {
        by_lines
            .entry(written(&pages[page]))
            .or_default()
            .push_back(page);
    }
    of_rows.retain(|&row| {
        let lines = expected(&db.headers, &db.rows[row]);
        let found = by_lines.get_mut(&lines).and_then(VecDeque::pop_front);
        out.extend(found.map(|page| (row, page)));
        found.is_none()
    });
    let taken: HashSet<usize> = out.iter().map(|(_, page)| *page).collect();
    of_pages.retain(|page| !taken.contains(page));
    if of_rows.len() * of_pages.len() <= MOST_PAIRS {
        let mut weighed: Vec<(i64, usize, usize)> = of_rows
            .iter()
            .flat_map(|&row| of_pages.iter().map(move |&page| (row, page)))
            .map(|(row, page)| (-fit(&pages[page], &db.headers, &db.rows[row]), row, page))
            .collect();
        weighed.sort_unstable();
        let (mut rows, mut its_pages) = (HashSet::new(), HashSet::new());
        for (_, row, page) in weighed {
            if !rows.contains(&row) && !its_pages.contains(&page) {
                rows.insert(row);
                its_pages.insert(page);
                out.push((row, page));
            }
        }
    } else {
        out.extend(of_rows.into_iter().zip(of_pages));
    }
    out
}

/// Each database row a page: its Markdown if the export has one, else a page
/// of its own. A page beside the rows that the CSV does not list, as the view
/// it was made from left it out, is a row too, with the values on it.
pub(crate) fn rows_as_pages(pages: &mut Vec<Page>, databases: &mut [Database]) {
    let mut beside: HashMap<String, Vec<usize>> = HashMap::new();
    for (i, page) in pages.iter().enumerate() {
        if page.role == Role::Page {
            beside.entry(page.folder.clone()).or_default().push(i);
        }
    }
    for (d, db) in databases.iter_mut().enumerate() {
        let here = beside.remove(&db.dir).unwrap_or_default();
        let mut by_title: HashMap<String, (Vec<usize>, Vec<usize>)> = HashMap::new();
        for (r, row) in db.rows.iter().enumerate() {
            let name = clean_title(row.first().map_or("", |n| n.trim()));
            by_title.entry(name.to_lowercase()).or_default().0.push(r);
        }
        for &p in &here {
            let name = pages[p].wanted.to_lowercase();
            by_title.entry(name).or_default().1.push(p);
        }
        let mut page_of: HashMap<usize, usize> = HashMap::new();
        for (rows, its_pages) in by_title.into_values() {
            page_of.extend(pairs(db, pages, rows, its_pages));
        }
        // A title written in another way on its page: known by its values.
        let taken: HashSet<usize> = page_of.values().copied().collect();
        let mut loose: Vec<usize> = here.into_iter().filter(|p| !taken.contains(p)).collect();
        let mut by_lines: HashMap<Vec<String>, Vec<usize>> = HashMap::new();
        for &p in &loose {
            by_lines.entry(written(&pages[p])).or_default().push(p);
        }
        for (r, row) in db.rows.iter().enumerate() {
            if by_lines.is_empty() {
                break;
            }
            let lines = expected(&db.headers, row);
            if page_of.contains_key(&r) || lines.is_empty() {
                continue;
            }
            // Only when no other page says the same.
            if let Some([p]) = by_lines.get(&lines).map(Vec::as_slice) {
                page_of.insert(r, *p);
                by_lines.remove(&lines);
            }
        }
        let taken: HashSet<usize> = page_of.values().copied().collect();
        loose.retain(|p| !taken.contains(p));
        let mut names: HashMap<String, usize> = HashMap::new();
        for (r, row) in db.rows.iter().enumerate() {
            let values = row.join("\u{1f}");
            if let Some(&i) = page_of.get(&r) {
                let page = &mut pages[i];
                page.role = Role::Row(d, r);
                page.hash = content_hash(&format!("{}{values}", page.text));
                continue;
            }
            let name = clean_title(row.first().map_or("", |n| n.trim()));
            let n = names.entry(name.clone()).or_default();
            *n += 1;
            pages.push(Page {
                file: None,
                text: String::new(),
                notion: None,
                folder: db.dir.clone(),
                children: String::new(),
                key: match n {
                    1 => format!("{}: {name}", db.dir),
                    n => format!("{}: {name} ({n})", db.dir),
                },
                wanted: name,
                role: Role::Row(d, r),
                hash: content_hash(&values),
            });
        }
        for p in loose {
            let page = &mut pages[p];
            let mut row = vec![String::new(); db.headers.len().max(1)];
            row[0].clone_from(&page.wanted);
            for (i, value) in lines_of(page)
                .lines()
                .filter_map(|l| column_of(l, &db.headers))
            {
                if row[i].is_empty() {
                    value.clone_into(&mut row[i]);
                }
            }
            page.role = Role::Row(d, db.rows.len());
            db.rows.push(row);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn all(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn only_what_the_row_says_goes() {
        let headers = all(&["Name", "Note", "Note: more", "Related", "Empty"]);
        let id = "6f7a8b9c0d1e42f3a4b5c6d7e8f9a0b1";
        let row = all(&[
            "A",
            "One\n\nThree: 3",
            "x",
            &format!("B (Db/B%20{id}.md)"),
            "",
        ]);
        let text = format!(
            "Note: One\n\nThree: 3\nNote: more: x\nRelated: B (../B%20{id}.md)\nEmpty: not so\nOther: y\n\nNote: One\n"
        );
        assert_eq!(
            without_values(&text, &headers, &row),
            "Empty: not so\nOther: y\n\nNote: One\n"
        );
        assert_eq!(without_values("Note: Two\n", &headers, &row), "Note: Two\n");
        assert_eq!(without_values("Words.\n", &headers, &row), "Words.\n");
    }
}
