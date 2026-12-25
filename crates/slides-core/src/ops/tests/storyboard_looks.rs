//! How the slides of a storyboard look: each section gets the layout its content wants, no word of it is lost, and an
//! update from the page sets it out again the way it was.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::{bytes, engine};
use crate::canonical;
use crate::model::{Element, Slide};
use crate::ops::Engine;
use crate::page::{StorySource, draft, made_of, section_markdown};

/// Ten sections, no two of the same kind but the two lists, which take turns with another look.
const PAGE: &str = "\
## Cycling to work

Riding is faster than the bus on every route we timed. We timed eleven routes.

## The quiet part

## Less is more

> \u{201c}Less is more, and most streets have too much of everything.\u{201d}
> \u{2014} Mies

## How a lane is made

Three weeks from start to end.

1. Count the riders
2. Draw the lane
3. Paint and open it

## A short history

- 1817: Drais rides without pedals
- 1885: Rover sells the first safety bicycle
- 1888: Dunlop fills the tyre with air

## What it costs

Most of the money goes into kerbs.

| Part | Cost | Share |
|---|---|---|
| Kerbs | 400 | 62% |
| Paint | 90 | 14% |
| Signs | 150 | 24% |

## The bay

The lane runs along the water.

![The bay at noon](assets/bay.png)

## What we ask

- One lane on each main street
- Parking at every station
- A count every spring

## What we heard

- Shops fear for their parking
- Parents want a kerb
- Drivers want clear signs

## Two ways to pay

- From the road budget: it is there now, and nobody has to vote
- From a grant: it pays for more, and takes a year
";

fn story(markdown: &str) -> Vec<Value> {
    let source = StorySource {
        page: "library/lanes.md".to_owned(),
        id: None,
        title: Some("Lanes".to_owned()),
        section: None,
        markdown: markdown.to_owned(),
    };
    match serde_json::to_value(draft(&source, 0)).unwrap() {
        Value::Array(entries) => entries,
        _ => unreachable!("a list"),
    }
}

fn make(e: &mut Engine, markdown: &str) -> (Vec<Slide>, Value) {
    let input = json!({ "entries": story(markdown), "sizes": sizes() });
    let out = e.apply("add_storyboard_slides", input).unwrap().output;
    let slides = out["slides"]
        .as_array()
        .unwrap()
        .iter()
        .map(|id| e.deck().slide(id.as_str().unwrap()).unwrap().clone())
        .collect();
    (slides, out)
}

fn sizes() -> BTreeMap<&'static str, (f64, f64)> {
    BTreeMap::from([
        ("assets/bay.png", (1600.0, 900.0)),
        ("assets/tall.png", (900.0, 1040.0)),
    ])
}

fn sourced(slide: &Slide) -> Option<&Element> {
    slide.elements.iter().find(|e| e.base().source.is_some())
}

fn form(slide: &Slide) -> String {
    sourced(slide)
        .and_then(|e| e.base().source.as_ref()?.form.clone())
        .unwrap_or_default()
}

fn said(elements: &[Element], out: &mut String) {
    for e in elements {
        match e {
            Element::Text(_) | Element::Shape(_) => {
                out.push_str(&e.text().map(|t| t.plain_text()).unwrap_or_default());
            }
            Element::Table(t) => {
                for cell in t.rows.iter().flat_map(|r| &r.cells) {
                    out.push_str(&cell.text.plain_text());
                    out.push(' ');
                }
            }
            Element::Image(i) => out.push_str(i.base.alt.as_deref().unwrap_or_default()),
            Element::Code(c) => out.push_str(&c.code),
            _ => said(e.children(), out),
        }
        out.push(' ');
    }
}

fn words(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_lowercase)
        .collect()
}

/// Every word of a section is on its slide or in its notes, as often as the section says it.
fn holds_all(slide: &Slide, section: &str) {
    let mut there = String::new();
    said(&slide.elements, &mut there);
    there.push_str(&slide.notes);
    let mut there = words(&there);
    for word in words(
        &section
            .replace("assets/bay.png", "")
            .replace("assets/tall.png", ""),
    ) {
        // The numbers of a list are the list's, not words.
        if word.len() == 1 && word.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let at = there.iter().position(|w| *w == word);
        assert!(at.is_some(), "`{word}` is lost from {section:?}");
        there.remove(at.unwrap());
    }
}

