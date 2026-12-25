//! A deck made from a page, held against the page as it reads now: which slides are older than their page, which a
//! person changed since, which sections have no slide yet and which are gone. Nothing is changed here; the operation
//! `update_talk_slides` does what is picked.
//!
//! A slide is found again by the heading it was made from, by which of the headings with those words it is, and by its
//! part. A heading that was renamed is found by its place between the ones that were not.

use std::collections::{HashMap, HashSet};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::remake::remade;
use super::{Maker, SlideKind, TalkPage, TalkSlide, made_of, plan};
use crate::ids::IdGen;
use crate::model::{Deck, PageTalk, Slide};
use crate::page::Sizes;

model! {
    /// How a slide stands with the page it was made from.
    #[derive(Copy)]
    #[serde(rename_all = "camelCase")]
    pub enum TalkState {
        /// The page's words changed, and the slide is as it was made.
        Update,
        /// The page's words changed, and a person changed the slide too.
        Edited,
        /// A section of the page that has no slide.
        New,
        /// The section the slide was made from is not in the page any more.
        Gone,
    }

    /// One thing that differs between a deck and the page it was made from.
    #[serde(rename_all = "camelCase")]
    pub struct TalkChange {
        /// Names the change to `update_talk_slides`. It says the state too, so a slide that was changed by hand after it was looked at is not taken for one that was not.
        pub key: String,
        /// The slide of the deck; absent for a new one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub slide: Option<String>,
        /// The slide a new one goes after; absent when it goes before the others of its page.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub after: Option<String>,
        pub state: TalkState,
        /// The heading, as the page has it now, or had it for a slide whose section is gone.
        pub title: String,
        /// The slide as the page would make it now; absent when its section is gone.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub made: Option<Slide>,
    }
}

/// A heading as slides remember it: its words, case aside, and which of the headings with those words it is.
type Name = (String, usize);

/// The slides of the deck that came from one section of the page.
struct Held<'a> {
    name: Name,
    slides: Vec<(&'a Slide, &'a PageTalk)>,
    /// Put aside in the archive: it has no place in the order, and nothing is offered for it.
    aside: bool,
    /// Its page let go of it before, and the person kept it.
    let_go: bool,
}

/// Whether some slides of the deck are those of a section of the page.
type Rule<'a> = &'a dyn Fn(&Held, &Section) -> bool;

/// One section of the page as it is now: the slides `from..to` of the plan.
struct Section {
    name: Name,
    from: usize,
    to: usize,
}

/// A deck and a page side by side.
pub(crate) struct Matched {
    pub plan: Vec<TalkSlide>,
    /// Each slide of the deck that came from the page, in the deck's order, with the slide of the plan it is.
    pub slides: Vec<(String, Option<usize>)>,
    /// The slides of the plan that are in the deck or its archive.
    pub taken: HashSet<usize>,
}

/// The heading a slide of the plan remembers: none for the page's own title (see `Maker::remembering`).
pub(crate) fn heading_of(slide: &TalkSlide) -> &str {
    if slide.section == 0 || slide.kind == SlideKind::Title {
        ""
    } else {
        &slide.heading
    }
}

fn sections(plan: &[TalkSlide]) -> Vec<Section> {
    let mut out: Vec<Section> = Vec::new();
    for (at, slide) in plan.iter().enumerate() {
        let name = (heading_of(slide).to_lowercase(), slide.nth);
        match out.last_mut() {
            Some(last) if plan[last.from].section == slide.section && last.name == name => {
                last.to = at + 1;
            }
            _ => out.push(Section {
                name,
                from: at,
                to: at + 1,
            }),
        }
    }
    out
}

/// Makes slides that go with the ones `deck` has, and says which page they are from.
pub(crate) fn maker_for(deck: &Deck, page: &str) -> (Maker, TalkPage) {
    let known = deck.slides.iter().filter_map(|s| s.talk.as_ref());
    let id = known.filter(|t| t.page == page).find_map(|t| t.id.clone());
    let from = TalkPage {
        page: page.to_owned(),
        id,
        title: String::new(),
    };
    (Maker::new(deck.theme.clone(), deck.size.clone()), from)
}

