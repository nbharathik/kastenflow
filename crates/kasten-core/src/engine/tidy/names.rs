//! Names that say nothing (“Untitled”, “New page 3”, only a date), and the
//! name the page's own first heading or line gives it.

use std::collections::HashSet;

use super::Tidy;
use crate::error::Result;
use crate::extract::extract;
use crate::links::title_key;
use crate::plan::What;
use crate::readable::readable;

/// The longest title made, in letters.
const LONGEST: usize = 60;

/// What a page is called before anybody named it.
const EMPTY_NAMES: [&str; 13] = [
    "untitled",
    "untitled page",
    "untitled note",
    "untitled document",
    "new page",
    "new note",
    "new card",
    "new document",
    "no title",
    "unnamed",
    "page",
    "note",
    "document",
];

/// Headings that name a part of a page, not the page.
const PARTS: [&str; 20] = [
    "agenda",
    "background",
    "contents",
    "goal",
    "goals",
    "idea",
    "ideas",
    "introduction",
    "links",
    "notes",
    "overview",
    "plan",
    "questions",
    "references",
    "summary",
    "table of contents",
    "tasks",
    "to do",
    "to-do",
    "todo",
];

/// Whether the title is only a date, whichever way round it is written.
fn is_date(title: &str) -> bool {
    let title = title.trim();
    let digits = title.chars().filter(char::is_ascii_digit).count();
    let parts = title.split(['-', '.', '/', ' ']).filter(|p| !p.is_empty());
    (6..=8).contains(&digits)
        && title
            .chars()
            .all(|c| c.is_ascii_digit() || matches!(c, '-' | '.' | '/' | ' '))
        && (digits == 8 || parts.count() == 3)
}

/// Whether the title says nothing of what is on the page.
pub(super) fn says_nothing(title: &str) -> bool {
    let title = title.trim();
    let bare = title
        .trim_end_matches([')', ' '])
        .trim_end_matches(|c: char| c.is_ascii_digit())
        .trim_end_matches(['(', ' ', '-', '_'])
        .to_lowercase();
    title.is_empty() || EMPTY_NAMES.contains(&bare.as_str())
}

/// A line cut to a title: its first sentence, at most `LONGEST` letters,
/// ending with a word.
fn as_title(line: &str) -> Option<String> {
    let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
    let sentence = line.find(". ").map_or(line.as_str(), |end| &line[..end]);
    let mut title = sentence.trim_end_matches(['.', ':', ',', ';']).to_owned();
    if title.chars().count() > LONGEST {
        let cut: String = title.chars().take(LONGEST).collect();
        title = cut
            .rsplit_once(' ')?
            .0
            .trim_end_matches([',', ';', ':'])
            .to_owned();
    }
    let letters = title.chars().filter(|c| c.is_alphabetic()).count();
    let linkable = !title.contains(['[', ']', '|', '#', '`']) && !title.contains("://");
    let own = !says_nothing(&title) && !PARTS.contains(&title.to_lowercase().as_str());
    (letters >= 3 && linkable && own).then_some(title)
}

/// The name a page's own words give it: its first heading that is one, else
/// its first line of text.
fn from_text(body: &str) -> Option<String> {
    let read = extract(body);
    let headings = read.headings.iter().take(3);
    headings
        .filter_map(|h| as_title(&h.text))
        .next()
        .or_else(|| {
            let first = body.lines().map(str::trim).find(|line| {
                !line.is_empty() && !line.starts_with(['#', '|', '<', '!', '`', '~', '$', ':'])
            })?;
            as_title(&readable(first))
        })
}

impl Tidy<'_> {
    pub(super) fn poor_names(&mut self) -> Result<()> {
        let mut taken: HashSet<String> = self.all.iter().map(|n| title_key(&n.title)).collect();
        let mut found = Vec::new();
        for page in self.plain_pages() {
            let old = page.meta.title.trim();
            let date = is_date(old);
            if !date && !says_nothing(old) {
                continue;
            }
            let Some(words) = from_text(&page.body) else {
                continue;
            };
            // The day stays in the name; a link to it means the day, not the page.
            let title = match date {
                true if !self.k.backlinks(&page.meta.path)?.is_empty() => continue,
                true if words.contains(old) => words,
                true => format!("{words}, {old}"),
                false => words,
            };
            if self.held_by_a_lock(&page.meta) || !taken.insert(title_key(&title)) {
                continue;
            }
            let why = if date {
                "The name is only a date"
            } else {
                "The name says nothing yet"
            };
            let path = page.meta.path.clone();
            found.push((why, What::Rename { path, title }));
        }
        for (why, what) in found {
            self.add(why, what);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_nobody_gave_is_told_from_one_that_says_something() {
        for name in [
            "Untitled",
            "untitled-3",
            "New page 3",
            "New note (2)",
            "Page 12",
            " ",
        ] {
            assert!(says_nothing(name), "{name:?}");
        }
        for name in ["Page layout", "Notes on Kant", "Chapter 3", "2026", "Plan"] {
            assert!(!says_nothing(name) && !is_date(name), "{name:?}");
        }
        for name in [
            "2026-10-05",
            "5.10.2026",
            "05/10/26",
            "20261005",
            "2026 10 05",
        ] {
            assert!(is_date(name), "{name}");
        }
        assert!(!is_date("123456") && !is_date("2026-10-05 Ferry"));
    }

    #[test]
    fn a_page_is_named_by_its_first_heading_or_line() {
        let name = |body: &str| from_text(body);
        assert_eq!(
            name("Hello.\n\n# Ferry **times**\n").unwrap(),
            "Ferry times"
        );
        assert_eq!(name("## Notes\n\n## Harbour\n").unwrap(), "Harbour");
        assert_eq!(
            name("- [ ] Call the [[Harbour office|harbour]]. Then wait.\n").unwrap(),
            "Call the harbour"
        );
        let long = name(&"seven letters ".repeat(20)).unwrap();
        assert!(long.chars().count() <= LONGEST && long.ends_with(|c: char| c.is_alphabetic()));
        assert_eq!(name("## Notes\n\n![[pic.png]]\n\n12\n"), None);
        assert_eq!(name(""), None);
    }
}
