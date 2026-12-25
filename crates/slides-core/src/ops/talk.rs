//! Bringing the slides of a deck that was made from a page up to date with the page, as a person picked them. What
//! differs is worked out by `talk::changes`; this does it, in one step.

use std::collections::{BTreeMap, HashSet};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::archive::pass_sections_on;
use super::slides::after_stack;
use super::{Cx, Op, Scope, op_types};
use crate::error::{Error, Result};
use crate::ids::SLIDE;
use crate::model::Deck;
use crate::page::Sizes;
use crate::talk::{TalkState, differences, heading_of, maker_for, matched, page_of, plan, remade};

op_types! {
    /// Brings slides that were made from a page up to date with the page as it reads now.
    pub struct UpdateTalkSlides {
        /// The page's Markdown, as the host reads it now.
        pub markdown: String,
        /// What the page is called now.
        #[serde(default)]
        pub title: String,
        /// The page, as the slides name it; the one the first of them names when absent.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub page: Option<String>,
        /// The changes to make, by their keys: a slide is made again, a new one added, one whose section is gone deleted.
        #[serde(default)]
        pub keys: Vec<String>,
        /// The changes to leave: the slide stays as it is, and is not offered again until the page changes again.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        pub keep: Vec<String>,
        /// The size in pixels of each picture the page shows, by its path, so pictures keep their shape.
        #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
        pub sizes: Sizes,
    }

    pub struct UpdatedTalkSlides {
        /// The slides made again.
        pub updated: Vec<String>,
        /// The new slides.
        pub added: Vec<String>,
        /// The slides that were deleted.
        pub removed: Vec<String>,
        /// The slides kept as they are.
        pub kept: Vec<String>,
        /// The keys that name no change any more, such as a slide changed by hand since it was looked at. Nothing was done for them.
        pub skipped: Vec<String>,
    }
}

impl Op for UpdateTalkSlides {
    type Output = UpdatedTalkSlides;
    const NAME: &'static str = "update_talk_slides";
    const ABOUT: &'static str = "Bring slides that were made from a page up to date with it. `keys` names the changes to make: `update:<slide>` for a slide whose page words changed, `edited:<slide>` for one that was changed by hand too (its content is replaced), `new:<section>` for a section with no slide yet, `gone:<slide>` to delete one whose section is no longer in the page. A slide keeps its id, comments, steps, transition and whether it is hidden. `keep` names changes to leave alone until the page changes again. Slides that were not made from the page are never touched.";

    fn scope(&self, _: &Deck) -> Scope {
        // Any slide of the page may be made again, and the one that comes to stand first may lose its backup flag.
        Scope {
            theme: false,
            ..Scope::everything()
        }
    }

    fn run(self, cx: &mut Cx) -> Result<UpdatedTalkSlides> {
        let mut out = UpdatedTalkSlides {
            updated: Vec::new(),
            added: Vec::new(),
            removed: Vec::new(),
            kept: Vec::new(),
            skipped: Vec::new(),
        };
        let page = self
            .page
            .or_else(|| page_of(cx.deck))
            .ok_or_else(|| Error::refused("No slide of this deck was made from a page."))?;
        let found = matched(cx.deck, &page, plan(&self.markdown, &self.title));
        let all = differences(cx.deck, &found);
        let known: HashSet<&str> = all.iter().map(|d| d.key.as_str()).collect();
        let unknown = |key: &&String| !known.contains(key.as_str());
        out.skipped = self
            .keys
            .iter()
            .chain(&self.keep)
            .filter(unknown)
            .cloned()
            .collect();
        let picked: HashSet<&str> = self.keys.iter().map(String::as_str).collect();
        let left: HashSet<&str> = self.keep.iter().map(String::as_str).collect();
        if !all
            .iter()
            .any(|d| picked.contains(d.key.as_str()) || left.contains(d.key.as_str()))
        {
            return Ok(out);
        }

        let (maker, from) = maker_for(cx.deck, &page);
        let mut taken = cx.deck.taken_slide_ids();
        let first = cx
            .deck
            .slides
            .iter()
            .position(|s| s.talk.as_ref().is_some_and(|t| t.page == page))
            .unwrap_or(0);
        // The new slides in front, and after each slide, so that several in one place stay in the page's order.
        let mut in_front = first;
        let mut tail: BTreeMap<String, String> = BTreeMap::new();
        for change in &all {
            let chosen = picked.contains(change.key.as_str());
            if !chosen && !left.contains(change.key.as_str()) {
                continue;
            }
            match (change.state, &change.slide, change.entry) {
                (TalkState::New, _, Some(at)) if chosen => {
                    let mut slide = maker.remembering(&found.plan[at], &from, &self.sizes);
                    slide.id = cx.ids.fresh(SLIDE, |id| taken.contains(id));
                    taken.insert(slide.id.clone());
                    let to = match &change.after {
                        Some(after) => {
                            let before = tail.get(after).unwrap_or(after);
                            let place = cx
                                .deck
                                .index_of(before)
                                .ok_or_else(|| Error::no_slide(before))?;
                            tail.insert(after.clone(), slide.id.clone());
                            after_stack(cx.deck, place)
                        }
                        None => {
                            in_front += 1;
                            in_front - 1
                        }
                    };
                    out.added.push(slide.id.clone());
                    cx.deck.slides.insert(to, slide);
                }
                // A new section that is not wanted has no slide to remember that.
                (TalkState::New, ..) => {}
                (TalkState::Update | TalkState::Edited, Some(id), Some(at)) if chosen => {
                    let place = cx.deck.index_of(id).ok_or_else(|| Error::no_slide(id))?;
                    let fresh = maker.remembering(&found.plan[at], &from, &self.sizes);
                    let slide = remade(&cx.deck.slides[place], fresh, cx.ids);
                    cx.deck.slides[place] = slide;
                    out.updated.push(id.clone());
                }
                (TalkState::Gone, Some(id), _) if chosen => out.removed.push(id.clone()),
                (_, Some(id), _) => {
                    let talk = cx.deck.slide_mut(id).and_then(|s| s.talk.as_mut());
                    if let Some(talk) = talk {
                        // No words are the words of a section that is gone.
                        talk.hash = change
                            .entry
                            .map(|at| found.plan[at].hash.clone())
                            .unwrap_or_default();
                        if let Some(now) = change.entry.map(|at| &found.plan[at]) {
                            heading_of(now).clone_into(&mut talk.section);
                            talk.nth = now.nth;
                        }
                    }
                    out.kept.push(id.clone());
                }
                _ => {}
            }
        }
        if !out.removed.is_empty() {
            let gone: HashSet<&String> = out.removed.iter().collect();
            if cx.deck.slides.iter().all(|s| gone.contains(&s.id)) {
                return Err(Error::refused("A deck keeps at least one slide."));
            }
            pass_sections_on(cx.deck, &gone);
            cx.deck.slides.retain(|s| !gone.contains(&s.id));
        }
        if let Some(first) = cx.deck.slides.first_mut() {
            first.backup = false;
        }
        // A heading added above another with the same words moves its number: the slides follow, so that the next look
        // finds them again.
        for (id, entry) in &found.slides {
            let Some(at) = *entry else { continue };
            let nth = found.plan[at].nth;
            let heading = heading_of(&found.plan[at]).to_lowercase();
            if let Some(talk) = cx.deck.slide_mut(id).and_then(|s| s.talk.as_mut())
                && talk.nth != nth
                && talk.section.to_lowercase() == heading
            {
                talk.nth = nth;
            }
        }
        Ok(out)
    }
}
