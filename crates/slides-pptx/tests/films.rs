//! A picture that was a living animation: its film is a video PowerPoint plays, its picture is the poster, and the name
//! of the animation's file goes along and comes back.

mod common;

use common::inspect::{Package, elements, package_with, relationships};
use common::{Files, samples};
use serde_json::{Value, json};
use slides_core::{Deck, Element};
use slides_pptx::import::{ImportOptions, import};
use slides_pptx::{Options, export};

const SLIDE: &str = "ppt/slides/slide1.xml";

fn files() -> Files {
    let mut files = Files::default();
    files.0.insert(
        "stills/1.png".into(),
        samples::solid(320, 180, [20, 80, 200]),
    );
    files.0.insert(
        "films/1.mp4".into(),
        b"\0\0\0\x18ftypisom\0\0\x02\0isommp41".to_vec(),
    );
    files
}

fn deck_with(more: Value) -> Deck {
    let mut deck = slides_core::Engine::create("Films", "Light", 5)
        .unwrap()
        .into_deck();
    let mut element = json!({ "type": "image", "id": "e-film", "x": 40, "y": 100, "w": 640, "h": 360, "src": "stills/1.png", "alt": "A pendulum" });
    element
        .as_object_mut()
        .unwrap()
        .extend(more.as_object().unwrap().clone());
    deck.slides[0]
        .elements
        .push(serde_json::from_value(element).unwrap());
    deck
}

fn text(package: &Package) -> String {
    String::from_utf8_lossy(&package.parts[SLIDE]).into_owned()
}

/// The numbers of the timing are each used once, as the schema asks.
fn assert_numbers_are_unique(package: &Package) {
    let mut ids: Vec<String> = elements(SLIDE, &package.parts[SLIDE])
        .into_iter()
        .filter(|(name, _)| name == "p:cTn")
        .map(|(_, a)| a["id"].clone())
        .collect();
    let all = ids.len();
    ids.sort();
    ids.dedup();
    assert_eq!(ids.len(), all);
}

#[test]
fn a_film_is_a_video_with_its_poster_that_starts_with_the_page() {
    let deck = deck_with(json!({ "film": { "src": "films/1.mp4", "seconds": 2.5, "loop": true } }));
    let package = package_with(&deck, &files(), &Options::default());
    let slide = text(&package);
    assert!(
        slide.contains(r#"action="ppaction://media""#)
            && slide.contains("<a:videoFile r:link=")
            && slide.contains("<p14:media "),
        "{slide}"
    );
    assert!(
        slide.contains(r#"<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>"#),
        "{slide}"
    );
    assert!(slide.contains(r#"dur="2500""#), "{slide}");
    assert!(slide.contains(r#"repeatCount="indefinite""#), "{slide}");
    assert_numbers_are_unique(&package);
    let rels = relationships(&package, "ppt/slides/_rels/slide1.xml.rels");
    let films = rels.iter().filter(|r| r.target.ends_with(".mp4")).count();
    assert_eq!(films, 2, "the film is linked and embedded");
    let types = String::from_utf8_lossy(&package.parts["[Content_Types].xml"]).into_owned();
    assert!(
        types.contains(r#"Extension="mp4" ContentType="video/mp4""#),
        "{types}"
    );
}

#[test]
fn a_film_that_waits_starts_with_a_click() {
    let deck = deck_with(json!({ "film": { "src": "films/1.mp4", "seconds": 1, "click": true } }));
    let slide = text(&package_with(&deck, &files(), &Options::default()));
    assert!(slide.contains(r#"nodeType="clickEffect""#), "{slide}");
    assert!(!slide.contains("onBegin"), "{slide}");
    assert!(!slide.contains("repeatCount"), "{slide}");
}

#[test]
fn a_film_that_is_missing_or_no_film_leaves_its_picture_and_a_warning() {
    for src in ["films/2.mp4", "stills/1.png"] {
        let deck = deck_with(json!({ "film": { "src": src } }));
        let made = export(&deck, &files(), &Options::default()).unwrap();
        assert!(
            made.warnings.iter().any(|w| w.message.contains(src)),
            "{:?}",
            made.warnings
        );
        let slide = text(&package_with(&deck, &files(), &Options::default()));
        assert!(
            slide.contains("<p:pic>") && !slide.contains("videoFile"),
            "{slide}"
        );
        assert!(!slide.contains("p:timing"), "{slide}");
    }
}

#[test]
fn the_animation_comes_back_with_the_file_as_a_picture_that_names_it() {
    let from = json!({ "start": "click", "steps": [0, 1], "values": { "n": "a \"b\" & c" } });
    for film in [json!({}), json!({ "film": { "src": "films/1.mp4" } })] {
        let mut more =
            json!({ "animationFile": "assets/pendulum.animation.svg", "animation": from });
        more.as_object_mut()
            .unwrap()
            .extend(film.as_object().unwrap().clone());
        let made = export(&deck_with(more), &files(), &Options::default()).unwrap();
        let read = import(&made.bytes, &ImportOptions::default()).unwrap();
        let picture = read.deck.slides[0]
            .elements
            .iter()
            .find_map(|e| match e {
                Element::Image(i) => Some(i),
                _ => None,
            })
            .expect("a picture");
        assert!(picture.src.ends_with(".png"), "{}", picture.src);
        assert_eq!(
            picture.extra["animationFile"],
            "assets/pendulum.animation.svg"
        );
        assert_eq!(picture.extra["animation"], from);
        assert!(!picture.extra.contains_key("film"));
    }
}

#[test]
fn a_file_without_markers_names_no_animation() {
    let deck = deck_with(json!({ "animationFile": "assets/pendulum.animation.svg" }));
    let package = package_with(
        &deck,
        &files(),
        &Options {
            markers: false,
            ..Options::default()
        },
    );
    assert!(!package.parts.keys().any(|name| name.contains("ppt/tags/")));
}