fn update(e: &mut Engine, slide: &str, markdown: &str) -> Value {
    let id = sourced(e.deck().slide(slide).unwrap())
        .unwrap()
        .id()
        .to_owned();
    e.apply(
        "update_page_contents",
        json!({ "slide": slide, "id": id, "markdown": markdown, "keepEdits": true, "sizes": sizes() }),
    )
    .unwrap()
    .output
}

#[test]
fn each_section_gets_the_layout_its_content_wants() {
    let mut e = engine();
    let (slides, out) = make(&mut e, PAGE);
    assert_eq!(out["omitted"], json!([]));
    let got: Vec<(&str, String)> = slides
        .iter()
        .map(|s| (s.layout.as_str(), form(s)))
        .collect();
    let want = [
        ("title-body", "lead"),
        ("section", ""),
        ("title-only", "quote"),
        ("title-only", "steps"),
        ("title-only", "timeline"),
        ("title-only", "wide"),
        ("title-body", "beside"),
        ("title-body", "large"),
        ("title-only", "fields"),
        ("title-only", "lines"),
    ];
    assert_eq!(
        got,
        want.map(|(layout, form)| (layout, form.to_owned()))
            .to_vec()
    );
    canonical::check_structure(e.deck()).unwrap();
    let text = bytes(e.deck());
    assert_eq!(bytes(&canonical::parse(&text).unwrap()), text);
}

#[test]
fn no_word_of_a_page_is_lost() {
    let entries = draft_sections(PAGE);
    let mut e = engine();
    let (slides, _) = make(&mut e, PAGE);
    assert_eq!(slides.len(), entries.len());
    for (slide, section) in slides.iter().zip(entries) {
        holds_all(slide, &section);
    }
}

fn draft_sections(page: &str) -> Vec<String> {
    page.split("## ")
        .skip(1)
        .map(|s| format!("## {s}"))
        .collect()
}

#[test]
fn an_update_from_the_same_page_changes_nothing() {
    let more = "## A figure\n\n73% of riders wear a helmet.\n\n## Tall\n\nSee it.\n\n![Tall](assets/tall.png)\n\n## Alone\n\n![The bay](assets/bay.png)\n\n## Sums\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n## Long\n\n- a one\n- b two\n- c three\n- d four\n- e five\n- f six\n- g seven\n";
    let page = format!("{PAGE}\n{more}");
    let mut e = engine();
    let (slides, _) = make(&mut e, &page);
    let before = bytes(e.deck());
    let titles: Vec<String> = draft_sections(&page);
    for (slide, section) in slides.iter().zip(&titles) {
        let Some(element) = sourced(slide) else {
            continue;
        };
        let source = element.base().source.as_ref().unwrap();
        assert!(source.sync, "{section}");
        assert_eq!(source.made, Some(made_of(element)));
        let now = section_markdown(&page, source.section.as_deref().unwrap()).unwrap();
        let out = update(&mut e, &slide.id, &now);
        assert_eq!(out, json!({ "changed": false }), "{section}");
        assert_eq!(e.deck().slide(&slide.id).unwrap(), slide, "{section}");
    }
    assert_eq!(bytes(e.deck()), before);
}

#[test]
fn an_update_keeps_the_look_while_it_fits_and_never_loses_a_word() {
    let changes = [
        // Another step: still steps.
        (
            "## How\n\nIn order.\n\n1. Count\n2. Draw\n3. Paint\n",
            "## How\n\nIn order.\n\n1. Count\n2. Draw\n3. Paint\n4. Open\n",
            "steps",
            "steps",
        ),
        // Too many for steps: a list.
        (
            "## How\n\n1. Count\n2. Draw\n3. Paint\n",
            "## How\n\n1. a one\n2. b two\n3. c three\n4. d four\n5. e five\n6. f six\n",
            "steps",
            "text",
        ),
        (
            "## Said\n\n> Less is more.\n",
            "## Said\n\n> More is less.\n",
            "quote",
            "quote",
        ),
        (
            "## Said\n\n> Less is more.\n",
            "## Said\n\nNobody said it.\n\n- one\n- two\n",
            "quote",
            "large",
        ),
        (
            "## Said\n\nOne line.\n",
            "## Said\n\nOne line.\n\n- a\n- b\n- c\n",
            "lead",
            "large",
        ),
        (
            "## Sums\n\n| a | b |\n|---|---|\n| 1 | 2 |\n",
            "## Sums\n\nWhat it costs.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 30 | 40 |\n",
            "wide",
            "wide",
        ),
        (
            "## Tall\n\nSee it.\n\n![Tall](assets/tall.png)\n",
            "## Tall\n\nSee it.\n\nNothing else.\n",
            "beside",
            "lead",
        ),
        (
            "## Tall\n\nSee it.\n\n![Tall](assets/tall.png)\n",
            "## Tall\n\nSee it.\n\n![The bay](assets/bay.png)\n",
            "beside",
            "beside",
        ),
    ];
    for (first, then, had, has) in changes {
        let mut e = engine();
        let (slides, _) = make(&mut e, first);
        assert_eq!(form(&slides[0]), had, "{first}");
        let out = update(&mut e, &slides[0].id, then.trim_end());
        assert_eq!(out, json!({ "changed": true }), "{then}");
        let slide = e.deck().slide(&slides[0].id).unwrap();
        assert_eq!(form(slide), has, "{then}");
        let element = sourced(slide).unwrap();
        assert_eq!(element.id(), sourced(&slides[0]).unwrap().id());
        assert_eq!(
            element.base().source.as_ref().unwrap().made,
            Some(made_of(element))
        );
        if !then.contains("Nothing else") {
            holds_all(slide, then);
        }
        canonical::check_structure(e.deck()).unwrap();
        // Nobody touched it, so the next change of the page is not taken for a person's.
        assert_eq!(
            update(&mut e, &slides[0].id, first.trim_end())["edited"],
            Value::Null
        );
    }
}

