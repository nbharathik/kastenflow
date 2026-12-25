//! The changes of a plan side by side: two that are in each other's way, a
//! loop of pages inside pages, a page that would take others to the trash,
//! what each change needs, and the order they are made in. All of it is worked
//! out from which page is inside which; nothing is read or written here.

use std::collections::{BTreeSet, HashMap, HashSet};

use super::{NEW, PlanChange, What};

/// Which page is inside which, by path.
#[derive(Debug, Default)]
pub(crate) struct Tree {
    parent: HashMap<String, String>,
    children: HashMap<String, Vec<String>>,
}

impl Tree {
    /// From (page, the page it is inside) pairs.
    pub(crate) fn new(pairs: impl IntoIterator<Item = (String, String)>) -> Tree {
        let mut tree = Tree::default();
        for (page, parent) in pairs {
            tree.children
                .entry(parent.clone())
                .or_default()
                .push(page.clone());
            tree.parent.insert(page, parent);
        }
        tree
    }

    pub(crate) fn parent(&self, page: &str) -> Option<&str> {
        self.parent.get(page).map(String::as_str)
    }

    pub(crate) fn children(&self, page: &str) -> &[String] {
        self.children.get(page).map_or(&[], Vec::as_slice)
    }

    /// How many pages `page` is inside of, `up` telling the one above each.
    fn depth<'a>(page: &'a str, up: impl Fn(&'a str) -> Option<&'a str>) -> usize {
        let mut seen = HashSet::from([page]);
        let mut at = page;
        while let Some(above) = up(at).filter(|above| seen.insert(*above)) {
            at = above;
        }
        seen.len() - 1
    }
}

/// Why a change is not made; none while it stands.
pub(crate) type Why = Option<String>;

/// A change that is refused, by its place in the plan, and why.
pub(crate) type Refused = (usize, String);

/// The changes of one plan, to be judged side by side.
pub(crate) struct Together<'a> {
    pub changes: &'a [PlanChange],
    pub tree: &'a Tree,
    /// The title of a page, also of one the plan makes.
    pub title: &'a dyn Fn(&str) -> String,
    /// What each change says it needs, and the changes that make the pages it
    /// names, by place in the plan.
    pub said: &'a [BTreeSet<usize>],
}

impl<'a> Together<'a> {
    fn words(&self, index: usize) -> String {
        self.changes[index].words(self.title)
    }

    fn quoted(&self, page: &str) -> String {
        format!("“{}”", (self.title)(page))
    }

    fn standing(&self, why: &[Why]) -> Vec<usize> {
        (0..why.len()).filter(|i| why[*i].is_none()).collect()
    }

    /// Refuses what cannot be made beside the other changes that stand, until
    /// what stands can all be made together. `texts` tells the first change
    /// of those that stand whose text cannot be changed, and why.
    pub(crate) fn settle(&self, why: &mut [Why], texts: &dyn Fn(&[Why]) -> Option<Refused>) {
        loop {
            let mut refused = self.without_needs(why);
            for rule in [Self::twice, Self::goes, Self::looped, Self::taking] {
                if refused.is_empty() {
                    refused = rule(self, why);
                }
            }
            if refused.is_empty() {
                refused.extend(texts(why));
            }
            if refused.is_empty() {
                return;
            }
            for (index, words) in refused {
                why[index].get_or_insert(words);
            }
        }
    }

    fn without_needs(&self, why: &[Why]) -> Vec<Refused> {
        self.standing(why)
            .into_iter()
            .filter_map(|i| {
                let missing = self.said[i].iter().find(|n| why[**n].is_some())?;
                Some((i, self.needs_words(*missing)))
            })
            .collect()
    }

    /// Why a change is left out that needs the one at `missing`.
    pub(crate) fn needs_words(&self, missing: usize) -> String {
        format!(
            "It needs a change that is not made: {}",
            self.words(missing)
        )
    }

    /// Two changes that do the same to one page: the first stands.
    fn twice(&self, why: &[Why]) -> Vec<Refused> {
        let mut first: HashMap<(&str, &str), usize> = HashMap::new();
        let mut out = Vec::new();
        for i in self.standing(why) {
            let what = &self.changes[i].what;
            let mut does: Vec<(&str, &str)> = what
                .moved()
                .iter()
                .map(|page| ("moved", page.as_str()))
                .collect();
            match what {
                What::Rename { path, .. } => does.push(("renamed", path)),
                What::Split { path, .. } => does.push(("split", path)),
                What::Layout { path, .. } => does.push(("laid out", path)),
                _ => {}
            }
            let taken = does
                .iter()
                .find_map(|key| first.get(key).map(|other| (key, *other)));
            match taken {
                Some(((done, page), other)) => out.push((
                    i,
                    format!(
                        "{} is already {done} by another change: {}",
                        self.quoted(page),
                        self.words(other)
                    ),
                )),
                None => first.extend(does.into_iter().map(|key| (key, i))),
            }
        }
        out
    }

