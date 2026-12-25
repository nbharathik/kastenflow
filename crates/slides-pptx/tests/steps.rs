//! A slide with steps in the file: a slide for each state, drawn as the editor draws that
//! step, with its title and its tag saying which, and the flags, sections and links that go
//! with its slide.

mod common;

use serde_json::{Value, json};
use slides_core::{Deck, Section};
use slides_pptx::{Options, StepsMode};

use common::inspect::{self, Package, package_with, root_attributes};
use common::{Builder, Files};

/// A rounded box with a label, fill and the theme's text colour.
fn card(label: &str, x: f64) -> Value {
    json!({
        "type": "shape", "shape": "roundRect", "x": x, "y": 200, "w": 240, "h": 120,
        "style": { "fill": { "color": "accent2" } },
        "text": { "paragraphs": [{ "runs": [{ "t": label }] }], "valign": "middle" }
    })
}

/// Four slides: the title slide, a plain one, `ReAct` with three boxes that appear one by one
/// (and notes), and a last one. Its pages are 1, 2, then 3 to 6, then 7.
struct Fixture {
    deck: Deck,
    stepped: String,
    plain: String,
}

fn fixture() -> Fixture {
    let mut b = Builder::new("Light", "Steps", 21);
    let plain = b.slide("title-only", json!({ "title": "Plain" }));
    let stepped = b.slide("title-only", json!({ "title": "ReAct" }));
    b.notes(&stepped.id, "Say hello.");
    let boxes = b.add(
        &stepped.id,
        json!([card("one", 40.0), card("two", 340.0), card("three", 640.0)]),
    );
    b.apply(
        "build_steps",
        json!({ "slide": stepped.id, "ids": boxes, "recipe": "reveal" }),
    );
    b.slide("title-only", json!({ "title": "Tail" }));
    Fixture {
        deck: b.deck(),
        stepped: stepped.id,
        plain: plain.id,
    }
}

fn export(deck: &Deck, options: &Options) -> Package {
    package_with(deck, &Files::default(), options)
}

fn slide_xml(package: &Package, number: usize) -> String {
    String::from_utf8_lossy(&package.parts[&format!("ppt/slides/slide{number}.xml")]).into_owned()
}

fn notes_xml(package: &Package, number: usize) -> Option<String> {
    package
        .parts
        .get(&format!("ppt/notesSlides/notesSlide{number}.xml"))
        .map(|bytes| String::from_utf8_lossy(bytes).into_owned())
}

/// What the tag of a page says: the slide it is, and which page of it.
fn tag_of(package: &Package, number: usize) -> String {
    let name = format!("ppt/tags/tag{number}.xml");
    inspect::elements(&name, &package.parts[&name])
        .into_iter()
        .find(|(element, _)| element == "p:tag")
        .map(|(_, attributes)| attributes["val"].clone())
        .unwrap_or_default()
}

fn shows(xml: &str, words: &str) -> bool {
    xml.contains(&format!("<a:t>{words}</a:t>"))
}

fn problems(package: &Package) -> Vec<String> {
    inspect::problems(package)
}

#[test]
fn a_slide_with_steps_is_a_slide_for_each_state() {
    let Fixture { deck, .. } = fixture();
    let package = export(&deck, &Options::default());
    // The title slide, the plain one, the four states of the stepped one, and the last.
    assert_eq!(inspect::slide_names(&package).len(), 1 + 1 + 4 + 1);
    let app = String::from_utf8_lossy(&package.parts["docProps/app.xml"]).into_owned();
    assert!(app.contains("<Slides>7</Slides>"), "{app}");
    assert_eq!(problems(&package), Vec::<String>::new());
}

#[test]
fn each_page_draws_the_state_of_its_step() {
    let Fixture { deck, .. } = fixture();
    let package = export(&deck, &Options::default());
    for (step, boxes) in [
        (0, vec![]),
        (1, vec!["one"]),
        (2, vec!["one", "two"]),
        (3, vec!["one", "two", "three"]),
    ] {
        let xml = slide_xml(&package, 3 + step);
        for label in ["one", "two", "three"] {
            assert_eq!(
                shows(&xml, label),
                boxes.contains(&label),
                "{label} on the page for step {step}"
            );
        }
    }
    // The slides around it are as they were.
    assert!(shows(&slide_xml(&package, 2), "Plain"));
    assert!(shows(&slide_xml(&package, 7), "Tail"));
}

