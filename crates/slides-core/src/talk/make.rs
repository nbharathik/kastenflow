//! The slides of a talk as real slides of a deck: a layout chosen by what there is to show, its slots filled, and
//! every page gets the same slide from the same words, whoever asks.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::pictures::{Place, fit_slot, size_of, thing};
use super::plan::{SlideKind, TalkSlide, seed};
use super::read::is_quotation;
use crate::arrange::{
    Look, Piece, are_explained, are_short, arrange, as_lead, entries, figure, ideas_of, pick,
    quotation,
};
use crate::error::{Error, Result};
use crate::ids::{DECK, IdGen};
use crate::model::{
    Background, Deck, Element, Extra, FORMAT_NAME, ListKind, PageTalk, Paragraph, Present, Run,
    Size, Slide, Text, TextFit, Theme,
};
use crate::ops::{assign_ids, cite_from_words, placeholder_element};
use crate::page::{self, Block, Sizes, fingerprint, text_paragraphs};
use crate::parts::{self, PartItem, PartKind};
use crate::resolve::Rect;
use crate::themes;

/// The look that shows the words as they are written, with no layout chosen for them.
const PLAIN: &str = "plain";

/// Another way to show a slide of a talk.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct TalkLook {
    /// What the page keeps for it; empty for the look the slide has by itself.
    pub look: String,
    pub label: String,
    pub hint: String,
    pub slide: Slide,
}

/// The page a deck is made from.
#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct TalkPage {
    pub page: String,
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub title: String,
}

/// Makes the slides of talks in one theme.
pub struct Maker {
    theme: Theme,
    size: Size,
}

/// What some slide says and how it looks, as a fingerprint: a slide that no longer has the one it was made with was
/// changed by hand. What a person adds round it (a comment, a tag, that it is hidden) is not a change of it, and nor is
/// the mark that says an assistant made it.
pub fn made_of(slide: &Slide) -> String {
    let mut value = serde_json::to_value(slide).unwrap_or(Value::Null);
    if let Value::Object(map) = &mut value {
        for key in [
            "id",
            "talk",
            "comments",
            "tags",
            "hidden",
            "backup",
            "transition",
            crate::marks::KEY,
        ] {
            map.remove(key);
        }
    }
    fingerprint(&value.to_string())
}

/// Whether a list is pairs, a name and what is said about it, which are easier to read with the name in bold.
fn embolden(paragraphs: &mut [Paragraph]) {
    let first: Vec<Paragraph> = paragraphs
        .iter()
        .filter(|p| p.level.unwrap_or(0) == 0)
        .cloned()
        .collect();
    let pairs = first.len() > 1
        && first.iter().all(|p| {
            entries(&[Paragraph {
                list: Some(ListKind::Bullet),
                ..p.clone()
            }])
            .is_some_and(|items| items.len() == 1 && items[0].text.is_some())
        });
    if !pairs {
        return;
    }
    for paragraph in paragraphs.iter_mut().filter(|p| p.level.unwrap_or(0) == 0) {
        let Some(run) = paragraph.runs.first_mut() else {
            continue;
        };
        if run.bold {
            continue;
        }
        if let Some(at) = run.t.find(": ") {
            let rest = Run {
                t: run.t.split_off(at + 1),
                ..run.clone()
            };
            run.bold = true;
            paragraph.runs.insert(1, rest);
        }
    }
}

/// A slide being put together.
struct Bench<'a> {
    place: Place<'a>,
    slide: Slide,
    ids: IdGen,
    used: HashSet<String>,
}

