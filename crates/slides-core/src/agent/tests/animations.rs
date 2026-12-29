//! Living animations: an agent's program is run where programs run (the store's `run_animation`; here a stand-in) before
//! anything is kept, and one that does not run, or a place that is not there, leaves the deck and its pictures as they were.

use serde_json::{Value, json};

use super::{Kit, OUTLINE, with_picture};
use crate::agent::images::tests::png;
use crate::agent::{AnimationFacts, AnimationRan, AnimationStep, StoreError};
use crate::model::{AnimationStart, Element, ImageEl};

fn step(name: &str, auto: bool) -> AnimationStep {
    AnimationStep {
        name: name.to_owned(),
        seconds: 2.0,
        auto,
    }
}

fn ran(steps: Vec<AnimationStep>, code: &str) -> AnimationRan {
    let text = format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"960\" height=\"540\" viewBox=\"0 0 960 540\"><title>{}</title></svg>",
        code.len()
    );
    AnimationRan {
        name: "falling-ball.animation.svg".to_owned(),
        text,
        facts: AnimationFacts {
            title: "Falling ball".to_owned(),
            description: Some("A ball falls and bounces.".to_owned()),
            width: 960,
            height: 540,
            steps,
            inputs: vec![json!({ "name": "height", "kind": "number", "value": "4" })],
            code: code.to_owned(),
            drawn: true,
        },
        said: "It runs. It lasts 6.0 seconds.".to_owned(),
        sheet: Some(png(30, 20)),
    }
}

fn three() -> Vec<AnimationStep> {
    vec![
        step("Hold", false),
        step("Fall", true),
        step("Bounce", false),
    ]
}

/// A deck, and the id of a slide of it with room.
fn deck(kit: &mut Kit) -> (String, String) {
    let name = kit.make(OUTLINE);
    let slide = kit.deck(&name).slides[3].id.clone();
    (name, slide)
}

fn on_slide(kit: &Kit, name: &str, slide: &str) -> Vec<ImageEl> {
    let deck = kit.deck(name);
    let slide = deck.slide(slide).unwrap();
    super::super::animation_facts::in_slide(slide)
        .into_iter()
        .cloned()
        .collect()
}

fn args(name: &str, slide: &str) -> Value {
    json!({ "deck": name, "slide": slide, "code": "play(create(circle()));", "title": "Falling ball",
        "box": { "x": 100, "y": 100, "w": 480, "h": 400 } })
}

/// Places the animation of three steps, and has the store know its file from then on.
fn place(kit: &mut Kit, name: &str, slide: &str) -> (Value, String) {
    let it = ran(three(), "play(create(circle()));");
    kit.store.animation_answers.push_back(Ok(it.clone()));
    let out = kit.ok("place_animation", args(name, slide));
    let file = out["animation"]["file"].as_str().unwrap().to_owned();
    kit.store.animations.insert(file.clone(), it.facts);
    (out, file)
}

#[test]
fn one_that_runs_goes_on_the_slide_with_its_steps_in_one_change() {
    let mut kit = Kit::new();
    let (name, slide) = deck(&mut kit);
    let saved = kit.store.versions.len();
    kit.store
        .animation_answers
        .push_back(Ok(ran(three(), "play(create(circle()));")));
    let out = kit.call("place_animation", args(&name, &slide)).unwrap();
    assert_eq!(out.images.len(), 1, "the sheet is shown");
    let told = out.data.unwrap()["animation"].clone();
    assert!(told["check"].as_str().unwrap().starts_with("It runs"));
    assert_eq!(told["steps"][2]["waitsForClick"], false);
    assert_eq!(kit.store.versions.len(), saved + 1, "one change");

    let there = on_slide(&kit, &name, &slide);
    let how = there[0].animation().unwrap();
    // The third goes on by itself, so two clicks play all of it.
    assert_eq!((how.start, how.steps), (AnimationStart::Auto, vec![0, 1]));
    assert_eq!(
        there[0].base.alt.as_deref(),
        Some("A ball falls and bounces.")
    );
    assert!(kit.store.assets.contains_key(&there[0].src));
    let (_, _, w, h) = there[0].base.rect().unwrap();
    assert!(
        (w / h - 960.0 / 540.0).abs() < 0.01,
        "in its own proportions"
    );
    assert!(kit.deck(&name).slide(&slide).unwrap().steps >= 1);
}

