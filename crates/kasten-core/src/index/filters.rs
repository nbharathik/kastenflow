//! What a search query narrows by besides its words: `tag:` or `#tag`,
//! `project:`, `type:`, the days `before:` and `after:`, the days a note was
//! made or changed (`on:`, `created:`, `updated:`) and the pages below one
//! page (`under:`). A day may be a word that moves with today, such as
//! `updated:this-week` (days.rs). Each is read out of the query here and turned into SQL.

use rusqlite::{ToSql, params};

use super::Index;
use crate::dates::{days_in_month, is_real_day};
use crate::days::read_range;
use crate::error::Result;
use crate::slug::slugify;

/// A span of days, `YYYY-MM-DD`, both ends included; an end left out is open.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DateRange {
    pub from: Option<String>,
    pub to: Option<String>,
}

impl DateRange {
    /// A day (`2026-10-06`), a month (`2026-10`), a year (`2026`) or a range
    /// of them, `a..b`, `a..` or `..b`; a month or year reaches its first
    /// and last day. None for anything else.
    pub fn parse(text: &str) -> Option<DateRange> {
        let (from, to) = text.split_once("..").unwrap_or((text, text));
        if from.is_empty() && to.is_empty() {
            return None;
        }
        let from = if from.is_empty() {
            None
        } else {
            Some(bound(from, false)?)
        };
        let to = if to.is_empty() {
            None
        } else {
            Some(bound(to, true)?)
        };
        Some(DateRange { from, to })
    }
}