impl Bench<'_> {
    fn rect(&self, role: &str) -> Option<Rect> {
        let def = self
            .place
            .theme
            .layout(&self.slide.layout)?
            .placeholder(role)?;
        Some(Rect {
            x: def.x,
            y: def.y,
            w: def.w,
            h: def.h,
        })
    }

    /// Words in the slot `role`; nothing when there are none, or no such slot.
    fn words(&mut self, role: &str, paragraphs: Vec<Paragraph>) {
        let layout = self.place.theme.layout(&self.slide.layout);
        let Some(def) = layout.and_then(|l| l.placeholder(role)) else {
            return;
        };
        if paragraphs.iter().all(|p| p.runs.is_empty()) {
            return;
        }
        let mut element = placeholder_element(def, String::new(), Some("."));
        if let Element::Text(t) = &mut element {
            t.text = Text {
                fit: Some(TextFit::Shrink),
                ..Text::from_paragraphs(paragraphs)
            };
        }
        self.add(element);
    }

    fn add(&mut self, element: Element) {
        let mut one = [element];
        assign_ids(&mut one, &mut self.used, &mut self.ids, true);
        self.slide.elements.extend(one);
    }

    fn picture(&mut self, role: &str, block: &Block) {
        let (Some(slot), Block::Image { src, alt }) = (self.rect(role), block) else {
            return;
        };
        let layout = self.place.theme.layout(&self.slide.layout);
        let Some(def) = layout.and_then(|l| l.placeholder(role)) else {
            return;
        };
        let mut element = placeholder_element(def, String::new(), None);
        if let Element::Image(image) = &mut element {
            image.src = src.clone();
            image.base.alt = Some(alt.trim().to_owned()).filter(|a| !a.is_empty());
            fit_slot(image, size_of(src, self.place.sizes), slot);
        }
        self.add(element);
    }

    fn part(&mut self, kind: PartKind, items: &[PartItem]) {
        let (theme, size) = (self.place.theme, self.place.size);
        let room = parts::room(theme, (size.w, size.h));
        self.add(parts::part(theme, kind, items, room));
    }

    fn thing(&mut self, block: &Block, room: Rect) {
        if let Some(element) = thing(&self.place, block, room, &mut self.ids) {
            self.add(element);
        }
    }
}

/// What a slide shows, sorted.
struct Shown {
    /// The words, a list for each column when there are columns.
    words: Vec<Vec<Paragraph>>,
    blocks: Vec<Block>,
    media: Option<Block>,
}

impl Shown {
    fn of(slide: &TalkSlide) -> Shown {
        let mut words: Vec<Vec<Paragraph>> = vec![Vec::new()];
        let mut blocks = Vec::new();
        let mut media = None;
        for (n, markdown) in slide.shows.iter().enumerate() {
            let read = page::blocks(markdown);
            if slide.columns.contains(&n) && !words.last().is_none_or(Vec::is_empty) {
                words.push(Vec::new());
            }
            if let Some(column) = words.last_mut() {
                column.extend(text_paragraphs(&read));
            }
            for block in read {
                match block {
                    // A deck keeps only the pictures of its host.
                    Block::Image { ref src, .. } if page::is_remote(src) => {}
                    Block::Image { .. }
                    | Block::Table { .. }
                    | Block::Code { .. }
                    | Block::Math { .. } => {
                        media.get_or_insert(block);
                    }
                    other => blocks.push(other),
                }
            }
        }
        words.retain(|w| !w.is_empty());
        Shown {
            words,
            blocks,
            media,
        }
    }

    fn all(&self) -> Vec<Paragraph> {
        self.words.concat()
    }

    /// The same with lines like "Name: a few words" as the points of a list, which is what they are laid out as. None
    /// when they are no such lines.
    fn paired(&self) -> Option<Shown> {
        let [words] = self.words.as_slice() else {
            return None;
        };
        if words.len() < 2 || words.iter().any(|p| p.list.is_some()) {
            return None;
        }
        let points: Vec<Paragraph> = words
            .iter()
            .map(|p| Paragraph {
                list: Some(ListKind::Bullet),
                ..p.clone()
            })
            .collect();
        are_explained(&entries(&points)?).then(|| Shown {
            words: vec![points],
            blocks: self.blocks.clone(),
            media: self.media.clone(),
        })
    }