/// The page a deck was made from, when nobody says which: the one its first such slide remembers.
pub(crate) fn page_of(deck: &Deck) -> Option<String> {
    let talk = |s: &Slide| s.talk.as_ref().map(|t| t.page.clone());
    deck.slides.iter().find_map(talk)
}

fn held<'a>(deck: &'a Deck, page: &str) -> Vec<Held<'a>> {
    let mut out: Vec<Held<'a>> = Vec::new();
    let flow = deck.slides.iter().map(|s| (s, false));
    let archive = deck.archive.iter().map(|a| (&a.slide, true));
    for (slide, aside) in flow.chain(archive) {
        let Some(talk) = slide.talk.as_ref().filter(|t| t.page == page) else {
            continue;
        };
        let name = (talk.section.to_lowercase(), talk.nth);
        match out.iter_mut().find(|h| h.name == name && h.aside == aside) {
            Some(held) => {
                held.let_go &= talk.hash.is_empty();
                held.slides.push((slide, talk));
            }
            None => out.push(Held {
                name,
                slides: vec![(slide, talk)],
                aside,
                let_go: talk.hash.is_empty(),
            }),
        }
    }
    out
}

/// The words of a slide of the deck and of one of the plan, to tell which of several renamed sections it is.
fn words(texts: impl Iterator<Item = String>) -> HashSet<String> {
    texts
        .flat_map(|t| {
            t.split(|c: char| !c.is_alphanumeric())
                .filter(|w| w.chars().count() > 3)
                .map(str::to_lowercase)
                .collect::<Vec<_>>()
        })
        .collect()
}

fn words_held(held: &Held) -> HashSet<String> {
    fn texts(elements: &[crate::model::Element], out: &mut Vec<String>) {
        for element in elements {
            out.extend(element.text().map(|t| t.plain_text()));
            texts(element.children(), out);
        }
    }
    let mut all = Vec::new();
    for (slide, _) in &held.slides {
        texts(&slide.elements, &mut all);
        all.push(slide.notes.clone());
    }
    words(all.into_iter())
}

fn words_planned(plan: &[TalkSlide]) -> HashSet<String> {
    words(plan.iter().flat_map(|s| {
        s.shows
            .iter()
            .cloned()
            .chain([s.heading.clone(), s.notes.clone()])
    }))
}

/// Which section each of `run` became, among the sections `free`, both in order. As many of both are the same ones
/// renamed; else each takes the next one that shares most of its words.
fn renamed(
    held: &[Held],
    run: &[usize],
    free: &[usize],
    plan: &[TalkSlide],
    all: &[Section],
) -> Vec<(usize, usize)> {
    if run.len() == free.len() {
        return run.iter().copied().zip(free.iter().copied()).collect();
    }
    let mut out = Vec::new();
    let mut next = 0;
    for &h in run {
        let mine = words_held(&held[h]);
        let alike = |section: usize| {
            let theirs = words_planned(&plan[all[section].from..all[section].to]);
            let least = mine.len().min(theirs.len()).max(1);
            mine.intersection(&theirs).count() * 2 >= least && !theirs.is_empty()
        };
        if let Some(n) = (next..free.len()).find(|&n| alike(free[n])) {
            out.push((h, free[n]));
            next = n + 1;
        }
    }
    out
}