/// The first (or last) day of a year, month or day.
fn bound(text: &str, last: bool) -> Option<String> {
    let digits = |s: &str, n: usize| s.len() == n && s.bytes().all(|b| b.is_ascii_digit());
    let parts: Vec<&str> = text.split('-').collect();
    match parts.as_slice() {
        [year] if digits(year, 4) && *year != "0000" => {
            Some(format!("{year}-{}", if last { "12-31" } else { "01-01" }))
        }
        [year, month] if digits(year, 4) && digits(month, 2) && *year != "0000" => {
            let number: u32 = month.parse().ok().filter(|m| (1..=12).contains(m))?;
            let day = if last {
                days_in_month(year.parse().ok()?, number)
            } else {
                1
            };
            Some(format!("{year}-{month}-{day:02}"))
        }
        [_, _, _] if is_real_day(text) => Some(text.to_owned()),
        _ => None,
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Filters {
    pub tags: Vec<String>,
    pub project: Option<String>,
    pub kind: Option<String>,
    /// Days, YYYY-MM-DD, compared with the note's own date.
    pub before: Option<String>,
    pub after: Option<String>,
    /// Made, or changed, on these days.
    pub on: Option<DateRange>,
    /// Made on these days (the note's `created`).
    pub created: Option<DateRange>,
    /// Changed on these days: the note's own date, as `before:` reads it.
    pub updated: Option<DateRange>,
    /// A page, by id or path, and every page below it.
    pub under: Option<String>,
}

/// What a filter begins with; its value follows at once.
const PREFIXES: [&str; 10] = [
    "#", "tag:", "project:", "type:", "before:", "after:", "on:", "created:", "updated:", "under:",
];

/// The filters whose value is a day.
const DAYS: [&str; 5] = ["before:", "after:", "on:", "created:", "updated:"];

/// The first piece of a query and what follows it. A filter's value with
/// spaces is quoted, `under:"library/my page.md"`; the quotes are left out.
fn next_token(rest: &str) -> (String, &str) {
    for prefix in PREFIXES {
        if let Some(after) = rest
            .strip_prefix(prefix)
            .and_then(|value| value.strip_prefix('"'))
        {
            let (value, tail) = after.split_once('"').unwrap_or((after, ""));
            return (format!("{prefix}{value}"), tail.trim_start());
        }
    }
    let (token, tail) = rest.split_once(char::is_whitespace).unwrap_or((rest, ""));
    (token.to_owned(), tail.trim_start())
}

/// Splits a query into search words (and "quoted phrases") and filters.
pub fn parse_query(query: &str) -> (Vec<String>, Filters) {
    let (words, filters) = read_query(query);
    (words.into_iter().map(|word| word.text).collect(), filters)
}

/// A word of a query, and whether it stood in quotes: then it is meant as it
/// is written.
pub(super) struct Said {
    pub text: String,
    pub quoted: bool,
}

/// `parse_query`, knowing which words were quoted.
pub(super) fn read_query(query: &str) -> (Vec<Said>, Filters) {
    let mut words = Vec::new();
    let mut filters = Filters::default();
    let mut rest = query.trim();
    while !rest.is_empty() {
        if let Some(after) = rest.strip_prefix('"') {
            let (phrase, tail) = after.split_once('"').unwrap_or((after, ""));
            words.push(Said {
                text: phrase.to_owned(),
                quoted: true,
            });
            rest = tail.trim_start();
            continue;
        }
        let quoted = PREFIXES
            .iter()
            .any(|p| rest.strip_prefix(p).is_some_and(|v| v.starts_with('"')));
        let (token, tail) = next_token(rest);
        rest = tail;
        // `under:""` narrows by nothing.
        if (quoted && PREFIXES.contains(&token.as_str())) || filters.read(&token) {
            continue;
        }
        words.push(Said {
            text: token,
            quoted: false,
        });
    }
    (words, filters)
}

/// The filters of a query as they were written: those that narrow it, and
/// those whose day cannot be read (`on:soon`), which are looked for as words.
pub fn filters_in(query: &str) -> (Vec<String>, Vec<String>) {
    let (mut read, mut unread) = (Vec::new(), Vec::new());
    let mut rest = query.trim();
    while !rest.is_empty() {
        if let Some(after) = rest.strip_prefix('"') {
            rest = after
                .split_once('"')
                .map_or("", |(_, tail)| tail)
                .trim_start();
            continue;
        }
        let (token, tail) = next_token(rest);
        let written = rest[..rest.len() - tail.len()].trim_end().to_owned();
        rest = tail;
        if Filters::default().read(&token) {
            read.push(written);
        } else if DAYS
            .iter()
            .any(|p| token.strip_prefix(p).is_some_and(|v| !v.is_empty()))
        {
            unread.push(written);
        }
    }
    (read, unread)
}

impl Filters {
    /// Takes in `token` when it is a filter; false when it is a word.
    fn read(&mut self, token: &str) -> bool {
        let value = |prefix: &str| {
            token
                .strip_prefix(prefix)
                .filter(|v| !v.is_empty())
                .map(str::to_owned)
        };
        let range = |prefix: &str| token.strip_prefix(prefix).and_then(read_range);
        if let Some(tag) = value("tag:") {
            self.tags.push(tag.trim_start_matches('#').to_lowercase());
        } else if let Some(project) = value("project:") {
            self.project = Some(project.to_lowercase());
        } else if let Some(kind) = value("type:") {
            self.kind = Some(kind.to_lowercase());
        // A month or a word stands for its days: before the first, after the last.
        } else if let Some(day) = range("before:").and_then(|days| days.from) {
            self.before = Some(day);
        } else if let Some(day) = range("after:").and_then(|days| days.to) {
            self.after = Some(day);
        } else if let Some(days) = range("on:") {
            self.on = Some(days);
        } else if let Some(days) = range("created:") {
            self.created = Some(days);
        } else if let Some(days) = range("updated:") {
            self.updated = Some(days);
        } else if let Some(root) = value("under:") {
            self.under = Some(root);
        } else if let Some(tag) = token.strip_prefix('#').filter(|t| !t.is_empty()) {
            self.tags.push(tag.to_lowercase());
        } else {
            return false;
        }
        true
    }
}

fn push(params: &mut Vec<Box<dyn ToSql>>, value: String) -> usize {
    params.push(Box::new(value));
    params.len()
}

/// `column` inside `range`, with its parameters.
fn within(column: &str, range: &DateRange, params: &mut Vec<Box<dyn ToSql>>) -> String {
    let mut parts = Vec::new();
    if let Some(from) = &range.from {
        parts.push(format!("{column} >= ?{}", push(params, from.clone())));
    }
    if let Some(to) = &range.to {
        parts.push(format!("{column} <= ?{}", push(params, to.clone())));
    }
    parts.join(" AND ")
}

/// The files a path without its ending can name.
fn with_endings(root: &str) -> [String; 2] {
    crate::note_name::ENDINGS.map(|ending| format!("{root}{ending}"))
}

/// The numbers of the page `root` (a note id, or a path with or without
/// `.md`) and every page below it through `parent`. `UNION` drops a row
/// seen before, so a page that is its own ancestor cannot loop forever.
fn subtree([root, md, markdown]: [usize; 3]) -> String {
    format!(
        "WITH RECURSIVE sub(num, id) AS (
           SELECT num, id FROM notes WHERE id = ?{root} OR path IN (?{root}, ?{md}, ?{markdown})
           UNION
           SELECT c.num, c.id FROM notes c JOIN sub s ON c.parent = s.id
         ) SELECT num FROM sub"
    )
}

pub(super) fn filter_sql(filters: &Filters, params: &mut Vec<Box<dyn ToSql>>) -> String {
    let mut sql = String::new();
    for tag in &filters.tags {
        params.push(Box::new(tag.clone()));
        sql.push_str(&format!(
            " AND n.num IN (SELECT num FROM tags WHERE tag = ?{})",
            params.len()
        ));
    }
    if let Some(project) = &filters.project {
        // By the folder's name, or by the title it was made from.
        let folder = push(params, project.clone());
        let title = push(params, slugify(project));
        sql.push_str(&format!(" AND lower(n.project) IN (?{folder}, ?{title})"));
    }
    match &filters.kind {
        Some(kind) => {
            params.push(Box::new(kind.clone()));
            sql.push_str(&format!(" AND n.kind = ?{}", params.len()));
        }
        None => sql.push_str(" AND n.kind NOT IN ('template', 'ai-action', 'automation')"),
    }
    if let Some(day) = &filters.before {
        params.push(Box::new(day.clone()));
        sql.push_str(&format!(" AND n.day < ?{}", params.len()));
    }
    if let Some(day) = &filters.after {
        params.push(Box::new(day.clone()));
        sql.push_str(&format!(" AND n.day > ?{}", params.len()));
    }
    if let Some(days) = &filters.on {
        // A note without a day it was made on has none here, and passes no test.
        let made = within("n.made", days, params);
        let own = within("n.day", days, params);
        sql.push_str(&format!(" AND (({made}) OR ({own}))"));
    }
    if let Some(days) = &filters.created {
        let made = within("n.made", days, params);
        sql.push_str(&format!(" AND {made}"));
    }
    if let Some(days) = &filters.updated {
        let own = within("n.day", days, params);
        sql.push_str(&format!(" AND {own}"));
    }
    if let Some(root) = &filters.under {
        let by_name = push(params, root.clone());
        let [md, markdown] = with_endings(root).map(|path| push(params, path));
        sql.push_str(&format!(
            " AND n.num IN ({})",
            subtree([by_name, md, markdown])
        ));
    }
    sql
}

impl Index {
    /// The paths of the page `root` (a note id, or a vault path with or
    /// without `.md`) and every page below it: the page first, then the
    /// others by path. Nothing if there is no such page.
    pub fn under(&self, root: &str) -> Result<Vec<String>> {
        let mut found = self.conn.prepare_cached(&format!(
            "SELECT n.path FROM notes n WHERE n.num IN ({}) ORDER BY n.path",
            subtree([1, 2, 3])
        ))?;
        let [md, markdown] = with_endings(root);
        let rows = found.query_map(params![root, md, markdown], |r| r.get::<_, String>(0))?;
        let mut paths: Vec<String> = rows.collect::<std::result::Result<_, _>>()?;
        let mut page = self
            .conn
            .prepare_cached("SELECT path FROM notes WHERE id = ?1 OR path IN (?1, ?2, ?3)")?;
        let first: Option<String> = page
            .query_map(params![root, md, markdown], |r| r.get(0))?
            .next()
            .transpose()?;
        if let Some(first) = first
            && let Some(at) = paths.iter().position(|p| *p == first)
        {
            let page = paths.remove(at);
            paths.insert(0, page);
        }
        Ok(paths)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn range(from: Option<&str>, to: Option<&str>) -> Option<DateRange> {
        Some(DateRange {
            from: from.map(str::to_owned),
            to: to.map(str::to_owned),
        })
    }

    #[test]
    fn reads_a_day_a_month_a_year_or_a_range() {
        let parse = DateRange::parse;
        assert_eq!(
            parse("2026-10-06"),
            range(Some("2026-10-06"), Some("2026-10-06"))
        );
        assert_eq!(
            parse("2026-10"),
            range(Some("2026-10-01"), Some("2026-10-31"))
        );
        assert_eq!(
            parse("2026-02"),
            range(Some("2026-02-01"), Some("2026-02-28"))
        );
        assert_eq!(
            parse("2024-02"),
            range(Some("2024-02-01"), Some("2024-02-29"))
        );
        assert_eq!(parse("2026"), range(Some("2026-01-01"), Some("2026-12-31")));
        assert_eq!(
            parse("2026-09-01..2026-09-30"),
            range(Some("2026-09-01"), Some("2026-09-30"))
        );
        assert_eq!(
            parse("2026-09..2026-10"),
            range(Some("2026-09-01"), Some("2026-10-31"))
        );
        assert_eq!(parse("2026-10-01.."), range(Some("2026-10-01"), None));
        assert_eq!(parse("..2026-09"), range(None, Some("2026-09-30")));
        for bad in [
            "",
            "..",
            "soon",
            "2026-13",
            "2026-00",
            "2026-02-30",
            "26-10-06",
            "2026-1",
            "0000",
            "2026-10-06...2026-10-09",
            "2026-10-06..x",
            "2026-10-06-1",
            "2026/10",
        ] {
            assert_eq!(parse(bad), None, "{bad:?}");
        }
    }

    #[test]
    fn parses_filters_and_phrases() {
        let (words, filters) = parse_query(
            "tag:Paper #idea project:Photo-Organiser type:card before:2026-10-01 \"old notes\" diff",
        );
        assert_eq!(words, ["old notes", "diff"]);
        assert_eq!(filters.tags, ["paper", "idea"]);
        assert_eq!(filters.project.as_deref(), Some("photo-organiser"));
        assert_eq!(filters.kind.as_deref(), Some("card"));
        assert_eq!(filters.before.as_deref(), Some("2026-10-01"));
    }

    #[test]
    fn parses_date_and_page_filters() {
        let (words, filters) = parse_query(
            "plan on:2026-10-06 created:2026-10 updated:2026-09-01..2026-09-30 under:01HXABC",
        );
        assert_eq!(words, ["plan"]);
        assert_eq!(filters.on, range(Some("2026-10-06"), Some("2026-10-06")));
        assert_eq!(
            filters.created,
            range(Some("2026-10-01"), Some("2026-10-31"))
        );
        assert_eq!(
            filters.updated,
            range(Some("2026-09-01"), Some("2026-09-30"))
        );
        assert_eq!(filters.under.as_deref(), Some("01HXABC"));
        // Ids and paths keep their case.
        let (_, filters) = parse_query("under:Library/My-Page.md");
        assert_eq!(filters.under.as_deref(), Some("Library/My-Page.md"));
        let (words, filters) = parse_query("under:\"library/my page.md\" notes");
        assert_eq!(filters.under.as_deref(), Some("library/my page.md"));
        assert_eq!(words, ["notes"]);
    }

    #[test]
    fn a_name_with_spaces_stands_in_quotes() {
        let (words, filters) =
            parse_query("tag:\"Field work\" #\"to read\" project:\"Old Kiln\" glaze");
        assert_eq!(filters.tags, ["field work", "to read"]);
        assert_eq!(filters.project.as_deref(), Some("old kiln"));
        assert_eq!(words, ["glaze"]);
        assert_eq!(parse_query("tag:\"\" glaze").1, Filters::default());
    }

    #[test]
    fn a_month_or_a_year_ends_before_what_comes_after_it() {
        let read = |query: &str| parse_query(query).1;
        assert_eq!(read("after:2026-10").after.as_deref(), Some("2026-10-31"));
        assert_eq!(read("after:2026").after.as_deref(), Some("2026-12-31"));
        assert_eq!(read("before:2026-10").before.as_deref(), Some("2026-10-01"));
        assert_eq!(
            read("after:2026-10-06").after.as_deref(),
            Some("2026-10-06")
        );
    }

    #[test]
    fn any_value_with_spaces_can_be_quoted() {
        let (words, filters) =
            parse_query("project:\"Kitchen Plans\" updated:\"2026-10\" tiles tag:\"\"");
        assert_eq!(words, ["tiles"]);
        assert_eq!(filters.project.as_deref(), Some("kitchen plans"));
        assert_eq!(
            filters.updated,
            range(Some("2026-10-01"), Some("2026-10-31"))
        );
        assert!(filters.tags.is_empty());
    }

    #[test]
    fn says_which_filters_it_could_not_read() {
        let (read, unread) = filters_in(
            "plan #idea under:\"a b.md\" before:soon after:today on:2026-13-01 \"on:hold\" created: 10:30",
        );
        assert_eq!(read, ["#idea", "under:\"a b.md\"", "after:today"]);
        assert_eq!(unread, ["before:soon", "on:2026-13-01"]);
        assert_eq!(parse_query("before:soon").1, Filters::default());
    }

    #[test]
    fn a_value_that_is_not_a_date_or_not_there_is_a_word() {
        let (words, filters) = parse_query("on:soon created:2026-13 updated: under: created:..");
        assert_eq!(
            words,
            [
                "on:soon",
                "created:2026-13",
                "updated:",
                "under:",
                "created:.."
            ]
        );
        assert_eq!(filters, Filters::default());
    }
}
