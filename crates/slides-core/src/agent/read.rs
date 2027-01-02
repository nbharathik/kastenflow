//! The tools that only look: the decks, one deck, a slide, the outline, the
//! layouts and theme to build with, the pictures, and lint.

use serde_json::{Value, json};

use super::session::Agent;
use super::store::{DeckInfo, Store};
use super::{ToolError, ToolOutput, ToolResult, images};
use crate::lint::{self, Options, Severity};
use crate::model::{Deck, Element, Slide};
use crate::outline;

/// The most lines of lint a tool prints; the rest are counted.
const MOST_LINES: usize = 60;

pub fn list_decks(store: &mut dyn Store) -> ToolResult {
    let decks = store.decks()?;
    let list: Vec<Value> = decks
        .iter()
        .map(|d| json!({ "name": d.name, "title": d.title, "slides": d.slides, "modified": d.modified, "problem": d.problem }))
        .collect();
    let mut told = json!({ "decks": list });
    let shared = shared_titles(&decks);
    if !shared.is_empty() {
        told["note"] = json!(format!(
            "Several decks are called {}: name each of those by its `name`, not by its title.",
            shared.join(" and ")
        ));
    }
    Ok(ToolOutput::json(told))
}

/// The titles more than one deck has, in quotes: as a name, none of them says which deck is meant.
fn shared_titles(decks: &[DeckInfo]) -> Vec<String> {
    let mut shared: Vec<String> = Vec::new();
    for (at, deck) in decks.iter().enumerate() {
        let same = |other: &DeckInfo| other.title.eq_ignore_ascii_case(&deck.title);
        if !decks[..at].iter().any(same) && decks[at + 1..].iter().any(same) {
            shared.push(format!("“{}”", deck.title));
        }
    }
    shared
}