    /// Two headings of a lower level, each with words under it, and nothing before the first.
    fn compared(&self) -> Option<[(Vec<Paragraph>, Vec<Paragraph>); 2]> {
        let heads: Vec<usize> = self
            .blocks
            .iter()
            .enumerate()
            .filter(|(_, b)| matches!(b, Block::Heading { .. }))
            .map(|(n, _)| n)
            .collect();
        let [0, second] = heads.as_slice() else {
            return None;
        };
        let side = |blocks: &[Block]| {
            let name = match &blocks[0] {
                Block::Heading { runs, .. } => vec![Paragraph {
                    runs: runs.clone(),
                    ..Paragraph::plain("")
                }],
                _ => Vec::new(),
            };
            (name, text_paragraphs(&blocks[1..]))
        };
        let (a, b) = (side(&self.blocks[..*second]), side(&self.blocks[*second..]));
        (!a.1.is_empty() && !b.1.is_empty()).then_some([a, b])
    }
}

/// Words set in the caption's own style: whatever they were in the page.
fn caption(paragraphs: &[Paragraph]) -> Vec<Paragraph> {
    paragraphs
        .iter()
        .map(|p| Paragraph {
            runs: p.runs.clone(),
            ..Paragraph::plain("")
        })
        .collect()
}

impl Maker {
    pub fn new(theme: Theme, size: Size) -> Maker {
        Maker { theme, size }
    }

    /// A maker in a built-in theme, for wide slides.
    pub fn named(theme: &str) -> Result<Maker> {
        let size = Size {
            w: crate::units::SLIDE_WIDTH,
            h: crate::units::SLIDE_HEIGHT,
            extra: Extra::new(),
        };
        let found = themes::by_name_sized(theme, &size)
            .ok_or_else(|| Error::bad_input("talk", format!("there is no theme `{theme}`")))?;
        Ok(Maker::new(found, size))
    }

    /// An empty deck in this theme.
    pub fn deck(&self, title: &str) -> Deck {
        Deck {
            format: FORMAT_NAME.to_owned(),
            format_version: crate::FORMAT_VERSION,
            id: IdGen::new(seed(title)).fresh(DECK, |_| false),
            title: title.to_owned(),
            size: self.size.clone(),
            theme: self.theme.clone(),
            slides: Vec::new(),
            sections: Vec::new(),
            present: Present {
                slide_numbers: false,
                ..Present::default()
            },
            archive: Vec::new(),
            extra: Extra::new(),
        }
    }

    /// The deck a talk makes, whose slides remember the page.
    pub fn full_deck(&self, plan: &[TalkSlide], page: &TalkPage, sizes: &Sizes, id: u64) -> Deck {
        let title = match page.title.trim() {
            "" => plan.first().map_or("Untitled", |s| s.heading.as_str()),
            words => words,
        };
        let mut deck = self.deck(title);
        deck.id = IdGen::new(id).fresh(DECK, |_| false);
        deck.slides = plan
            .iter()
            .map(|slide| self.remembering(slide, page, sizes))
            .collect();
        deck
    }

    /// A slide of a deck, with where it came from.
    pub fn remembering(&self, plan: &TalkSlide, page: &TalkPage, sizes: &Sizes) -> Slide {
        let mut slide = self.slide(plan, sizes);
        slide.talk = Some(PageTalk {
            page: page.page.clone(),
            id: page.id.clone(),
            section: if plan.section == 0 || plan.kind == SlideKind::Title {
                String::new()
            } else {
                plan.heading.clone()
            },
            nth: plan.nth,
            part: plan.part,
            hash: plan.hash.clone(),
            made: made_of(&slide),
            extra: Extra::new(),
        });
        slide
    }

    fn bench<'a>(&'a self, plan: &TalkSlide, layout: &str, sizes: &'a Sizes) -> Bench<'a> {
        let name = [layout, "title-body", "title-only"]
            .into_iter()
            .find(|name| self.theme.layout(name).is_some())
            .map_or_else(
                || self.theme.layouts.first().map_or("", |l| l.name.as_str()),
                |name| name,
            );
        let mut slide = Slide::new(plan.id.clone(), name);
        slide.notes = page::spoken(&plan.notes);
        Bench {
            place: Place {
                theme: &self.theme,
                size: &self.size,
                sizes,
            },
            slide,
            ids: IdGen::new(seed(&plan.id)),
            used: HashSet::new(),
        }
    }