#[test]
fn a_title_says_which_page_it_is_in_the_file_only() {
    let Fixture { deck, .. } = fixture();
    let before = slides_core::canonical::write(&deck).unwrap_or_default();
    let package = export(&deck, &Options::default());
    for step in 0..=3 {
        let xml = slide_xml(&package, 3 + step);
        assert!(shows(&xml, "ReAct"), "{xml}");
        assert!(shows(&xml, &format!(" ({}/4)", step + 1)), "{xml}");
    }
    for plain in [1, 2, 7] {
        assert!(
            !slide_xml(&package, plain).contains(" (1/"),
            "slide {plain}"
        );
    }
    assert_eq!(
        slides_core::canonical::write(&deck).unwrap_or_default(),
        before
    );
}

#[test]
fn each_page_has_the_slides_notes_as_they_are_and_a_tag_naming_the_page() {
    let Fixture {
        deck,
        stepped,
        plain,
    } = fixture();
    let package = export(&deck, &Options::default());
    for step in 0..=3 {
        let notes = notes_xml(&package, 3 + step).unwrap_or_default();
        assert!(shows(&notes, "Say hello."), "{notes}");
        assert!(!notes.contains("kasten"), "nothing else to read: {notes}");
        assert_eq!(
            tag_of(&package, 3 + step),
            format!("{stepped} step {}/4", step + 1)
        );
        assert!(slide_xml(&package, 3 + step).contains("<p:custDataLst><p:tags r:id="));
    }
    assert_eq!(tag_of(&package, 2), plain);
    for other in [1, 2, 7] {
        assert_eq!(
            notes_xml(&package, other),
            None,
            "slide {other} has no notes"
        );
    }
    let without = export(
        &deck,
        &Options {
            notes: false,
            ..Options::default()
        },
    );
    assert!(without.parts.keys().all(|name| !name.contains("notes")));
    assert_eq!(tag_of(&without, 3), format!("{stepped} step 1/4"));
    assert_eq!(problems(&without), Vec::<String>::new());
}

#[test]
fn hidden_and_backup_flags_go_to_every_page_of_a_slide() {
    let Fixture {
        mut deck, stepped, ..
    } = fixture();
    let at = deck.index_of(&stepped).unwrap_or_default();
    deck.slides[at].hidden = true;
    let package = export(
        &deck,
        &Options {
            include_hidden: true,
            ..Options::default()
        },
    );
    let hidden: Vec<bool> = inspect::slide_names(&package)
        .iter()
        .map(|part| {
            root_attributes(&package, part)
                .get("show")
                .is_some_and(|s| s == "0")
        })
        .collect();
    assert_eq!(hidden, [false, false, true, true, true, true, false]);
    let app = String::from_utf8_lossy(&package.parts["docProps/app.xml"]).into_owned();
    assert!(app.contains("<HiddenSlides>4</HiddenSlides>"), "{app}");

    let lean = export(
        &deck,
        &Options {
            include_hidden: false,
            ..Options::default()
        },
    );
    assert_eq!(
        inspect::slide_names(&lean).len(),
        3,
        "all four pages go together"
    );
    assert_eq!(problems(&lean), Vec::<String>::new());
}

#[test]
fn a_section_holds_every_page_of_its_slides_once_and_starts_at_the_first() {
    let Fixture {
        mut deck,
        stepped,
        plain,
    } = fixture();
    let first = deck.slides[0].id.clone();
    let last = deck.slides[3].id.clone();
    deck.sections = [("Opening", &first), ("Middle", &stepped), ("End", &last)]
        .into_iter()
        .map(|(title, at)| Section {
            title: title.to_owned(),
            starts_at: at.clone(),
            extra: slides_core::Extra::new(),
        })
        .collect();
    let _ = plain;
    let package = export(&deck, &Options::default());
    let all = inspect::elements("presentation", &package.parts["ppt/presentation.xml"]);
    let ids: Vec<&str> = all
        .iter()
        .filter(|(n, _)| n == "p:sldId")
        .map(|(_, a)| a["id"].as_str())
        .collect();
    assert_eq!(ids.len(), 7);
    // In the file order, the ids of each section in turn.
    let mut sections: Vec<(String, Vec<&str>)> = Vec::new();
    for (name, attrs) in &all {
        match name.as_str() {
            "p14:section" => sections.push((attrs["name"].clone(), Vec::new())),
            "p14:sldId" => {
                if let Some((_, list)) = sections.last_mut() {
                    list.push(attrs["id"].as_str());
                }
            }
            _ => {}
        }
    }
    assert_eq!(
        sections,
        [
            ("Opening".to_owned(), ids[0..2].to_vec()),
            ("Middle".to_owned(), ids[2..6].to_vec()),
            ("End".to_owned(), ids[6..7].to_vec()),
        ],
        "the middle section starts at the first page of its slide and holds all four"
    );
}