/// The words a slide is known by: its title slot, else its first text, else its layout.
pub(super) fn slide_title(deck: &Deck, slide: &Slide) -> String {
    let words = |e: &Element| {
        e.text()
            .map(|t| {
                t.plain_text()
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .filter(|t| !t.is_empty())
    };
    let title = slide
        .elements
        .iter()
        .filter(|e| e.base().placeholder.as_deref() == Some("title"))
        .find_map(words);
    title
        .or_else(|| {
            slide
                .elements
                .iter()
                .filter(|e| matches!(e, Element::Text(_)))
                .find_map(words)
        })
        .unwrap_or_else(|| {
            deck.theme
                .layout(&slide.layout)
                .map_or_else(|| slide.layout.clone(), |l| l.label.clone())
        })
}

/// The slide a look is held to, when `slide` names one. Left out, null or an empty text, the look is at the whole deck.
pub(super) fn slide_named(deck: &Deck, args: &Value) -> Result<Option<String>, ToolError> {
    match args.get("slide") {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(text)) if text.trim().is_empty() => Ok(None),
        Some(given) => slide_id(deck, given).map(Some),
    }
}

/// The slide a call names: by id, or by its place counted from 1.
pub(super) fn slide_id(deck: &Deck, given: &Value) -> Result<String, ToolError> {
    let text = match given {
        Value::String(s) if !s.trim().is_empty() => s.trim().to_owned(),
        Value::Number(n) => n.to_string(),
        _ => {
            return Err(ToolError::new(
                "Name the slide with `slide`: its id (`s-…`) or its number, counting from 1.",
            ));
        }
    };
    if deck.slide(&text).is_some() {
        return Ok(text);
    }
    if let Ok(n) = text.parse::<usize>()
        && let Some(slide) = n.checked_sub(1).and_then(|i| deck.slides.get(i))
    {
        return Ok(slide.id.clone());
    }
    let ids: Vec<&str> = deck.slides.iter().map(|s| s.id.as_str()).collect();
    Err(ToolError::new(format!(
        "There is no slide `{text}` in the deck. Its slides are: {}.",
        ids.join(", ")
    )))
}

fn counts(deck: &Deck, store: &mut dyn Store) -> lint::Report {
    let refs = store.references();
    let measures = lint::estimate::measures_with(deck, refs.as_ref());
    let mut report = lint::lint_deck_with(
        deck,
        &Options {
            measures: Some(&measures),
            refs: refs.as_ref(),
        },
    );
    super::missing::add_to(&mut report, deck, store);
    report
}

/// The report with the text laid out by the store's browser, when it has one, else estimated. True when measured.
fn measured_counts(deck: &Deck, store: &mut dyn Store) -> (lint::Report, bool) {
    let Some(measures) = store.measure(deck) else {
        return (counts(deck, store), false);
    };
    let refs = store.references();
    let mut report = lint::lint_deck_with(
        deck,
        &Options {
            measures: Some(&measures),
            refs: refs.as_ref(),
        },
    );
    super::missing::add_to(&mut report, deck, store);
    (report, true)
}

pub fn get_deck(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let (text, deck) = agent.read(store, &name)?;
    let report = counts(&deck, store);
    let mut lines = vec![format!(
        "{name}: \"{}\" ({} theme, {} by {}, {} slides, version {}). Lint: {}.",
        deck.title,
        deck.theme.name,
        deck.size.w,
        deck.size.h,
        deck.slides.len(),
        text.hash,
        lint::summary(&report),
    )];
    let pages = super::talk_pages::standing_of(store, &deck);
    let mut slides = Vec::new();
    for (i, slide) in deck.slides.iter().enumerate() {
        let (e, w, n) = [Severity::Error, Severity::Warning, Severity::Info]
            .map(|s| {
                report
                    .of_slide(&slide.id)
                    .filter(|x| x.severity == s)
                    .count()
            })
            .into();
        let title = slide_title(&deck, slide);
        let mut notes = Vec::new();
        if slide.steps > 0 {
            notes.push(format!("{} steps", slide.steps));
        }
        let animations = super::animation_facts::in_slide(slide).len();
        if animations > 0 {
            notes.push(format!(
                "{animations} animation{}",
                if animations == 1 { "" } else { "s" }
            ));
        }
        if slide.hidden {
            notes.push("hidden".to_owned());
        }
        if slide.backup {
            notes.push("backup".to_owned());
        }
        if let Some(older) = pages.notes.get(&slide.id) {
            notes.push((*older).to_owned());
        }
        for (count, word) in [(e, "error"), (w, "warning"), (n, "info")] {
            if count > 0 {
                notes.push(format!(
                    "{count} {word}{}",
                    if count == 1 { "" } else { "s" }
                ));
            }
        }
        lines.push(format!(
            "{:>3}  {}  {:<13} \"{}\"  {} elements{}{}",
            i + 1,
            slide.id,
            slide.layout,
            title,
            slide.elements.len(),
            if notes.is_empty() { "" } else { "  " },
            notes.join(", ")
        ));
        let mut row = json!({ "n": i + 1, "id": slide.id, "layout": slide.layout, "title": title, "elements": slide.elements.len(), "steps": slide.steps, "hidden": slide.hidden, "errors": e, "warnings": w, "info": n });
        if let Some(older) = pages.notes.get(&slide.id) {
            row["page"] = json!(older);
        }
        if animations > 0 {
            row["animations"] = json!(animations);
        }
        slides.push(row);
    }
    // Slides put aside are not in the flow, so they have no number; the ids are what set_slide_flags takes to bring them back.
    let mut aside = Vec::new();
    for entry in &deck.archive {
        let title = slide_title(&deck, &entry.slide);
        aside.push(json!({ "id": entry.slide.id, "title": title }));
        lines.push(format!(
            "Archived  {}  \"{}\"  (set_slide_flags with archived false brings it back)",
            entry.slide.id, title
        ));
    }
    lines.extend(pages.lines);
    // What the last session left for this one (deck_script resume_set): read it first and carry on in the same design.
    let resume = super::scripts::resume_of(store, &name);
    if let Some(note) = &resume {
        lines.push(format!(
            "Resume note from the last session (deck_script lists the saved scripts and the design note):\n{}",
            note.trim_end()
        ));
    }
    let mut data = json!({ "deck": name, "title": deck.title, "theme": deck.theme.name, "size": { "w": deck.size.w, "h": deck.size.h }, "hash": text.hash, "slides": slides, "archived": aside });
    if !pages.data.is_empty() {
        data["pages"] = json!(pages.data);
    }
    if let Some(note) = resume {
        data["resume"] = json!(note);
    }
    Ok(ToolOutput {
        text: lines.join("\n"),
        data: Some(data),
        images: Vec::new(),
    })
}

pub fn get_slide(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let (text, deck) = agent.read(store, &name)?;
    let id = slide_id(&deck, args.get("slide").unwrap_or(&Value::Null))?;
    let slide = deck
        .slide(&id)
        .ok_or_else(|| ToolError::new("That slide is not in the deck."))?;
    let report = counts(&deck, store);
    let issues: Vec<&lint::Issue> = report.of_slide(&id).collect();
    let mut out = json!({
        "deck": name,
        "hash": text.hash,
        "position": deck.index_of(&id).map_or(0, |i| i + 1),
        "slide": slide,
        "lint": issues,
    });
    // A picture that is an animation is told for what it is, with its program.
    let animations = super::animation_facts::told_of(store, slide);
    if !animations.is_empty() {
        out["animations"] = json!(animations);
    }
    Ok(ToolOutput::json(out))
}

pub fn get_outline(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let (_, deck) = agent.read(store, &name)?;
    Ok(ToolOutput::text(outline::outline_of(&deck)))
}

pub fn list_layouts(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let (_, deck) = agent.read(store, &name)?;
    let layouts: Vec<Value> = deck
        .theme
        .layouts
        .iter()
        .map(|l| {
            let slots: Vec<Value> = l
                .placeholders
                .iter()
                .map(|p| json!({ "role": p.role, "kind": p.kind, "x": p.x, "y": p.y, "w": p.w, "h": p.h, "style": p.style, "list": p.list, "prompt": p.prompt }))
                .collect();
            // A layout someone made says so, and what it draws behind a slide, so an assistant knows what it is working with.
            json!({
                "name": l.name,
                "label": l.label,
                "slots": slots,
                "custom": !crate::themes::BUILT_IN_LAYOUTS.contains(&l.name.as_str()),
                "decoration": l.elements.len(),
                "background": l.background,
                "hidesMaster": l.hide_master,
                "newSlideDefault": deck.theme.new_slide_layout.as_deref() == Some(l.name.as_str()),
            })
        })
        .collect();
    // The layouts the person keeps for every deck are marked `library`; a deck gets its own copy when the person uses one, so
    // they cannot be named in `add_slide` or `apply_layout`: say which are wanted, and the person adds them.
    let library: Vec<Value> = store
        .library_layouts()
        .into_iter()
        .map(|mut entry| {
            entry["library"] = json!(true);
            entry
        })
        .collect();
    if library.is_empty() {
        return Ok(ToolOutput::json(json!({ "layouts": layouts })));
    }
    Ok(ToolOutput::json(json!({
        "layouts": layouts,
        "library": library,
        "libraryNote": "`library` lists the layouts the person keeps for every deck (My layouts). They are not in this deck's `layouts` until the person uses one; `add_slide` and `apply_layout` take only the names in `layouts`.",
    })))
}

pub fn get_theme(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let (_, deck) = agent.read(store, &name)?;
    let t = &deck.theme;
    Ok(ToolOutput::json(json!({
        "name": t.name,
        "colors": t.colors,
        "fonts": t.fonts,
        "textStyles": t.text_styles,
        "dimmedOpacity": t.dimmed_opacity,
        "highlight": t.highlight,
        "themes": crate::themes::all().iter().map(|t| t.name.clone()).collect::<Vec<_>>(),
    })))
}

pub fn search_assets(store: &mut dyn Store, args: &Value) -> ToolResult {
    let query = args
        .get("query")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_lowercase();
    let found: Vec<_> = store
        .assets()?
        .into_iter()
        .filter(|a| query.is_empty() || a.path.to_lowercase().contains(&query))
        .collect();
    let mut list = Vec::new();
    for asset in found.iter().take(50) {
        let size = store
            .read_asset(&asset.path)
            .ok()
            .and_then(|b| images::dimensions(&b));
        list.push(json!({ "path": asset.path, "bytes": asset.bytes, "width": size.map(|s| s.0), "height": size.map(|s| s.1) }));
    }
    Ok(ToolOutput::json(
        json!({ "assets": list, "total": found.len() }),
    ))
}

pub fn lint_deck(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let (_, deck) = agent.read(store, &name)?;
    let only = slide_named(&deck, args)?;
    let least = match args.get("severity").and_then(Value::as_str) {
        None | Some("" | "info") => Severity::Info,
        Some("warning") => Severity::Warning,
        Some("error") => Severity::Error,
        Some(other) => {
            return Err(ToolError::new(format!(
                "`severity` is error, warning or info, not `{other}`."
            )));
        }
    };
    let (report, measured) = measured_counts(&deck, store);
    let view = lint::View {
        name: &name,
        least,
        slide: only.as_deref(),
        most: MOST_LINES,
    };
    let by = store.measured_by();
    let sizes = if measured {
        format!("Text was measured in {by}.")
    } else {
        "Text sizes were estimated, not measured (no browser or open KastenFlow window laid the words out), so text-overflow is a good guess.".to_owned()
    };
    let mut data = serde_json::to_value(&report).unwrap_or(Value::Null);
    data["textMeasured"] = json!(measured);
    data["measuredIn"] = json!(if measured { by } else { "estimate" });
    Ok(ToolOutput {
        text: format!("{}\n{sizes}", lint::to_text(&report, &view)),
        data: Some(data),
        images: Vec::new(),
    })
}