    /// A slide on `layout` with its title in its slot.
    fn titled<'a>(&'a self, plan: &TalkSlide, layout: &str, sizes: &'a Sizes) -> Bench<'a> {
        let mut bench = self.bench(plan, layout, sizes);
        let title = text_paragraphs(&page::blocks(&format!("# {}", plan.title)));
        bench.words("title", caption(&title));
        bench
    }

    /// The slide as its look says: the one that was chosen when it still fits the words, else the usual one.
    pub fn slide(&self, plan: &TalkSlide, sizes: &Sizes) -> Slide {
        self.cited(plan, self.drawn(plan, sizes))
    }

    /// The slide with the works its words cite at its foot.
    fn cited(&self, plan: &TalkSlide, mut slide: Slide) -> Slide {
        let mut ids = IdGen::new(seed(&format!("{} cites", plan.id)));
        cite_from_words(&self.size, &self.theme, &mut slide, &mut ids);
        slide
    }

    fn drawn(&self, plan: &TalkSlide, sizes: &Sizes) -> Slide {
        let shown = Shown::of(plan);
        if plan.kind != SlideKind::Slide {
            return self.cover(plan, &shown, sizes);
        }
        match plan.look.as_deref() {
            None => self.usual(plan, &shown, sizes),
            Some(PLAIN) => self.plain(plan, &shown, sizes),
            Some(look) => self
                .looking(plan, &shown, look, sizes)
                .unwrap_or_else(|| self.usual(plan, &shown, sizes)),
        }
    }

    fn cover(&self, plan: &TalkSlide, shown: &Shown, sizes: &Sizes) -> Slide {
        let layout = if plan.kind == SlideKind::Title {
            "title"
        } else {
            "section"
        };
        let mut bench = self.titled(plan, layout, sizes);
        bench.words("subtitle", caption(&shown.all()));
        bench.slide
    }

    fn looking(&self, plan: &TalkSlide, shown: &Shown, look: &str, sizes: &Sizes) -> Option<Slide> {
        let look: Look = serde_json::from_value(Value::String(look.to_owned())).ok()?;
        let paired = shown.paired();
        let plain = self.plain(plan, paired.as_ref().unwrap_or(shown), sizes);
        let mut ids = IdGen::new(seed(&plan.id) ^ 1);
        let mut made = arrange(&mut ids, &self.theme, &self.size, &plain, look)?;
        self.refit(&mut made, sizes);
        Some(made)
    }

    /// Pictures in the slots they have come to, not stretched there.
    fn refit(&self, slide: &mut Slide, sizes: &Sizes) {
        let Some(layout) = self.theme.layout(&slide.layout) else {
            return;
        };
        for element in &mut slide.elements {
            let Element::Image(image) = element else {
                continue;
            };
            let slot = image
                .base
                .placeholder
                .as_deref()
                .and_then(|role| layout.placeholder(role));
            let Some(def) = slot.filter(|_| image.base.x.is_none()) else {
                continue;
            };
            let slot = Rect {
                x: def.x,
                y: def.y,
                w: def.w,
                h: def.h,
            };
            image.extra.remove("fit");
            let size = size_of(&image.src, sizes);
            fit_slot(image, size, slot);
        }
    }

    /// The words as they are written under the title, and what goes with them beside or under them.
    fn plain(&self, plan: &TalkSlide, shown: &Shown, sizes: &Sizes) -> Slide {
        let mut words = shown.all();
        if let Some(picture @ Block::Image { .. }) = &shown.media
            && !words.is_empty()
        {
            let mut bench = self.titled(plan, "title-image", sizes);
            embolden(&mut words);
            bench.words("body", words);
            bench.picture("image", picture);
            return bench.slide;
        }
        if let Some(block) = &shown.media {
            return self.with_thing(plan, block, words, sizes);
        }
        if words.is_empty() {
            return self.titled(plan, "title-only", sizes).slide;
        }
        let mut bench = self.titled(plan, "title-body", sizes);
        embolden(&mut words);
        let words = as_lead(&self.theme, &words).unwrap_or(words);
        bench.words("body", words);
        bench.slide
    }