#[test]
fn what_cannot_be_placed_leaves_the_deck_and_the_pictures_as_they_were() {
    let mut kit = Kit::new();
    let (name, slide) = deck(&mut kit);
    let text = kit.store.decks[&name].clone();
    let assets = kit.store.assets.clone();
    let with = |more: Value| {
        let mut all = args(&name, &slide);
        for (key, value) in more.as_object().unwrap() {
            all[key] = value.clone();
        }
        all
    };
    // A program that does not run: its fault, with the line.
    kit.store
        .animation_answers
        .push_back(Err(StoreError::Invalid(
            "The animation was not placed. It does not run. `cirle` is not defined\n  line 3"
                .to_owned(),
        )));
    let why = kit.err("place_animation", args(&name, &slide));
    assert!(why.contains("line 3"), "{why}");
    // Told before anything is run.
    let asked = kit.store.animated.len();
    for (more, word) in [
        (
            json!({ "box": null, "placeholder": "nowhere" }),
            "Say where",
        ),
        (json!({ "id": "e-none" }), "e-none"),
        (json!({ "replaces": ["e-none"] }), "e-none"),
        (json!({ "code": " " }), "code"),
        (json!({ "title": "" }), "title"),
        (json!({ "width": 50 }), "width"),
        (json!({ "height": 4097 }), "height"),
    ] {
        let why = kit.err("place_animation", with(more.clone()));
        assert!(why.contains(word), "{more}: {why}");
    }
    assert_eq!(kit.store.animated.len(), asked);
    // It runs, and what is asked of it on the slide does not fit it.
    for (more, word) in [
        (json!({ "steps": [0, 7] }), "3 steps"),
        (json!({ "steps": [1, 0] }), ""),
        (json!({ "values": { "speed": "2" } }), "height"),
        (json!({ "start": "later" }), "start"),
    ] {
        kit.store.animation_answers.push_back(Ok(ran(three(), "x")));
        let why = kit.err("place_animation", with(more.clone()));
        assert!(why.contains(word), "{more}: {why}");
    }
    assert_eq!(kit.store.decks[&name], text);
    assert_eq!(kit.store.assets, assets);
}

#[test]
fn how_it_behaves_is_changed_without_running_it_and_its_program_makes_a_new_file() {
    let mut kit = Kit::new();
    let (name, slide) = deck(&mut kit);
    let (_, first) = place(&mut kit, &name, &slide);
    let id = on_slide(&kit, &name, &slide)[0].base.id.clone();
    let runs = kit.store.animated.len();
    let change = |more: Value| {
        let mut all = json!({ "deck": name, "slide": slide, "id": id });
        for (key, value) in more.as_object().unwrap() {
            all[key] = value.clone();
        }
        all
    };
    kit.ok(
        "place_animation",
        change(json!({ "start": "click", "loop": true, "values": { "height": 7 } })),
    );
    kit.ok(
        "place_animation",
        change(json!({ "steps": [], "values": {}, "loop": false })),
    );
    let image = &on_slide(&kit, &name, &slide)[0];
    let how = image.animation().unwrap();
    assert_eq!(how.start, AnimationStart::Click);
    assert!(how.steps.is_empty() && how.values.is_empty() && how.looped == Some(false));
    assert_eq!(image.src, first);
    assert_eq!(kit.store.animated.len(), runs, "nothing was run");

    let before = image.base.rect();
    kit.store
        .animation_answers
        .push_back(Ok(ran(vec![step("All", false)], "other();")));
    let out = kit.ok("place_animation", change(json!({ "code": "other();" })));
    let job = kit.store.animated.last().unwrap();
    assert_eq!(
        (job.from.as_deref(), job.title.as_deref()),
        (Some(first.as_str()), None)
    );
    let image = &on_slide(&kit, &name, &slide)[0];
    assert_ne!(image.src, first);
    assert_eq!(out["animation"]["file"], json!(image.src));
    assert_eq!(image.base.rect(), before);
    assert!(kit.store.assets.contains_key(&first), "the old file stays");
}

