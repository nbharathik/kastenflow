//! The pages a relation names in an export: `Title (Folder%20<id>/Title%20
//! <id>.md)`, `Title (https://www.notion.so/Title-<id>?pvs=21)`, the address
//! alone, or only the titles, several separated by `, `. A cell is read as
//! one only when nothing in it is left over.

use std::collections::HashMap;

use super::markdown::percent_decode;
use super::plan::clean_title;

/// A page a relation names.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Named {
    pub title: String,
    /// Notion's id of it, when the cell says so.
    pub id: Option<String>,
}

/// Notion's ids in a text: runs of exactly 32 hex digits.
pub(crate) fn notion_ids(text: &str) -> Vec<String> {
    let text = percent_decode(text);
    let bytes = text.as_bytes();
    let mut ids = Vec::new();
    let mut run = 0;
    for (i, b) in bytes.iter().chain(b" ").enumerate() {
        if b.is_ascii_hexdigit() {
            run += 1;
        } else {
            if run == 32 {
                ids.push(text[i - 32..i].to_lowercase());
            }
            run = 0;
        }
    }
    ids
}

/// Whether `dest` is where Notion keeps a page: no words in it, an id at its end.
fn page_id(dest: &str) -> Option<String> {
    let path = dest.split(['?', '#']).next()?;
    let lower = path.to_ascii_lowercase();
    let address = lower.starts_with("https://") || lower.starts_with("http://");
    let ours = if address {
        lower.contains("notion.so/") || lower.contains("notion.site/")
    } else {
        lower.ends_with(".md") || lower.ends_with(".csv") || lower.ends_with(".html")
    };
    if !ours || dest.contains(char::is_whitespace) {
        return None;
    }
    notion_ids(path).pop()
}

/// Where the next of several ends: at `, ` or the end of the cell.
fn ends(text: &str, mark: &str) -> Vec<usize> {
    let mut out: Vec<usize> = text
        .match_indices(&format!("{mark}, "))
        .map(|(at, _)| at)
        .collect();
    if text.ends_with(mark) {
        out.push(text.len() - mark.len());
    }
    out
}

/// The pages a cell names by path or address; none when it holds anything else.
pub(crate) fn relations(cell: &str) -> Option<Vec<Named>> {
    let mut out = Vec::new();
    let mut rest = cell.trim();
    while !rest.is_empty() {
        let after = if rest.starts_with("https://") || rest.starts_with("http://") {
            let end = rest.find(", ").unwrap_or(rest.len());
            out.push(Named {
                title: rest[..end].to_owned(),
                id: Some(page_id(&rest[..end])?),
            });
            end
        } else {
            let (open, close, id) = ends(rest, ")").into_iter().find_map(|close| {
                let open = rest[..close].rfind(" (")?;
                Some((open, close, page_id(&rest[open + 2..close])?))
            })?;
            out.push(Named {
                title: rest[..open].trim().to_owned(),
                id: Some(id),
            });
            close + 1
        };
        rest = rest[after..].strip_prefix(", ").unwrap_or("").trim_start();
    }
    (!out.is_empty()).then_some(out)
}

/// The names of the rows of one database, for cells that say only those.
/// A name two rows have leads nowhere.
#[derive(Debug, Default)]
pub(crate) struct Titles {
    known: HashMap<String, bool>,
}

impl Titles {
    pub fn of<'a>(names: impl Iterator<Item = &'a str>) -> Titles {
        let mut known = HashMap::new();
        for name in names.filter(|name| !name.trim().is_empty()) {
            known
                .entry(clean_title(name).to_lowercase())
                .and_modify(|once| *once = false)
                .or_insert(true);
        }
        Titles { known }
    }

    fn has(&self, name: &str) -> bool {
        self.known
            .get(&clean_title(name).to_lowercase())
            .is_some_and(|once| *once)
    }

    /// A cell as names of this database, the longest first, as a title may
    /// hold commas itself.
    pub fn split(&self, cell: &str) -> Option<Vec<Named>> {
        let parts: Vec<&str> = cell.trim().split(", ").collect();
        let (mut out, mut i) = (Vec::new(), 0);
        while i < parts.len() {
            // No title has more commas than this.
            let most = parts.len().min(i + 12);
            let (name, next) = (i + 1..=most).rev().find_map(|end| {
                let name = parts[i..end].join(", ");
                self.has(&name).then_some((name, end))
            })?;
            out.push(Named {
                title: name,
                id: None,
            });
            i = next;
        }
        Some(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const A: &str = "6f7a8b9c0d1e42f3a4b5c6d7e8f9a0b1";
    const B: &str = "7f7a8b9c0d1e42f3a4b5c6d7e8f9a0b2";

    fn ids(cell: &str) -> Option<Vec<(String, String)>> {
        relations(cell).map(|all| {
            all.into_iter()
                .map(|n| (n.title, n.id.unwrap_or_default()))
                .collect()
        })
    }

    #[test]
    fn reads_the_pages_a_relation_names() {
        assert_eq!(
            ids(&format!(
                "İdea, one (two) (Db%20{B}/Idea,%20one%20(two)%20{A}.md), Next (https://www.notion.so/Next-{B}?pvs=21)"
            )),
            Some(vec![
                ("İdea, one (two)".into(), A.into()),
                ("Next".into(), B.into())
            ])
        );
        let address = format!("https://www.notion.so/Next-{B}");
        assert_eq!(ids(&address), Some(vec![(address.clone(), B.into())]));
        for words in [
            format!("Next (https://www.notion.so/Next-{B}) and more"),
            format!("See https://www.notion.so/Next-{B}"),
            format!("Next (https://files.example/{B})"),
            "Next".into(),
            String::new(),
        ] {
            assert_eq!(ids(&words), None, "{words}");
        }
    }

    #[test]
    fn reads_titles_alone_when_each_is_one_page() {
        let titles = Titles::of(["Bread, plain", "Bread", "Twice", "twice"].into_iter());
        let split = |cell: &str| {
            titles
                .split(cell)
                .map(|all| all.into_iter().map(|n| n.title).collect::<Vec<_>>())
        };
        assert_eq!(
            split("Bread, plain, Bread"),
            Some(vec!["Bread, plain".to_owned(), "Bread".to_owned()])
        );
        assert_eq!(split("Bread, Twice"), None);
        assert_eq!(split("Bread, cake"), None);
    }
}