    /// A table, code or a formula, or a picture alone, under the title, with its words where there is room.
    fn with_thing(
        &self,
        plan: &TalkSlide,
        block: &Block,
        mut words: Vec<Paragraph>,
        sizes: &Sizes,
    ) -> Slide {
        let mut bench = self.titled(plan, "title-only", sizes);
        let room = parts::room(&self.theme, (self.size.w, self.size.h));
        if words.is_empty() {
            bench.thing(block, room);
            return bench.slide;
        }
        // One line stands above a formula, a table or code; more stand beside it.
        let line = |p: &[Paragraph]| p.len() == 1 && p[0].text().chars().count() <= 90;
        let stacked =
            matches!(block, Block::Math { .. }) || (line(&words) && words[0].list.is_none());
        let body = bench.slide.layout.clone();
        "title-body".clone_into(&mut bench.slide.layout);
        embolden(&mut words);
        let count = words.len();
        bench.words("body", words);
        bench.slide.layout = body;
        let (words_at, rest) = if stacked {
            let tall = (44.0 * count as f64).min(room.h * 0.6);
            (
                Rect { h: tall, ..room },
                Rect {
                    y: room.y + tall + 12.0,
                    h: room.h - tall - 12.0,
                    ..room
                },
            )
        } else {
            page::split(room)
        };
        if let Some(element) = bench.slide.elements.last_mut()
            && element.base().placeholder.as_deref() == Some("body")
        {
            // In a box of its own: this layout has no slot for words.
            let base = element.base_mut();
            base.placeholder = None;
            let round = |v: f64| Some((v * 100.0).round() / 100.0);
            (base.x, base.y) = (round(words_at.x - 9.6), round(words_at.y));
            (base.w, base.h) = (round(words_at.w + 9.6), round(words_at.h));
            if let Element::Text(t) = element {
                for p in &mut t.text.paragraphs {
                    p.style.get_or_insert_with(|| "body".to_owned());
                }
            }
        }
        bench.thing(block, rest);
        bench.slide
    }

