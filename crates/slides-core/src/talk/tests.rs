use super::*;
use crate::model::{Element, Slide};
use crate::page::Sizes;

const TALK: &str = "---\nlayout: talk\n---\nA short tour\n\nWelcome, everybody. Today I show how a model uses a tool, and why that matters.\n\n## What a tool is\n\n- Something the model can call\n- It answers with text\n\nThe model never runs anything itself; it only asks, and the program around it answers.\n\n## How a call goes\n\n1. Ask\n2. Call\n3. Answer\n\n## 73% fewer mistakes\n\n73% of the errors went away\n\n# What comes next\n\n## Two ways\n\n- Local: runs on this computer\n- Remote: runs somewhere else\n\n## Only words to say\n\nThis is what I say while the title stands there alone, for as long as it takes.\n";

fn made(plan: &[TalkSlide]) -> Vec<Slide> {
    let maker = Maker::named("Light").unwrap();
    plan.iter().map(|s| maker.slide(s, &Sizes::new())).collect()
}

fn part_name(slide: &Slide) -> Option<String> {
    slide.elements.iter().find_map(|e| match e {
        Element::Group(g) => g.base.name.clone(),
        _ => None,
    })
}

#[test]
fn a_page_becomes_the_slides_its_headings_say() {
    let plan = plan(TALK, "Tool use");
    let heads: Vec<(&str, SlideKind, usize)> = plan
        .iter()
        .map(|s| (s.heading.as_str(), s.kind, s.section))
        .collect();
    assert_eq!(
        heads,
        [
            ("Tool use", SlideKind::Title, 0),
            ("What a tool is", SlideKind::Slide, 1),
            ("How a call goes", SlideKind::Slide, 2),
            ("73% fewer mistakes", SlideKind::Slide, 3),
            ("What comes next", SlideKind::Section, 4),
            ("Two ways", SlideKind::Slide, 5),
            ("Only words to say", SlideKind::Slide, 6),
        ]
    );
    assert_eq!(plan[0].shows, ["A short tour"]);
    assert!(plan[0].notes.starts_with("Welcome, everybody."));
    assert!(plan[1].notes.starts_with("The model never"));
    let slides = made(&plan);
    assert_eq!(slides[0].layout, "title");
    assert_eq!(slides[1].layout, "title-body");
    assert_eq!(part_name(&slides[2]).as_deref(), Some("Steps"));
    assert_eq!(part_name(&slides[3]).as_deref(), Some("Key number"));
    assert_eq!(slides[4].layout, "section");
    assert_eq!(part_name(&slides[5]).as_deref(), Some("Comparison"));
    assert_eq!(slides[6].layout, "section");
    assert!(slides[6].background.is_some());
}

#[test]
fn longer_sentences_are_said_and_short_lines_shown() {
    for shown in [
        "A short line",
        "It answers with text.",
        "73% of the riders wear a helmet on the way to work",
        "\u{201c}Simplicity is prerequisite for reliability, and nobody ever said that it would be easy.\u{201d}",
        "",
    ] {
        assert!(!is_spoken(shown), "{shown}");
    }
    for said in [
        "Today I want to show you how all of that works.",
        "It asks. The program around it answers, and the model goes on from there.",
        "a line without an end that goes on and on and on, far past what anybody reads on a slide",
    ] {
        assert!(is_spoken(said), "{said}");
    }
}

#[test]
fn a_comment_decides_otherwise_for_one_block() {
    let page = "## One\n<!-- look: two-by-two -->\n\n<!-- say -->\n- a\n- b\n\n<!-- show -->\nThis longer sentence is on the slide because the page says so, whatever the rule says.\n\nShort\n";
    let slides = plan(page, "T");
    let one = &slides[1];
    assert_eq!(one.look.as_deref(), Some("two-by-two"));
    assert_eq!(one.notes, "- a\n- b");
    assert_eq!(one.shows.len(), 2);
    assert_eq!(one.first_block, 1);
    // A look that does not fit the words leaves the usual slide.
    assert_eq!(made(&slides)[1].layout, "title-body");
}

#[test]
fn a_slide_never_holds_too_much() {
    let list: String = (1..=20).map(|n| format!("- Point number {n}\n")).collect();
    let slides = plan(&format!("## Long\n\n{list}"), "T");
    let parts: Vec<usize> = slides[1..]
        .iter()
        .map(|s| s.shows[0].lines().count())
        .collect();
    assert_eq!(parts.iter().sum::<usize>(), 20);
    assert_eq!(parts.len(), 3);
    assert!(
        slides[1..]
            .iter()
            .all(|s| s.parts == 3 && s.heading == "Long")
    );
    let two = plan("## Two\n\n![a](a.png)\n\n![b](b.png)\n", "T");
    assert_eq!(two.len(), 3);
}

#[test]
fn every_word_that_is_shown_or_said_is_kept() {
    let page = "## A\n\nword1\n\n- word2\n  - word3\n\n```rust\n## word4\n```\n\n| word5 | b |\n|---|---|\n| c | word6 |\n\nword7 is said here, because this sentence is a good deal longer than a line on a slide.\n\n> word8\n\n$$\nword9\n$$\n\n<!-- columns -->\n\nwordA\n\n<!-- column -->\n\nwordB\n\n<!-- /columns -->\n";
    let slides = plan(page, "T");
    let all: String = slides
        .iter()
        .map(|s| format!("{}\n{}\n", s.shows.join("\n"), s.notes))
        .collect();
    for n in "123456789AB".chars() {
        assert_eq!(
            all.matches(&format!("word{n}")).count(),
            1,
            "word{n} in {all}"
        );
    }
}