#[test]
fn final_writes_one_slide_for_each_slide_in_the_state_after_the_last_click() {
    let Fixture {
        deck, stepped: id, ..
    } = fixture();
    let package = export(
        &deck,
        &Options {
            steps: StepsMode::Final,
            ..Options::default()
        },
    );
    assert_eq!(inspect::slide_names(&package).len(), 4);
    let stepped = slide_xml(&package, 3);
    for label in ["one", "two", "three"] {
        assert!(shows(&stepped, label));
    }
    assert!(
        shows(&stepped, "ReAct") && !stepped.contains(" (4/4)"),
        "no suffix on the one slide"
    );
    let notes = notes_xml(&package, 3).unwrap_or_default();
    assert!(shows(&notes, "Say hello."), "{notes}");
    assert_eq!(tag_of(&package, 3), id, "the slide, and no page of it");
    assert_eq!(problems(&package), Vec::<String>::new());
}

#[test]
fn a_link_to_a_slide_with_steps_goes_to_its_first_page() {
    let Fixture {
        mut deck,
        stepped,
        plain,
    } = fixture();
    let at = deck.index_of(&plain).unwrap_or_default();
    let mut link: slides_core::Element = serde_json::from_value(json!({
        "type": "text", "id": "jump", "x": 40, "y": 400, "w": 200, "h": 40,
        "link": format!("slide:{stepped}"),
        "text": { "paragraphs": [{ "runs": [{ "t": "go" }] }] }
    }))
    .unwrap_or_else(|e| panic!("{e}"));
    link.base_mut().id = "jump".into();
    deck.slides[at].elements.push(link);
    let package = export(&deck, &Options::default());
    let rels = inspect::relationships(&package, "ppt/slides/_rels/slide2.xml.rels");
    assert!(
        rels.iter().any(|r| r.target == "slide3.xml" && !r.external),
        "the first page of the slide: {:?}",
        rels.iter().map(|r| &r.target).collect::<Vec<_>>()
    );
}

/// Whether `program` runs here at all.
fn have(program: &str, arg: &str) -> bool {
    std::process::Command::new(program)
        .arg(arg)
        .output()
        .is_ok_and(|out| out.status.success())
}