    /// The slide a page makes when nobody chose otherwise: the layout its content wants.
    fn usual(&self, plan: &TalkSlide, shown: &Shown, sizes: &Sizes) -> Slide {
        let words = shown.all();
        if shown.media.is_some() {
            return self.plain(plan, shown, sizes);
        }
        if words.is_empty() {
            // One idea, said and not shown: the title large and alone, on the ordinary ground.
            if plan.notes.is_empty() || self.theme.layout("section").is_none() {
                return self.titled(plan, "title-only", sizes).slide;
            }
            let mut bench = self.titled(plan, "section", sizes);
            bench.slide.background = Some(Background {
                color: Some("bg1".to_owned()),
                image: None,
                extra: Extra::new(),
            });
            return bench.slide;
        }
        if let Some([a, b]) = shown.compared()
            && shown.words.len() == 1
            && self.theme.layout("comparison").is_some()
        {
            let mut bench = self.titled(plan, "comparison", sizes);
            bench.words("label", a.0);
            bench.words("body", a.1);
            bench.words("label2", b.0);
            bench.words("body2", b.1);
            return bench.slide;
        }
        if let [left, right] = shown.words.as_slice()
            && self.theme.layout("two-columns").is_some()
        {
            let mut bench = self.titled(plan, "two-columns", sizes);
            for (role, side) in [("body", left), ("body2", right)] {
                let mut side = side.clone();
                embolden(&mut side);
                bench.words(role, side);
            }
            return bench.slide;
        }
        if is_quotation(&words)
            && let Some(quote) = quotation(&words)
        {
            let mut bench = self.titled(plan, "title-only", sizes);
            bench.part(PartKind::Quote, &[quote]);
            return bench.slide;
        }
        if let [only] = words.as_slice()
            && only.list.is_none()
            && let Some((number, what)) = figure(&only.text())
        {
            let mut bench = self.titled(plan, "title-only", sizes);
            bench.part(PartKind::KeyNumber, &[PartItem::new(&number, Some(&what))]);
            return bench.slide;
        }
        if let [only] = words.as_slice()
            && only.list.is_none()
            && crate::arrange::is_figure(&plan.heading)
        {
            let mut bench = self.bench(plan, "big-number", sizes);
            bench.words("number", vec![Paragraph::plain(plan.heading.clone())]);
            bench.words("label", caption(&words));
            return bench.slide;
        }
        // Two pairs stand side by side, and three or four that were not written as a list in rows; short steps and
        // dates are drawn as what they are.
        let paired = shown.paired();
        let points = paired.as_ref().map_or_else(|| words.clone(), Shown::all);
        if let Some(items) = entries(&points)
            && are_explained(&items)
        {
            if items.len() == 2 {
                let mut bench = self.titled(plan, "title-only", sizes);
                bench.part(PartKind::Comparison, &items);
                return bench.slide;
            }
            if paired.is_some()
                && items.len() <= 4
                && are_short(&items)
                && pick(&plan.heading, &[Piece::Words(&points)]).part.is_none()
                && let Some(slide) = self.looking(plan, shown, "table", sizes)
            {
                return slide;
            }
        }
        let words = points;
        if let Some((kind, items)) = pick(&plan.heading, &[Piece::Words(&words)]).part {
            let mut bench = self.titled(plan, "title-only", sizes);
            bench.part(kind, &items);
            return bench.slide;
        }
        self.plain(plan, shown, sizes)
    }

    /// The looks a slide could have, the usual one first, each with the slide as it would be.
    pub fn looks(&self, plan: &TalkSlide, sizes: &Sizes) -> Vec<TalkLook> {
        let shown = Shown::of(plan);
        let usual = Maker::slide(
            self,
            &TalkSlide {
                look: None,
                ..plan.clone()
            },
            sizes,
        );
        let mut out = vec![TalkLook {
            look: String::new(),
            label: "Automatic".to_owned(),
            hint: "The layout these words ask for".to_owned(),
            slide: usual,
        }];
        if plan.kind != SlideKind::Slide || (shown.words.is_empty() && shown.media.is_none()) {
            return out;
        }
        let plain = self.plain(plan, &shown, sizes);
        let mut seen = vec![bare(&out[0].slide)];
        let paired = shown.paired();
        let listed = paired.map(|p| self.plain(plan, &p, sizes));
        let ideas = ideas_of(&self.theme, &self.size, listed.as_ref().unwrap_or(&plain));
        let mut add = |look: String, label: &str, hint: &str, slide: Slide| {
            let slide = self.cited(plan, slide);
            let own = bare(&slide);
            if !seen.contains(&own) {
                seen.push(own);
                out.push(TalkLook {
                    look,
                    label: label.to_owned(),
                    hint: hint.to_owned(),
                    slide,
                });
            }
        };
        add(
            PLAIN.to_owned(),
            "As written",
            "The words one under the other",
            plain,
        );
        for idea in ideas {
            let mut slide = idea.slide;
            self.refit(&mut slide, sizes);
            let look = match serde_json::to_value(idea.look) {
                Ok(Value::String(name)) => name,
                _ => continue,
            };
            add(look, idea.label, idea.hint, slide);
        }
        out
    }
}

/// A slide without its ids, to tell whether two look the same.
fn bare(slide: &Slide) -> Value {
    fn strip(value: &mut Value) {
        match value {
            Value::Object(map) => {
                map.remove("id");
                map.values_mut().for_each(strip);
            }
            Value::Array(list) => list.iter_mut().for_each(strip),
            _ => {}
        }
    }
    let mut value = serde_json::to_value(slide).unwrap_or(Value::Null);
    strip(&mut value);
    value
}