#[test]
fn a_change_by_hand_in_a_part_is_kept() {
    let mut e = engine();
    let (slides, _) = make(&mut e, "## How\n\n1. Count\n2. Draw\n3. Paint\n");
    let part = sourced(&slides[0]).unwrap();
    let word = part
        .children()
        .iter()
        .find(|c| c.text().is_some_and(|t| t.plain_text() == "Draw"))
        .unwrap()
        .id()
        .to_owned();
    e.apply(
        "set_text",
        json!({ "slide": slides[0].id, "id": word, "markdown": "Draw it twice" }),
    )
    .unwrap();
    let before = bytes(e.deck());
    let out = update(
        &mut e,
        &slides[0].id,
        "## How\n\n1. Count\n2. Draw\n3. Open",
    );
    assert_eq!(out["edited"], json!(true));
    assert_eq!(bytes(e.deck()), before);
}

#[test]
fn a_slide_an_earlier_version_made_is_updated_the_way_it_was_made() {
    // It had no word for its look: a title that is said again, and steps as a list.
    let page = "## How\n\nHow.\n\n1. Count\n2. Draw\n3. Paint\n";
    let mut e = engine();
    let mut entries = story(page);
    entries[0]["layout"] = json!("title-body");
    let made = e
        .apply("add_storyboard_slides", json!({ "entries": entries }))
        .unwrap()
        .output;
    let id = made["slides"][0].as_str().unwrap().to_owned();
    let slide = e.deck().slide(&id).unwrap().clone();
    assert_eq!(form(&slide), "");
    assert!(matches!(sourced(&slide), Some(Element::Text(_))));
    assert_eq!(
        update(&mut e, &id, page.trim_end()),
        json!({ "changed": false })
    );
    assert_eq!(e.deck().slide(&id).unwrap(), &slide);
    let out = update(&mut e, &id, "## How\n\nHow.\n\n1. Count\n2. Draw\n3. Open");
    assert_eq!(out, json!({ "changed": true }));
    let text = sourced(e.deck().slide(&id).unwrap())
        .unwrap()
        .text()
        .unwrap();
    assert_eq!(text.plain_text(), "How.\nCount\nDraw\nOpen");
}

#[test]
fn a_sentence_that_says_the_title_again_is_not_on_the_slide() {
    let mut e = engine();
    let (slides, out) = make(
        &mut e,
        "## The wheel turns\n\nThe wheel turns.\n\n## The chain\n\nThe chain.\n\n- It drives\n- It breaks\n",
    );
    assert_eq!(slides[0].layout, "section");
    assert_eq!(slides[0].notes, "The wheel turns.");
    assert_eq!(out["omitted"][0]["what"], "update", "{out}");
    let text = sourced(&slides[1]).unwrap().text().unwrap().plain_text();
    assert_eq!(text, "It drives\nIt breaks");
}

#[test]
fn a_title_that_is_a_figure_is_the_figure() {
    let mut e = engine();
    let (slides, out) = make(&mut e, "## 73%\n\nof riders wear a helmet\n");
    assert_eq!(slides[0].layout, "big-number");
    assert_eq!(out["omitted"], json!([]));
    let number = &slides[0].elements[0];
    assert_eq!(number.base().placeholder.as_deref(), Some("number"));
    assert_eq!(number.text().unwrap().plain_text(), "73%");
    assert_eq!(form(&slides[0]), "lead");
}