#[test]
#[ignore = "needs LibreOffice and pdfinfo; run by hand: cargo test -p slides-pptx --test steps libreoffice -- --ignored"]
fn libreoffice_reads_every_page_of_a_stepped_deck() {
    if !have("soffice", "--version") || !have("pdfinfo", "-v") {
        eprintln!("soffice or pdfinfo is missing; nothing was checked");
        return;
    }
    let Fixture { deck, .. } = fixture();
    let dir = std::env::temp_dir().join(format!("slides-steps-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap_or_else(|e| panic!("{e}"));
    for (name, steps, pages) in [
        ("expanded", StepsMode::Expand, 7),
        ("final", StepsMode::Final, 4),
    ] {
        let file = dir.join(format!("{name}.pptx"));
        let options = Options {
            steps,
            ..Options::default()
        };
        let bytes = slides_pptx::export(&deck, &Files::default(), &options)
            .unwrap_or_else(|e| panic!("{e}"))
            .bytes;
        std::fs::write(&file, bytes).unwrap_or_else(|e| panic!("{e}"));
        let converted = std::process::Command::new("soffice")
            .args(["--headless", "--convert-to", "pdf", "--outdir"])
            .arg(&dir)
            .arg(&file)
            .output()
            .unwrap_or_else(|e| panic!("soffice: {e}"));
        assert!(converted.status.success(), "{name}: {converted:?}");
        let info = std::process::Command::new("pdfinfo")
            .arg(dir.join(format!("{name}.pdf")))
            .output()
            .unwrap_or_else(|e| panic!("pdfinfo: {e}"));
        let text = String::from_utf8_lossy(&info.stdout).into_owned();
        let counted = text
            .lines()
            .find_map(|line| line.strip_prefix("Pages:"))
            .and_then(|n| n.trim().parse::<usize>().ok());
        assert_eq!(counted, Some(pages), "{name}: {text}");
    }
}

fn animated() -> Options {
    Options {
        steps: StepsMode::Animate,
        ..Options::default()
    }
}

#[test]
fn a_slide_powerpoint_can_play_stays_one_and_one_it_cannot_is_a_page_for_each_state() {
    let mut b = Builder::new("Light", "Steps", 5);
    let come = b.slide("title-only", json!({ "title": "Come" }));
    let ids = b.add(&come.id, json!([card("one", 40.0), card("two", 340.0)]));
    b.apply(
        "build_steps",
        json!({ "slide": come.id, "ids": ids, "recipe": "reveal" }),
    );
    let walk = b.slide("title-only", json!({ "title": "Walk" }));
    let ids = b.add(&walk.id, json!([card("one", 40.0), card("two", 340.0)]));
    b.apply(
        "build_steps",
        json!({ "slide": walk.id, "ids": ids, "recipe": "walkthrough" }),
    );
    let deck = b.deck();
    let package = export(&deck, &animated());
    // The title slide, the animated one, and three states of the one that dims.
    assert_eq!(inspect::slide_names(&package).len(), 5);
    assert!(slide_xml(&package, 2).contains("<p:timing>"));
    for page in 3..=5 {
        let xml = slide_xml(&package, page);
        assert!(!xml.contains("<p:timing>"), "{xml}");
        assert!(!xml.contains("/3)"), "the title stays as it is: {xml}");
    }
}

#[test]
fn a_list_that_comes_item_by_item_is_animated_by_paragraph() {
    let mut b = Builder::new("Light", "Steps", 6);
    let slide = b.slide("title-only", json!({ "title": "List" }));
    let ids = b.add(
        &slide.id,
        json!([{ "type": "text", "x": 60, "y": 150, "w": 500, "h": 200, "text": { "paragraphs": [
            { "runs": [{ "t": "first" }], "list": "bullet" },
            { "runs": [{ "t": "second" }], "list": "bullet" }
        ] } }]),
    );
    b.apply(
        "build_steps",
        json!({ "slide": slide.id, "ids": ids, "recipe": "reveal" }),
    );
    let package = export(&b.deck(), &animated());
    assert_eq!(inspect::slide_names(&package).len(), 2);
    let xml = slide_xml(&package, 2);
    assert!(
        xml.contains(r#"<p:pRg st="0" end="0"/>"#) && xml.contains(r#"<p:pRg st="1" end="1"/>"#),
        "{xml}"
    );
    assert_eq!(xml.matches(r#"build="p""#).count(), 1, "{xml}");
}

#[test]
fn the_number_on_a_page_is_that_of_its_slide_and_the_notes_hold_only_what_was_written() {
    let mut deck = fixture().deck;
    deck.present.slide_numbers = true;
    let package = export(&deck, &Options::default());
    let numbered = |page: usize, number: &str| {
        let xml = slide_xml(&package, page);
        assert!(!xml.contains("slidenum"), "page {page}: {xml}");
        assert!(
            xml.contains(&format!("<a:t>{number}</a:t>")),
            "page {page} says {number}: {xml}"
        );
    };
    for page in 3..=6 {
        numbered(page, "3");
        let notes = notes_xml(&package, page).expect("notes");
        assert!(
            notes.contains("Say hello.") && !notes.contains("/4)"),
            "{notes}"
        );
    }
    numbered(7, "4");
    // Where every slide is one page the field stays, so that slides can be moved about.
    let whole = export(
        &deck,
        &Options {
            steps: StepsMode::Final,
            ..Options::default()
        },
    );
    assert!(!slide_xml(&whole, 3).contains("<a:t>3</a:t>"));
}

#[test]
fn one_slide_can_be_written_alone_even_a_hidden_one() {
    let Fixture {
        mut deck, plain, ..
    } = fixture();
    let at = deck.slides.iter().position(|s| s.id == plain).expect("it");
    deck.slides[at].hidden = true;
    let options = Options {
        only: Some(plain),
        ..Options::default()
    };
    let package = export(&deck, &options);
    assert_eq!(inspect::slide_names(&package).len(), 1);
    assert!(!slide_xml(&package, 1).contains(r#"show="0""#));
    assert!(inspect::problems(&package).is_empty());
}