    /// A change that leans on a page another one takes away.
    fn goes(&self, why: &[Why]) -> Vec<Refused> {
        let standing = self.standing(why);
        let gone: HashMap<&str, usize> = standing
            .iter()
            .flat_map(|i| {
                self.changes[*i]
                    .what
                    .gone()
                    .iter()
                    .map(|p| (p.as_str(), *i))
            })
            .collect();
        standing
            .into_iter()
            .filter_map(|i| {
                let page = self.changes[i].what.leans_on()?;
                gone.get(page).filter(|by| **by != i)?;
                Some((
                    i,
                    format!("{} goes to the trash in this plan", self.quoted(page)),
                ))
            })
            .collect()
    }

    /// Where a change puts a page: the page, and the one it is then inside.
    /// A page the plan makes is named by its change.
    fn puts(&self, index: usize) -> Option<(String, Option<&'a str>)> {
        let change = &self.changes[index];
        match &change.what {
            What::NewPage { parent, .. } => {
                Some((format!("{NEW}{}", change.id), parent.as_deref()))
            }
            What::Nest { path, parent } => Some((path.clone(), parent.as_deref())),
            What::Move { path, .. } => Some((path.clone(), None)),
            _ => None,
        }
    }

    /// The page above each one the changes at `made` put somewhere.
    fn placed(&self, made: &[usize]) -> HashMap<String, (Option<&'a str>, usize)> {
        made.iter()
            .filter_map(|i| self.puts(*i).map(|(page, to)| (page, (to, *i))))
            .collect()
    }

    /// The changes on the way round when `page` is inside itself once those
    /// in `placed` are made; none when it is not.
    fn round(
        &self,
        page: &str,
        placed: &HashMap<String, (Option<&'a str>, usize)>,
    ) -> Option<Vec<String>> {
        let mut way = vec![page.to_owned()];
        loop {
            let at = way.last()?;
            let above = match placed.get(at) {
                Some((above, _)) => (*above)?,
                None => self.tree.parent(at)?,
            };
            if above == page {
                return Some(way);
            }
            if way.iter().any(|seen| seen == above) {
                return None;
            }
            way.push(above.to_owned());
        }
    }

    /// Pages that would end up inside themselves: the last change of each
    /// loop is refused.
    fn looped(&self, why: &[Why]) -> Vec<Refused> {
        let standing = self.standing(why);
        let placed = self.placed(&standing);
        for i in standing {
            let Some((page, _)) = self.puts(i) else {
                continue;
            };
            let Some(way) = self.round(&page, &placed) else {
                continue;
            };
            let last = way.iter().filter_map(|p| Some(placed.get(p)?.1)).max();
            let last = last.unwrap_or(i);
            let page = self.puts(last).map_or(page, |(page, _)| page);
            return vec![(
                last,
                format!("{} would end up inside itself", self.quoted(&page)),
            )];
        }
        Vec::new()
    }

    /// The change that takes each page somewhere else, or away.
    fn movers(&self, standing: &[usize]) -> HashMap<&'a str, usize> {
        standing
            .iter()
            .flat_map(|i| {
                self.changes[*i]
                    .what
                    .moved()
                    .iter()
                    .map(|p| (p.as_str(), *i))
            })
            .collect()
    }

    /// A page that goes while the plan says nothing of a page inside it.
    /// Nothing goes to the trash that the plan does not name, and no page is
    /// left inside one that is gone.
    fn taking(&self, why: &[Why]) -> Vec<Refused> {
        let standing = self.standing(why);
        let movers = self.movers(&standing);
        let mut out = Vec::new();
        for i in &standing {
            for page in self.changes[*i].what.gone() {
                let held = self
                    .tree
                    .children(page)
                    .iter()
                    .filter(|child| movers.get(child.as_str()).is_none_or(|by| by == i))
                    .count();
                let pages = match held {
                    0 => continue,
                    1 => "a sub-page".to_owned(),
                    n => format!("{n} sub-pages"),
                };
                // A merge may take several pages: say which one it is.
                let it = match self.changes[*i].what {
                    What::Trash { .. } => "It".to_owned(),
                    _ => self.quoted(page),
                };
                out.push((
                    *i,
                    format!("{it} has {pages} that no change moves or puts in the trash"),
                ));
                break;
            }
        }
        // Two that each wait for the other to take a sub-page out.
        if out.is_empty()
            && let Err(stuck) = self.removals(&standing)
        {
            out.push((
                stuck,
                "Its pages are inside pages that another change takes away".to_owned(),
            ));
        }
        out
    }

