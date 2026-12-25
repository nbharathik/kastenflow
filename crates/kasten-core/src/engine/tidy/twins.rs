//! Pages that are there twice (`crate::alike`). A second copy to the letter
//! that nothing leads to goes to the trash; one that something leads to, or
//! that is nearly the same, is merged, which takes the links along.

use super::{Page, Tidy, has_props, plain};
use crate::alike::{Alike, Text, Why, pairs};
use crate::error::Result;
use crate::note::NoteMeta;
use crate::plan::What;

/// How much of their words two pages share, in hundredths, to be one page
/// written twice. Pages made from one template share less than this.
const NEARLY_ALL: u8 = 85;
/// A shorter text (a to-do, a name) can be there twice on purpose.
const FEWEST_WORDS: u32 = 8;

/// The numbers in a title: “Week 3” and “Week 4” are two of a row, and stay
/// two however alike they are.
fn numbers(title: &str) -> Vec<&str> {
    title
        .split(|c: char| !c.is_ascii_digit())
        .filter(|n| !n.is_empty())
        .collect()
}

fn of_a_row(a: &str, b: &str) -> bool {
    let (a, b) = (numbers(a), numbers(b));
    !a.is_empty() && !b.is_empty() && a != b
}

/// The text without what does not show: blank ends and the kind of line ends.
fn to_the_letter(body: &str) -> String {
    body.replace("\r\n", "\n").trim().to_owned()
}

/// Whether nothing of `going` is lost to the eye when `stays` has its text:
/// tags and properties stay with a page in the trash.
fn covered(going: &NoteMeta, stays: &NoteMeta) -> bool {
    going.tags.iter().all(|tag| stays.tags.contains(tag))
        && (!has_props(going) || going.props == stays.props)
}

impl Tidy<'_> {
    pub(super) fn twins(&mut self) -> Result<()> {
        let texts: Vec<Text> = self
            .pages
            .iter()
            .filter(|p| plain(&p.meta) && p.meta.words >= FEWEST_WORDS)
            .map(|p| Text {
                path: &p.meta.path,
                title: &p.meta.title,
                body: &p.body,
            })
            .collect();
        let found: Vec<Alike> = pairs(&texts)
            .into_iter()
            .filter(|pair| pair.why != Why::SameTitle && pair.shared >= NEARLY_ALL)
            .collect();
        for pair in found {
            if self.gone.contains(&pair.a) || self.gone.contains(&pair.b) {
                continue;
            }
            self.twin(&pair)?;
        }
        Ok(())
    }

    fn page(&self, path: &str) -> Option<&Page> {
        self.pages.iter().find(|p| p.meta.path == path)
    }

    fn twin(&mut self, pair: &Alike) -> Result<()> {
        let (Some(a), Some(b)) = (self.page(&pair.a), self.page(&pair.b)) else {
            return Ok(());
        };
        if of_a_row(&a.meta.title, &b.meta.title) {
            return Ok(());
        }
        let exact = to_the_letter(&a.body) == to_the_letter(&b.body);
        let (a, b) = (a.meta.clone(), b.meta.clone());
        let (used_a, used_b) = (self.is_used(&a)?, self.is_used(&b)?);
        // The one more depends on stays; then the longer, then the older.
        let weight = |meta: &NoteMeta, used: bool| {
            (
                self.kept.contains(&meta.path),
                self.has_sub_pages(meta),
                used,
                meta.kind == "page",
                meta.words,
            )
        };
        let (left, right) = (weight(&a, used_a), weight(&b, used_b));
        let older = (&a.created, &a.path) <= (&b.created, &b.path);
        let a_stays = left > right || (left == right && older);
        let (stays, going, going_used) = if a_stays {
            (a, b, used_b)
        } else {
            (b, a, used_a)
        };
        if self.kept.contains(&going.path)
            || self.has_sub_pages(&going)
            || self.held_by_a_lock(&going)
            || !covered(&going, &stays)
        {
            return Ok(());
        }
        self.gone.insert(going.path.clone());
        self.kept.insert(stays.path.clone());
        let title = &stays.title;
        if exact && !going_used {
            let why = format!("A second copy of “{title}”, and nothing links to it");
            self.add(why, What::Trash { path: going.path });
        } else {
            let why = if exact {
                format!("The same text as “{title}”; links to it go along")
            } else {
                format!("Nearly the same text as “{title}” ({}%)", pair.shared)
            };
            let from = vec![going.path];
            self.add(
                why,
                What::Merge {
                    into: stays.path,
                    from,
                },
            );
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::of_a_row;

    #[test]
    fn pages_of_a_row_are_not_copies() {
        assert!(of_a_row("Week 3", "Week 4"));
        assert!(of_a_row("2026-10-05 Meeting", "2026-10-12 Meeting"));
        assert!(!of_a_row("Plan", "Plan 2"));
        assert!(!of_a_row("Plan 2026", "Plan 2026"));
    }
}