/// Finds each slide that came from `page` in the page's plan.
pub(crate) fn matched(deck: &Deck, page: &str, plan: Vec<TalkSlide>) -> Matched {
    let held = held(deck, page);
    let all = sections(&plan);
    let mut to: Vec<Option<usize>> = vec![None; held.len()];
    let mut used: HashSet<(usize, bool)> = HashSet::new();
    let unchanged = |h: &Held, s: &Section| {
        h.slides
            .iter()
            .any(|(_, talk)| plan[s.from..s.to].iter().any(|p| p.hash == talk.hash))
    };
    // The same heading: first the ones that also say what they said, since a heading added above another with the same
    // words moves its number; then by number; then whatever is left with those words.
    let rules: [Rule; 4] = [
        &|h, s| h.name == s.name && unchanged(h, s),
        &|h, s| h.name.0 == s.name.0 && unchanged(h, s),
        &|h, s| h.name == s.name,
        &|h, s| h.name.0 == s.name.0,
    ];
    for rule in rules {
        for (h, one) in held.iter().enumerate() {
            if to[h].is_some() {
                continue;
            }
            let found =
                (0..all.len()).find(|&s| !used.contains(&(s, one.aside)) && rule(one, &all[s]));
            if let Some(s) = found {
                to[h] = Some(s);
                used.insert((s, one.aside));
            }
        }
    }
    // Another heading: what stands between the same neighbours in the deck and in the page.
    let flow: Vec<usize> = (0..held.len())
        .filter(|&h| !held[h].aside && !(held[h].let_go && to[h].is_none()))
        .collect();
    let mut at = 0;
    while at < flow.len() {
        if to[flow[at]].is_some() {
            at += 1;
            continue;
        }
        let end = (at..flow.len())
            .find(|&n| to[flow[n]].is_some())
            .unwrap_or(flow.len());
        let low = at
            .checked_sub(1)
            .and_then(|n| to[flow[n]])
            .map_or(0, |s| s + 1);
        let high = flow.get(end).and_then(|&h| to[h]).unwrap_or(all.len());
        let free: Vec<usize> = (low..high)
            .filter(|s| !used.contains(&(*s, false)) && !used.contains(&(*s, true)))
            .collect();
        for (h, s) in renamed(&held, &flow[at..end], &free, &plan, &all) {
            to[h] = Some(s);
            used.insert((s, false));
        }
        at = end;
    }
    let mut found: HashMap<&str, usize> = HashMap::new();
    let mut taken = HashSet::new();
    for (one, section) in held.iter().zip(&to) {
        let Some(section) = section.map(|s| &all[s]) else {
            continue;
        };
        for (slide, talk) in &one.slides {
            // The page's title may have parts under another name, so the first of a section need not be part 0.
            let Some(entry) = (section.from + talk.part).checked_sub(plan[section.from].part)
            else {
                continue;
            };
            if (section.from..section.to).contains(&entry) {
                found.insert(&slide.id, entry);
                taken.insert(entry);
            }
        }
    }
    let slides = deck
        .slides
        .iter()
        .filter(|s| s.talk.as_ref().is_some_and(|t| t.page == page))
        .map(|s| (s.id.clone(), found.get(s.id.as_str()).copied()))
        .collect();
    Matched {
        plan,
        slides,
        taken,
    }
}

/// The key of a change: what it is, and of which slide or section.
fn key(state: TalkState, what: &str) -> String {
    let word = match state {
        TalkState::Update => "update",
        TalkState::Edited => "edited",
        TalkState::New => "new",
        TalkState::Gone => "gone",
    };
    format!("{word}:{what}")
}

/// A change with the slide of the plan it is about, before anything is drawn.
#[derive(Clone, Debug)]
pub(crate) struct Difference {
    pub key: String,
    pub slide: Option<String>,
    pub after: Option<String>,
    pub state: TalkState,
    pub entry: Option<usize>,
}

