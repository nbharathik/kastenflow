//! Some blocks of a page on one place: each kind, and that nothing is lost where there is too much.

use super::{FitRequest, Made, PageFit, blocks, fit_on_slide, page_parts, plain};
use crate::model::{Element, ListKind};
use crate::page::Block;
use crate::themes;

fn request(markdown: &str, h: f64) -> FitRequest {
    FitRequest {
        theme: themes::by_name("Light").expect("the theme"),
        markdown: markdown.to_owned(),
        area: [64.0, 120.0, 832.0, h],
        style: None,
        list: None,
        sizes: Default::default(),
        force: false,
        all: false,
    }
}

/// Every word of some Markdown, tables' headers left out, since each part of a table has one.
fn words(markdown: &str) -> String {
    let mut out = String::new();
    for block in blocks(markdown) {
        match block {
            Block::Table { rows, .. } => rows[1..]
                .iter()
                .flatten()
                .for_each(|cell| out.push_str(&plain(cell))),
            Block::Code { code, .. } => out.push_str(&code),
            Block::Math { latex } => out.push_str(&latex),
            Block::Image { src, .. } => out.push_str(&src),
            Block::Rule => {}
            Block::Heading { runs, .. }
            | Block::Paragraph { runs }
            | Block::Item { runs, .. }
            | Block::Quote { runs, .. } => out.push_str(&plain(&runs)),
        }
    }
    out.chars().filter(|c| !c.is_whitespace()).collect()
}

fn kinds(fit: &PageFit) -> Vec<&'static str> {
    fit.made
        .iter()
        .map(|m| match m.element {
            Element::Text(_) => "text",
            Element::Table(_) => "table",
            Element::Code(_) => "code",
            Element::Math(_) => "math",
            Element::Image(_) => "image",
            _ => "other",
        })
        .collect()
}

#[test]
fn each_kind_of_block_is_an_element_of_its_kind() {
    for (markdown, kind) in [
        ("Some words.", "text"),
        ("## A heading", "text"),
        ("- a\n- b", "text"),
        ("> Said once.", "text"),
        ("| a | b |\n|---|---|\n| 1 | 2 |", "table"),
        ("![Lake](assets/lake.png)", "image"),
        ("$$\nx^2\n$$", "math"),
        ("```python\nprint(1)\n```", "code"),
    ] {
        let fit = fit_on_slide(&request(markdown, 340.0));
        assert_eq!(kinds(&fit), [kind], "{markdown}");
        assert_eq!(fit.rest, "", "{markdown}");
        assert_eq!(fit.made[0].markdown, markdown);
    }
}

#[test]
fn words_and_what_is_not_words_stand_beside_each_other_and_each_knows_its_markdown() {
    let fit = fit_on_slide(&request(
        "One.\n\n| a |\n|---|\n| 1 |\n\n- two\n- three",
        340.0,
    ));
    assert_eq!(kinds(&fit), ["text", "table"]);
    assert_eq!(fit.made[0].markdown, "One.\n\n- two\n- three");
    let (left, right) = (fit.made[0].element.base(), fit.made[1].element.base());
    assert!(left.x.unwrap() + left.w.unwrap() < right.x.unwrap());
}

/// Puts the Markdown on as many slides as it takes, as the editor does, and gives what each holds.
fn all_slides(markdown: &str, first: f64) -> Vec<Vec<Made>> {
    let mut out = Vec::new();
    let mut fit = fit_on_slide(&request(markdown, first));
    for _ in 0..100 {
        out.push(fit.made);
        if fit.rest.is_empty() {
            return out;
        }
        fit = fit_on_slide(&FitRequest {
            force: true,
            ..request(&fit.rest, 340.0)
        });
        assert!(!fit.made.is_empty(), "a slide of its own takes something");
    }
    panic!("it never ends");
}

#[test]
fn what_does_not_fit_is_left_and_nothing_is_lost() {
    let list: String = (1..=40)
        .map(|n| format!("{n}. point number {n}\n"))
        .collect();
    let rows: String = (1..=40).map(|n| format!("| r{n} | {n} |\n")).collect();
    let code: String = (1..=80).map(|n| format!("line_{n}()\n")).collect();
    let prose = "A **bold. Claim** and a [link. Here](https://example.com) follow. ".repeat(40);
    for markdown in [
        list,
        format!("| name | n |\n|---|---|\n{rows}"),
        format!("```python\n{code}```"),
        prose.trim().to_owned(),
        "word ".repeat(900).trim().to_owned(),
        format!("## Rows\n\n| name | n |\n|---|---|\n{rows}\nAfter it."),
        "> long quote ".repeat(300),
        "$$\nx\n$$\n\n![a](a.png)\n\n".repeat(9),
    ] {
        for first in [20.0, 90.0, 340.0] {
            let slides = all_slides(&markdown, first);
            let said: String = slides
                .iter()
                .flatten()
                .map(|m| words(&m.markdown))
                .collect();
            // The words of a slide come before its tables, so the order may be another.
            let sorted = |text: String| {
                let mut all: Vec<char> = text.chars().collect();
                all.sort_unstable();
                all
            };
            assert_eq!(
                sorted(said),
                sorted(words(&markdown)),
                "{first}: {}",
                &markdown[..20]
            );
        }
    }
}

#[test]
fn a_list_that_was_cut_goes_on_counting() {
    let list: String = (1..=40).map(|n| format!("{n}. point {n}\n")).collect();
    let slides = all_slides(&list, 340.0);
    let Element::Text(second) = &slides[1][0].element else {
        panic!("words");
    };
    let Element::Text(first) = &slides[0][0].element else {
        panic!("words");
    };
    assert_eq!(first.text.paragraphs[0].start, None);
    assert_eq!(
        second.text.paragraphs[0].start,
        Some(first.text.paragraphs.len() as u32 + 1)
    );
}

#[test]
fn a_heading_goes_with_what_it_is_the_heading_of() {
    let filler = "- a point\n".repeat(9);
    let markdown = format!("{filler}\n## Next\n\n{}", "- more\n".repeat(30));
    let fit = fit_on_slide(&request(&markdown, 340.0));
    assert!(!fit.made[0].markdown.trim_end().ends_with("## Next"));
}

#[test]
fn a_slot_makes_its_points_of_paragraphs_and_a_title_is_plain() {
    let body = FitRequest {
        list: Some(ListKind::Bullet),
        ..request("Words.", 340.0)
    };
    let title = FitRequest {
        style: Some("title".to_owned()),
        ..request("## Words", 340.0)
    };
    for (request, list) in [(body, Some(ListKind::Bullet)), (title, None)] {
        let fit = fit_on_slide(&request);
        let Element::Text(text) = &fit.made[0].element else {
            panic!("words");
        };
        assert_eq!(text.text.paragraphs[0].list, list);
        assert_eq!(text.text.paragraphs[0].style, None);
    }
}

#[test]
fn a_list_and_a_quote_are_one_part_of_a_page() {
    let parts = page_parts("# T\n\n- a\n  1. b\n- c\n\n1. one\n\n> q\n>\n> r\n");
    let found: Vec<(usize, usize, usize, usize)> = parts
        .iter()
        .map(|p| (p.line, p.end, p.at, p.blocks.len()))
        .collect();
    assert_eq!(
        found,
        [(0, 1, 0, 1), (2, 5, 1, 3), (6, 7, 4, 1), (8, 11, 5, 2)]
    );
}
