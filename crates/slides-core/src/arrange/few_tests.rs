use super::*;
use crate::markdown::parse;
use crate::themes;

const ROOM: (f64, f64) = (851.2, 325.6);

fn style(text: Option<Text>) -> Option<String> {
    text.and_then(|t| t.paragraphs.last()?.style.clone())
}

#[test]
fn a_few_short_points_are_a_larger_list_and_more_or_longer_ones_are_not() {
    let theme = themes::light();
    let list = |words: &str| style(spread(&theme, &parse(words), ROOM));
    assert_eq!(list("- a\n- b\n- c").as_deref(), Some("agenda"));
    assert_eq!(list("- a\n- b\n- c\n- d\n- e").as_deref(), Some("agenda"));
    assert_eq!(list("- a\n- b\n- c\n- d\n- e\n- f"), None);
    assert_eq!(list("- a\n  - under a"), None);
    assert_eq!(list("1. a\n2. b"), None);
    assert_eq!(list(&format!("- a\n- {}", "long ".repeat(20))), None);
}

#[test]
fn a_larger_list_fills_its_room_and_stays_in_it() {
    for theme in themes::all().into_iter().filter(Theme::is_calm) {
        for words in ["- a\n- b\n- c", "What we ask.\n\n- a\n- b\n- c\n- d\n- e"] {
            let Some(text) = spread(&theme, &parse(words), ROOM) else {
                continue;
            };
            let tall = needed_height(&theme, "agenda", &text, ROOM.0);
            assert!(
                (ROOM.1 * 0.6..=ROOM.1).contains(&tall),
                "{}: {tall}",
                theme.name
            );
        }
    }
}

#[test]
fn a_statement_is_large_when_it_is_short_and_keeps_its_words() {
    let theme = themes::light();
    let size = |words: &str| {
        let text = statement(&theme, &parse(words), ROOM)?;
        text.paragraphs[0].runs[0].size
    };
    let (short, longer) = (size("Ask first."), size(&"many words ".repeat(9)));
    assert!(
        short > longer && longer.is_some_and(|s| s >= 30.0),
        "{short:?} {longer:?}"
    );
    assert!(
        size("- Count who comes").is_some(),
        "one point is a statement"
    );
    assert_eq!(size("1. Count"), None);
    assert_eq!(size(&"many words ".repeat(20)), None);
    let marked = parse("Ask **first**, see [here](https://example.org).");
    let text = statement(&theme, &marked, ROOM).expect("a statement");
    assert_eq!(text.plain_text(), "Ask first, see here.");
    assert!(text.paragraphs[0].runs.iter().any(|r| r.link.is_some()));
}

#[test]
fn the_looks_of_points_take_turns() {
    let mut deck = crate::Engine::create("t", "Light", 1)
        .expect("a deck")
        .into_deck();
    let words = parse("- a\n- b\n- c");
    let mut seen = Vec::new();
    for n in 0..7 {
        let before = Before::of(&deck.slides);
        let look = before.turns[0];
        seen.push(look);
        let mut slide = Slide::new(format!("s-{n}"), "title-body");
        let place = crate::model::Base::new("e-1").place(0.0, 0.0, ROOM.0, ROOM.1);
        slide.elements.push(match look {
            Points::List => {
                Element::text_el(place, spread(&deck.theme, &words, ROOM).expect("a list"))
            }
            drawn => Element::Group(crate::model::GroupEl {
                base: place,
                children: crate::parts::points(
                    &deck.theme,
                    drawn,
                    &words,
                    Rect {
                        x: 0.0,
                        y: 0.0,
                        w: ROOM.0,
                        h: ROOM.1,
                    },
                )
                .expect("a part"),
                extra: crate::model::Extra::new(),
            }),
        });
        deck.slides.push(slide);
    }
    assert_eq!(seen[..3], [Points::List, Points::Lines, Points::Fields]);
    assert_eq!(seen[3..6], seen[..3]);
    assert_eq!(seen[6], seen[0]);
}