#[test]
fn it_names_what_it_was_made_in_the_place_of_and_leaves_it_there() {
    let mut kit = Kit::new();
    let (name, slide) = deck(&mut kit);
    let src = with_picture(&mut kit, "ball.png", 200, 100);
    let placed = kit.ok("place_image", json!({ "deck": name, "slide": slide, "src": src, "alt": "A ball", "box": { "x": 100, "y": 150, "w": 320, "h": 180 } }));
    let old = placed["result"]["element"].clone();
    kit.store.animation_answers.push_back(Ok(ran(three(), "x")));
    let mut all = args(&name, &slide);
    all["replaces"] = json!([old]);
    all["width"] = json!(1279.8);
    all["height"] = json!(720);
    all["at"] = json!(1);
    all.as_object_mut().unwrap().remove("box");
    kit.ok("place_animation", all);
    let job = kit.store.animated.last().unwrap();
    assert_eq!((job.width, job.height), (Some(1280), Some(720)));
    let deck = kit.deck(&name);
    assert!(
        matches!(deck.slide(&slide).unwrap().element(old.as_str().unwrap()), Some(Element::Image(i)) if i.src == src)
    );
    let image = &on_slide(&kit, &name, &slide)[0];
    assert_eq!(image.extra["x-replaces"], json!([old]));
    assert_eq!(image.animation().unwrap().at, Some(1));
    let (x, y, w, h) = image.base.rect().unwrap();
    assert!(x >= 99.0 && y >= 149.0 && x + w <= 421.0 && y + h <= 331.0);
}

#[test]
fn an_agent_that_reads_the_slide_sees_that_it_is_an_animation() {
    let mut kit = Kit::new();
    let (name, slide) = deck(&mut kit);
    assert!(
        kit.ok("get_slide", json!({ "deck": name, "slide": slide }))
            .get("animations")
            .is_none()
    );
    let (_, file) = place(&mut kit, &name, &slide);
    let read = kit.ok("get_slide", json!({ "deck": name, "slide": slide }));
    let it = &read["animations"][0];
    assert_eq!(
        (&it["file"], &it["title"]),
        (&json!(file), &json!("Falling ball"))
    );
    assert_eq!(it["steps"][0]["name"], "Hold");
    assert_eq!(it["code"], "play(create(circle()));");
    assert_eq!(it["inputs"][0]["name"], "height");
    let deck = kit.ok("get_deck", json!({ "deck": name })).to_string();
    assert!(deck.contains("animation"), "{deck}");
    // A file that is gone is told, not hidden.
    kit.store.animations.clear();
    let read = kit.ok("get_slide", json!({ "deck": name, "slide": slide }));
    assert!(read["animations"][0]["problem"].is_string());
}

#[test]
fn lint_says_what_an_animation_needs() {
    let mut kit = Kit::new();
    let (name, slide) = deck(&mut kit);
    place(&mut kit, &name, &slide);
    // A deck written by hand, with too few steps and no description.
    let mut deck: Value = serde_json::from_str(&kit.store.decks[&name]).unwrap();
    let it = deck["slides"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|s| s["id"] == json!(slide))
        .unwrap();
    it["steps"] = json!(0);
    for element in it["elements"].as_array_mut().unwrap() {
        if element.get("animation").is_some() {
            element.as_object_mut().unwrap().remove("alt");
        }
    }
    kit.store.put(&name, &deck.to_string());
    let lint = kit.call("lint_deck", json!({ "deck": name })).unwrap().text;
    assert!(
        lint.contains("missing-alt") && lint.contains("step-orphan"),
        "{lint}"
    );
}
