//! Making a deck from a Markdown outline: the layout of each slide is chosen
//! from what is on it, and the words go into that layout's slots.

use serde_json::{Value, json};

use super::build_design::{table_element, table_in};
use super::glance;
use super::read::slide_title;
use super::session::Agent;
use super::settle::{Little, blocks_of, fill, layout_for};
use super::store::Store;
use super::{ToolError, ToolOutput, ToolResult};
use crate::arrange::{entries, repeats};
use crate::canonical;
use crate::markdown::{self, escape_inline};
use crate::model::{Paragraph, PlaceholderKind};
use crate::ops::Engine;
use crate::outline::{self, OutlineSlide};
use crate::parts::{PartItem, PartKind};
use crate::themes;

/// The ready-made part an outline names after a title, such as `<!-- layout: steps -->`, with its entries from the list
/// under the title. None when the name is a layout's, or what is under the title is no list for it.
fn design_named(name: &str, from: &[&Vec<Paragraph>]) -> Option<(PartKind, Vec<PartItem>)> {
    let kind = PartKind::named(name)?;
    let [list] = from else { return None };
    let items = entries(list)?;
    (items.len() <= kind.most()).then_some((kind, items))
}

/// Whether a slide of the outline says nothing but the deck's title.
fn again(slide: &OutlineSlide, title: &str) -> bool {
    let named = markdown::parse(&escape_inline(&slide.title, false));
    slide.layout.is_none()
        && slide.notes.trim().is_empty()
        && repeats(title, &named)
        && slide.blocks.iter().all(|b| repeats(title, b))
}