/// What differs, in the order of the deck, new slides where they would go.
pub(crate) fn differences(deck: &Deck, matched: &Matched) -> Vec<Difference> {
    let Matched {
        plan,
        slides,
        taken,
    } = matched;
    let mut last: HashMap<usize, &str> = HashMap::new();
    for (id, entry) in slides {
        if let Some(entry) = entry {
            last.insert(*entry, id);
        }
    }
    // A page none of whose slides are here has nothing to add to.
    if slides.is_empty() {
        return Vec::new();
    }
    let new: Vec<Difference> = (0..plan.len())
        .filter(|at| !taken.contains(at))
        .map(|at| Difference {
            key: key(
                TalkState::New,
                &format!(
                    "{}#{}.{}",
                    heading_of(&plan[at]),
                    plan[at].nth,
                    plan[at].part
                ),
            ),
            slide: None,
            after: (0..at)
                .rev()
                .find_map(|before| last.get(&before).map(|id| (*id).to_owned())),
            state: TalkState::New,
            entry: Some(at),
        })
        .collect();
    let added = |after: Option<&str>| {
        new.iter()
            .filter(|d| d.after.as_deref() == after)
            .cloned()
            .collect::<Vec<_>>()
    };
    let mut out = added(None);
    for (id, entry) in slides {
        let slide = deck.slide(id);
        if let Some((slide, talk)) = slide.and_then(|s| Some((s, s.talk.as_ref()?)))
            && let Some(state) = state_of(slide, talk, entry.map(|at| &plan[at]))
        {
            out.push(Difference {
                key: key(state, id),
                slide: Some(id.clone()),
                after: None,
                state,
                entry: *entry,
            });
        }
        out.extend(added(Some(id)));
    }
    out
}

fn state_of(slide: &Slide, talk: &PageTalk, entry: Option<&TalkSlide>) -> Option<TalkState> {
    match entry {
        // The person was told that the section is gone, and kept the slide.
        None => (!talk.hash.is_empty()).then_some(TalkState::Gone),
        Some(entry) if entry.hash == talk.hash => None,
        Some(_) if made_of(slide) == talk.made => Some(TalkState::Update),
        Some(_) => Some(TalkState::Edited),
    }
}

/// What differs between the deck and the page whose whole Markdown is `markdown`, called `title`. `page` is the page as
/// the slides name it; the one the first of them names when absent. Slides that came from no page are never listed.
pub fn changes(
    deck: &Deck,
    markdown: &str,
    title: &str,
    page: Option<&str>,
    sizes: &Sizes,
) -> Vec<TalkChange> {
    let Some(page) = page.map(str::to_owned).or_else(|| page_of(deck)) else {
        return Vec::new();
    };
    let matched = matched(deck, &page, plan(markdown, title));
    let found = differences(deck, &matched);
    if found.is_empty() {
        return Vec::new();
    }
    let (maker, from) = maker_for(deck, &page);
    // The same ids each time, so that a view that is drawn again does not start over.
    let mut ids = IdGen::new(1);
    found
        .into_iter()
        .map(|d| {
            let old = d.slide.as_deref().and_then(|id| deck.slide(id));
            let entry = d.entry.map(|at| &matched.plan[at]);
            let title = match (entry, old.and_then(|s| s.talk.as_ref())) {
                (Some(entry), _) => entry.heading.clone(),
                (None, Some(talk)) => talk.section.clone(),
                (None, None) => String::new(),
            };
            let made = entry.map(|entry| {
                let fresh = maker.remembering(entry, &from, sizes);
                match old {
                    Some(old) => remade(old, fresh, &mut ids),
                    None => fresh,
                }
            });
            TalkChange {
                key: d.key,
                slide: d.slide,
                after: d.after,
                state: d.state,
                title,
                made,
            }
        })
        .collect()
}

/// How many slides stand how, without making any: for a line that only says so.
pub fn standing(
    deck: &Deck,
    markdown: &str,
    title: &str,
    page: &str,
) -> Vec<(TalkState, Option<String>, String, String)> {
    let matched = matched(deck, page, plan(markdown, title));
    differences(deck, &matched)
        .into_iter()
        .map(|d| {
            let title = d
                .entry
                .map(|at| matched.plan[at].heading.clone())
                .unwrap_or_default();
            (d.state, d.slide, d.key, title)
        })
        .collect()
}