    /// What the change needs besides what it says: the changes that take the
    /// sub-pages out of a page that goes, and those that keep a page from
    /// ending up inside itself.
    pub(crate) fn needs(&self, why: &[Why]) -> Vec<BTreeSet<usize>> {
        let standing = self.standing(why);
        let movers = self.movers(&standing);
        let all = self.placed(&standing);
        let mut needs = self.said.to_vec();
        for i in &standing {
            for page in self.changes[*i].what.gone() {
                for child in self.tree.children(page) {
                    needs[*i].extend(movers.get(child.as_str()).filter(|by| *by != i));
                }
            }
            let Some((page, _)) = self.puts(*i) else {
                continue;
            };
            // Made alone, with what it needs so far, is it a loop? Then one of
            // the pages on the way round has to go somewhere else first.
            let mut made: Vec<usize> = vec![*i];
            while let Some(way) = self.round(&page, &self.placed(&made)) {
                let next = way
                    .iter()
                    .filter_map(|p| Some(all.get(p)?.1))
                    .find(|by| !made.contains(by));
                let Some(next) = next else {
                    break;
                };
                made.push(next);
                needs[*i].insert(next);
            }
        }
        needs
    }

    /// The changes that take pages away, so that each finds its sub-pages
    /// gone; or one that cannot be put in such an order.
    fn removals(&self, standing: &[usize]) -> Result<Vec<usize>, usize> {
        let movers = self.movers(standing);
        let removes = |i: &usize| !self.changes[*i].what.gone().is_empty();
        let mut left: Vec<usize> = standing.iter().copied().filter(removes).collect();
        let mut out = Vec::with_capacity(left.len());
        while !left.is_empty() {
            let free = left.iter().position(|i| {
                self.changes[*i].what.gone().iter().all(|page| {
                    self.tree.children(page).iter().all(|child| {
                        movers
                            .get(child.as_str())
                            .is_none_or(|by| by == i || !left.contains(by))
                    })
                })
            });
            match free {
                Some(at) => out.push(left.remove(at)),
                None => return Err(left[left.len() - 1]),
            }
        }
        Ok(out)
    }

    /// The changes that stand in the order they are made. Text comes before a
    /// page is split, so that words and tasks are still where they were seen;
    /// pages get their names before they move, and pages go last, when what
    /// was in them is out.
    pub(crate) fn order(&self, why: &[Why]) -> Vec<usize> {
        let standing = self.standing(why);
        let placed = self.placed(&standing);
        let after = |page: &str| {
            let above = |at: &str| match placed.get(at) {
                Some((above, _)) => above.map(str::to_owned),
                None => self.tree.parent(at).map(str::to_owned),
            };
            let mut depth = 0;
            let mut at = page.to_owned();
            // What stands has no loop, but the vault may hold one.
            while depth <= self.changes.len() + 1_000
                && let Some(next) = above(&at)
            {
                depth += 1;
                at = next;
            }
            depth
        };
        let before =
            |page: &str| Tree::depth(page, |at| self.tree.parent.get(at).map(|p| p.as_str()));
        let removals = self.removals(&standing).unwrap_or_default();
        let mut order = standing;
        order.sort_by_key(|i| {
            let change = &self.changes[*i];
            let (step, place) = match &change.what {
                What::NewPage { .. } => (0, after(&format!("{NEW}{}", change.id))),
                What::Link { .. } | What::FixLink { .. } | What::LiftTasks { .. } => (1, 0),
                What::Split { .. } => (2, 0),
                What::Tag { .. } => (3, 0),
                What::Layout { .. } => (4, 0),
                What::Rename { .. } => (5, 0),
                // Out of its page first, so that it does not go along when
                // that page moves to another project.
                What::Nest { parent: None, .. } => (6, 0),
                What::Move { path, .. } => (7, before(path)),
                // The page it goes inside is where it will stay by then.
                What::Nest { path, .. } => (8, after(path)),
                What::Merge { .. } | What::Trash { .. } => (
                    9,
                    removals
                        .iter()
                        .position(|r| r == i)
                        .unwrap_or(removals.len()),
                ),
            };
            (step, place, *i)
        });
        order
    }
}
