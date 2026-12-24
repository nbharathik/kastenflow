use super::*;

fn block(text: &str, children: Vec<Block>) -> Block {
    Block {
        text: text.into(),
        children,
        ..Block::default()
    }
}

fn leaf(text: &str) -> Block {
    block(text, Vec::new())
}

fn page(blocks: &[Block]) -> String {
    render(blocks, &mut Reshaped::default())
}

#[test]
fn outermost_bullets_read_as_paragraphs() {
    let blocks = [
        block(
            "The garden needs a plan.",
            vec![block("Beds", vec![leaf("Two by the wall")]), leaf("Paths")],
        ),
        leaf("Nothing else."),
    ];
    assert_eq!(
        page(&blocks),
        "The garden needs a plan.\n\n- Beds\n  - Two by the wall\n- Paths\n\nNothing else.\n"
    );
}

#[test]
fn lists_stay_lists() {
    assert_eq!(page(&[leaf("Milk"), leaf("Bread")]), "- Milk\n- Bread\n");
    let todos = [
        block("[ ] Paint", vec![leaf("Two coats")]),
        leaf("A note about it"),
    ];
    assert_eq!(
        page(&todos),
        "- [ ] Paint\n  - Two coats\n- A note about it\n"
    );
    let steps = |text: &str| Block {
        numbered: true,
        ..leaf(text)
    };
    assert_eq!(page(&[steps("One"), steps("Two")]), "1. One\n2. Two\n");
}

#[test]
fn headings_divide_the_page() {
    let mut reshaped = Reshaped::default();
    let blocks = [
        block("## Plan", vec![leaf("Start in spring.")]),
        block("A list", vec![leaf("### Inside")]),
    ];
    assert_eq!(
        render(&blocks, &mut reshaped),
        "## Plan\n\nStart in spring.\n\nA list\n\n- **Inside**\n"
    );
    assert_eq!((reshaped.paragraphs, reshaped.bold), (2, 1));
}

#[test]
fn code_and_tables_stay_whole() {
    let blocks = [block(
        "Run this:",
        vec![
            leaf("First"),
            leaf("```sh\nls\n- not a bullet\n```"),
            leaf("Then look"),
        ],
    )];
    assert_eq!(
        page(&blocks),
        "Run this:\n\n- First\n\n```sh\nls\n- not a bullet\n```\n\n- Then look\n"
    );
    assert_eq!(
        page(&[leaf(
            "One line\nand the next\n1. a step\n```\ncode\nmore\n```"
        )]),
        "One line\\\nand the next\n1. a step\n```\ncode\nmore\n```\n"
    );
    let nested = [leaf("[ ] a"), block("b", vec![leaf("```\nx\n\ny\n```")])];
    assert_eq!(page(&nested), "- [ ] a\n- b\n\n  ```\n  x\n\n  y\n  ```\n");
}

#[test]
fn an_empty_bullet_gives_its_place_to_what_it_held() {
    let blocks = [block("", vec![leaf("Inside")]), leaf("[x] Done")];
    assert_eq!(page(&blocks), "- Inside\n- [x] Done\n");
}