#[test]
fn the_same_words_give_the_same_slide_and_only_what_changed_is_new() {
    let before = plan(TALK, "Tool use");
    let after = plan(&TALK.replace("2. Call", "2. Run"), "Tool use");
    let changed: Vec<usize> = (0..before.len())
        .filter(|n| before[*n].hash != after[*n].hash)
        .collect();
    assert_eq!(changed, [2]);
    assert!(before.iter().zip(&after).all(|(a, b)| a.id == b.id));
    assert_eq!(made(&before)[1], made(&after)[1]);
}

#[test]
fn a_title_written_again_as_the_first_heading_is_one_slide() {
    let slides = plan("# Tool use\n\nA tour\n\n## One\n", "Tool use");
    assert_eq!(slides.len(), 2);
    assert_eq!((slides[0].kind, slides[0].section), (SlideKind::Title, 1));
    assert_eq!(slides[0].shows, ["A tour"]);
}

#[test]
fn every_design_makes_a_deck_that_opens_and_remembers_its_page() {
    let slides = plan(TALK, "Tool use");
    let page = TalkPage {
        page: "library/tool-use.md".to_owned(),
        id: Some("n1".to_owned()),
        title: "Tool use".to_owned(),
    };
    for card in crate::themes::cards() {
        let maker = Maker::named(&card.name).unwrap();
        let deck = maker.full_deck(&slides, &page, &Sizes::new(), 7);
        let text = crate::write(&deck).unwrap();
        let back = crate::parse(&text).unwrap();
        for slide in &back.slides {
            let talk = slide.talk.as_ref().expect("a page");
            assert_eq!(talk.made, made_of(slide), "{} {}", card.name, slide.id);
        }
        assert_eq!(crate::write(&back).unwrap(), text);
    }
}

#[test]
fn another_look_keeps_the_words() {
    let maker = Maker::named("Light").unwrap();
    let slides = plan(
        "## Four\n\n- A: one\n- B: two\n- C: three\n- D: four\n",
        "T",
    );
    let looks = maker.looks(&slides[1], &Sizes::new());
    let names: Vec<&str> = looks.iter().map(|l| l.look.as_str()).collect();
    assert_eq!(names[0], "");
    assert!(
        names.contains(&"two-by-two") && names.contains(&"table"),
        "{names:?}"
    );
    let mut chosen = slides[1].clone();
    chosen.look = Some("table".to_owned());
    assert_eq!(maker.slide(&chosen, &Sizes::new()).layout, "table");
}

#[test]
fn a_picture_with_a_line_and_a_flowchart_are_drawn() {
    let page = "## A picture\n\n![What it shows](assets/a.png)\n\nOne line\n\n## A chart\n\n```mermaid\nflowchart LR\nA[One] --> B[Two]\n```\n\n## Web\n\n![x](https://example.com/a.png)\n";
    let slides = made(&plan(page, "T"));
    assert_eq!(slides[1].layout, "title-image");
    assert_eq!(part_name(&slides[2]).as_deref(), Some("Mermaid diagram"));
    assert_eq!(slides[3].elements.len(), 1);
}

#[test]
fn odd_pages_are_read_without_losing_the_way() {
    for page in [
        "",
        "##",
        "## ",
        "```\nnever closed",
        "$$\nx",
        "<!-- columns -->\n\na",
        "- a\n\n\n  b\n1. c",
        "---\n---\n",
        "<details>\n<summary>S</summary>\n\nx\n",
    ] {
        let slides = plan(page, "");
        assert_eq!(slides[0].heading, "Untitled", "{page}");
        made(&slides);
    }
}

#[test]
fn lines_with_a_name_are_laid_out_by_their_names() {
    let two = plan(
        "## Two\n\nOn the slide: a few words\n\nIn your notes: all the rest\n",
        "T",
    );
    assert_eq!(part_name(&made(&two)[1]).as_deref(), Some("Comparison"));
    let three = plan(
        "## Three\n\nFast: it starts at once\n\nSafe: nothing gets lost\n\nCalm: no noise\n",
        "T",
    );
    let slide = &made(&three)[1];
    assert_ne!(slide.layout, "title-body");
    let words = serde_json::to_string(slide).unwrap();
    assert!(
        ["Fast", "Safe", "nothing gets lost", "no noise"]
            .iter()
            .all(|w| words.contains(w))
    );
    // As they are written they are no list.
    let written = plan(
        "## Three\n<!-- look: plain -->\n\nFast: it starts at once\n\nSafe: nothing gets lost\n\nCalm: no noise\n",
        "T",
    );
    assert!(
        !serde_json::to_string(&made(&written)[1])
            .unwrap()
            .contains("bullet")
    );
}

#[test]
fn a_widget_is_one_thing_and_takes_the_whole_place() {
    let lines: String = (0..40)
        .map(|n| format!("- field: F{n}\n  value: {n}\n"))
        .collect();
    let plan = plan(
        &format!("## What it costs\n\n```widget\nbox: Loan\n{lines}```\n"),
        "The flat",
    );
    let slides = made(&plan);
    let widgets: Vec<_> = slides
        .iter()
        .flat_map(|s| &s.elements)
        .filter_map(|e| match e {
            Element::Code(code) => Some(code),
            _ => None,
        })
        .collect();
    assert_eq!(widgets.len(), 1);
    assert_eq!(widgets[0].language, "widget");
    assert!(widgets[0].code.contains("F39"));
    // As tall as one of three lines: its place, not its text, says how large it is.
    let short = made(&super::plan(
        "## What it costs\n\n```widget\ncounter: Cups\nvalue: 1\n```\n",
        "The flat",
    ));
    let height = short
        .iter()
        .flat_map(|s| &s.elements)
        .find_map(|e| match e {
            Element::Code(code) => code.base.h,
            _ => None,
        });
    assert_eq!(height, widgets[0].base.h);
}