pub fn create_deck(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let picture = glance::wanted(args)?;
    let source = args
        .get("outline")
        .and_then(Value::as_str)
        .filter(|o| !o.trim().is_empty())
        .ok_or_else(|| ToolError::new("`outline` is the deck as Markdown: `# Deck title`, then a `## Slide title` line for each slide with its text under it. Write the outline first, then let create_deck lay it out."))?;
    let outline = outline::parse_outline(source);
    if outline.slides.is_empty() {
        return Err(ToolError::new(
            "The outline has no slides: start each slide with a `## Title` line.",
        ));
    }
    let title = args
        .get("title")
        .and_then(Value::as_str)
        .map(str::to_owned)
        .or_else(|| Some(outline.title.clone()).filter(|t| !t.trim().is_empty()))
        .unwrap_or_else(|| outline.slides[0].title.clone());
    let theme = args
        .get("theme")
        .and_then(Value::as_str)
        .unwrap_or(themes::DEFAULT);
    let seed = store.entropy();
    let mut engine = Engine::create(&title, theme, seed)?;
    let mut warnings: Vec<String> = Vec::new();
    let known = store.assets().unwrap_or_default();

    // The cover: the outline's own first slide when it is a title slide, else one made from the deck's title.
    let cover_id = engine.deck().slides[0].id.clone();
    let slot = |engine: &Engine, role: &str| {
        engine.deck().slides[0]
            .elements
            .iter()
            .find(|e| e.base().placeholder.as_deref() == Some(role))
            .map(|e| e.id().to_owned())
    };
    let mut rest: &[OutlineSlide] = &outline.slides;
    let cover = match rest.first() {
        Some(first) if first.layout.as_deref() == Some("title") => {
            rest = &rest[1..];
            Some(first)
        }
        _ => None,
    };
    // A first slide that only has the deck's title again is the cover once more.
    if let (None, Some((first, others))) = (cover, rest.split_first())
        && !others.is_empty()
        && again(first, &title)
    {
        rest = others;
    }
    let subtitle = match cover {
        Some(first) => first
            .blocks
            .iter()
            .map(|b| markdown::to_markdown(b))
            .collect::<Vec<_>>()
            .join("\n"),
        None => args
            .get("subtitle")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_owned(),
    };
    if let (Some(first), Some(id)) = (cover, slot(&engine, "title")) {
        engine.apply(
            "set_text",
            json!({ "slide": cover_id, "id": id, "markdown": escape_inline(&first.title, false) }),
        )?;
    }
    if let Some(id) = slot(&engine, "subtitle") {
        if subtitle.trim().is_empty() {
            engine.apply("delete_elements", json!({ "slide": cover_id, "ids": [id] }))?;
        } else {
            engine.apply(
                "set_text",
                json!({ "slide": cover_id, "id": id, "markdown": subtitle }),
            )?;
        }
    }
    if let Some(first) = cover.filter(|c| !c.notes.trim().is_empty()) {
        engine.apply(
            "set_notes",
            json!({ "slide": cover_id, "notes": first.notes }),
        )?;
    }

    let mut lines = vec![
        json!({ "n": 1, "id": cover_id, "layout": "title", "title": title, "why": "the deck's cover" }),
    ];
    for (i, s) in rest.iter().enumerate() {
        // A sentence that only says the title again takes room and tells nobody anything.
        let from: Vec<&Vec<Paragraph>> =
            s.blocks.iter().filter(|b| !repeats(&s.title, b)).collect();
        let mut blocks = blocks_of(&engine.deck().theme, s.layout.as_deref(), &from);
        let (mut part, mut little) = (None, None);
        let (layout, why) = match &s.layout {
            Some(name)
                if (engine.deck().theme.layout(name).is_none()
                    || (name == "comparison" && blocks.len() < 4))
                    && let Some(named) = design_named(name, &from) =>
            {
                part = Some(named);
                (
                    "title-only".to_owned(),
                    "the design named in the outline".to_owned(),
                )
            }
            Some(name) if engine.deck().theme.layout(name).is_some() => {
                (name.clone(), "named in the outline".to_owned())
            }
            Some(name) => {
                let names: Vec<&str> = engine
                    .deck()
                    .theme
                    .layouts
                    .iter()
                    .map(|l| l.name.as_str())
                    .collect();
                return Err(ToolError::new(format!(
                    "Slide {} (\"{}\") names the layout `{name}`, which the theme lacks. The layouts are: {}.",
                    i + 2,
                    s.title,
                    names.join(", ")
                )));
            }
            None => {
                let deck = engine.deck();
                let laid = layout_for(deck, &s.title, blocks, &from);
                (blocks, little) = (laid.blocks, laid.little);
                let layout = laid.pick.layout;
                part = laid.pick.part;
                if blocks.is_empty() && layout == "section" {
                    warnings.push(format!("Slide {} (\"{}\") has nothing under its title, so it is a section divider. If it is to hold a diagram, a picture or words, put a layout after its title, such as `<!-- layout: title-only -->`, or change it later with apply_layout.", i + 2, s.title));
                }
                (
                    layout.to_owned(),
                    format!(
                        "chosen for {} block{}",
                        blocks.len(),
                        if blocks.len() == 1 { "" } else { "s" }
                    ),
                )
            }
        };
        let mut filled = fill(&layout, &s.title, &blocks)?;
        if part.is_some() || matches!(little, Some(Little::Drawn(_))) {
            filled.dropped = 0;
        }
        if filled.dropped > 0 {
            warnings.push(format!("Slide {} (\"{}\"): the {layout} layout has no place for {} block{}, so they were left out; pick another layout with `<!-- layout: name -->`.", i + 2, s.title, filled.dropped, if filled.dropped == 1 { "" } else { "s" }));
        }
        let mut input = json!({ "layout": layout, "content": filled.content });
        if !s.notes.trim().is_empty() {
            input["notes"] = json!(s.notes);
        }
        let added = engine.apply("add_slide", input)?.output;
        let slide = added["slide"].as_str().unwrap_or_default().to_owned();
        // A text slot nothing was written for would only sit there asking to be filled.
        let bare: Vec<String> = engine
            .deck()
            .theme
            .layout(&layout)
            .map(|l| {
                l.placeholders
                    .iter()
                    .filter(|p| {
                        p.kind == PlaceholderKind::Text && !filled.content.contains_key(&p.role)
                    })
                    .map(|p| p.role.clone())
                    .collect()
            })
            .unwrap_or_default();
        let gone: Vec<String> = bare
            .iter()
            .filter_map(|role| added["elements"][role].as_str().map(str::to_owned))
            .collect();
        if !gone.is_empty() {
            engine.apply("delete_elements", json!({ "slide": slide, "ids": gone }))?;
        }
        if let (Some((alt, src)), Some(id)) = (&filled.image, added["elements"]["image"].as_str()) {
            engine.apply("patch_elements", json!({ "slide": slide, "patches": [{ "id": id, "patch": { "src": src, "alt": alt } }] }))?;
            if !known.iter().any(|a| &a.path == src) {
                warnings.push(format!("Slide {} uses the picture `{src}`, which is not in the store; add_asset puts it there.", i + 2));
            }
        }
        if layout == "table"
            && let Some(rows) = table_in(&blocks)
        {
            let table = serde_json::to_value(table_element(engine.deck(), &layout, &rows))
                .map_err(|e| ToolError::new(e.to_string()))?;
            engine.apply(
                "add_elements",
                json!({ "slide": slide, "elements": [table] }),
            )?;
        }
        if let Some((kind, items)) = part {
            engine.apply(
                "add_part",
                json!({ "slide": slide, "part": kind, "items": items }),
            )?;
        }
        // Few words are set large, or as something else than a list.
        match (little, added["elements"]["body"].as_str()) {
            (Some(Little::Words(text)), Some(id)) => {
                engine.apply(
                    "patch_elements",
                    json!({ "slide": slide, "patches": [{ "id": id, "patch": { "text": text } }] }),
                )?;
            }
            (Some(Little::Drawn(points)), _) => {
                let points =
                    serde_json::to_value(points).map_err(|e| ToolError::new(e.to_string()))?;
                engine.apply(
                    "add_elements",
                    json!({ "slide": slide, "elements": [points] }),
                )?;
            }
            _ => {}
        }
        if s.hidden || s.backup {
            engine.apply(
                "set_slide_flags",
                json!({ "ids": [slide], "hidden": s.hidden, "backup": s.backup }),
            )?;
        }
        lines.push(json!({ "n": lines.len() + 1, "id": slide, "layout": layout, "title": s.title, "why": why }));
    }

    let deck = engine.into_deck();
    let text = canonical::write(&deck)?;
    let made = store.create(&title, &text)?;
    agent.remember(made.clone());
    let problems = agent.problems(store, &deck, &[]);
    let titles: Vec<String> = deck.slides.iter().map(|s| slide_title(&deck, s)).collect();
    let answer = json!({
        "deck": made.name,
        "hash": made.hash,
        "title": deck.title,
        "theme": deck.theme.name,
        "slides": lines,
        "titles": titles,
        "warnings": warnings,
        "lint": problems,
    });
    Ok(if picture {
        glance::with_glance(store, &deck, answer)
    } else {
        ToolOutput::json(answer)
    })
}