#[test]
fn slides_that_would_all_look_alike_do_not() {
    let six: String = (0..6)
        .map(|n| {
            format!(
                "## Part {n}\n\n- North: wool{n}\n- South: wine\n- East: grain\n- West: fish\n\n"
            )
        })
        .collect();
    let mut e = engine();
    let (slides, _) = make(&mut e, &six);
    let forms: Vec<String> = slides.iter().map(form).collect();
    assert!(
        !forms.windows(3).any(|w| w[0] == w[1] && w[1] == w[2]),
        "{forms:?}"
    );
    for (slide, section) in slides.iter().zip(draft_sections(&six)) {
        holds_all(slide, &section);
    }
}

#[test]
fn every_theme_shows_every_word() {
    for theme in crate::themes::all().into_iter().map(|t| t.name) {
        let mut e = Engine::create("t", &theme, 3).unwrap();
        let (slides, _) = make(&mut e, PAGE);
        for (slide, section) in slides.iter().zip(draft_sections(PAGE)) {
            holds_all(slide, &section);
        }
        for slide in &slides {
            for element in &slide.elements {
                if let Some((x, y, w, h)) = element.base().rect() {
                    let (right, foot) = (x + w, y + h);
                    assert!(
                        x >= -0.1 && y >= -0.1 && right <= 960.1 && foot <= 540.1,
                        "{theme}: {x} {y} {w} {h}"
                    );
                }
            }
        }
    }
}

/// Slides with little on them, as a page has them.
const SPARSE: &str = "\
## The answer

Start with one line.

## What we ask

- One lane
- A count

## What we heard

- Shops fear for their parking
- Parents want a kerb
- Drivers want signs

## Who gains

We asked in three streets.

- Riders
- Shops
- Schools
- Everyone who walks

## The driver said it

> I would rather drive ten people home than none.

## One thing

- Count who comes

## Who pays

- The city
- The state
- The shops
- The riders
- Nobody else
";

#[test]
fn little_on_a_slide_fills_it_in_every_design_and_at_every_size() {
    for theme in crate::themes::all().into_iter().filter(|t| t.is_calm()) {
        for (size, w, h) in crate::resize::PAGE_SIZES {
            let name = format!("{} at {size}", theme.name);
            let mut e = Engine::create_with(&crate::NewDeck {
                title: "t",
                theme: &theme.name,
                size: Some((w, h)),
                examples: false,
                seed: 3,
            })
            .unwrap();
            let (slides, _) = make(&mut e, SPARSE);
            for (slide, section) in slides.iter().zip(draft_sections(SPARSE)) {
                holds_all(slide, &section);
            }
            let forms: Vec<String> = slides.iter().map(form).collect();
            assert!(forms.windows(2).all(|w| w[0] != w[1]), "{name}: {forms:?}");
            assert_eq!([&forms[0], &forms[5]], ["lead", "lead"], "{name}");
            let wrong: Vec<String> = crate::lint::lint_deck(e.deck(), None)
                .issues
                .into_iter()
                .filter(|i| {
                    ["half-empty", "same-layout", "text-overflow"].contains(&i.rule.as_str())
                })
                .map(|i| format!("{:?} {}", i.slide, i.message))
                .collect();
            assert!(wrong.is_empty(), "{name}: {forms:?} {wrong:#?}");
        }
    }
}

#[test]
fn a_few_points_keep_their_look_when_the_page_changes() {
    let two = "## First\n\n- one\n- two\n- three\n\n## Second\n\n- one\n- two\n- three\n\n## Third\n\n- one\n- two\n- three\n";
    let mut e = engine();
    let (slides, _) = make(&mut e, two);
    let had: Vec<String> = slides.iter().map(form).collect();
    assert_eq!(had, ["large", "lines", "fields"]);
    for (slide, title) in slides.iter().zip(["First", "Second", "Third"]) {
        let now = format!("## {title}\n\n- one\n- two\n- three\n- four");
        update(&mut e, &slide.id, &now);
        let after = e.deck().slide(&slide.id).unwrap();
        assert_eq!(form(after), form(slide));
        holds_all(after, &now);
        // Too many for any of the looks: a list again.
        let long = format!("## {title}\n\n- a\n- b\n- c\n- d\n- e\n- f\n- g");
        update(&mut e, &slide.id, &long);
        holds_all(e.deck().slide(&slide.id).unwrap(), &long);
    }
}
