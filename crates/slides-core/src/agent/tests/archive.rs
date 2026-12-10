//! An assistant tidies a deck without deleting: `set_slide_flags` with `archived` puts slides aside and brings them back.

use serde_json::json;

use super::Kit;

const OUTLINE: &str = "# Deck\n\n## One\n- a\n\n## Two\n- b\n\n## Three\n- c";

#[test]
fn archived_slides_leave_the_deck_the_tools_show_and_come_back_whole() {
    let mut kit = Kit::new();
    let name = kit.make(OUTLINE);
    let before = kit.deck(&name);
    let two = before.slides[2].id.clone();
    let count = before.slides.len();

    kit.ok(
        "set_slide_flags",
        json!({ "deck": name, "ids": [two], "archived": true }),
    );
    let aside = kit.deck(&name);
    assert_eq!(aside.slides.len(), count - 1);
    assert_eq!(aside.archive.len(), 1);
    // The slide the tools list is the flow of the deck: the outline and the lint never see the archive.
    let outline = kit.call("get_outline", json!({ "deck": name })).unwrap();
    assert!(!outline.text.contains("Two"), "{}", outline.text);
    // The deck listing says what is put aside, by id, so an assistant can bring it back.
    let listing = kit.call("get_deck", json!({ "deck": name })).unwrap();
    assert!(
        listing.text.contains(&format!("Archived  {two}")),
        "{}",
        listing.text
    );
    assert_eq!(
        listing.data.as_ref().unwrap()["archived"][0]["id"],
        json!(two)
    );

    kit.ok(
        "set_slide_flags",
        json!({ "deck": name, "ids": [two], "archived": false }),
    );
    let back = kit.deck(&name);
    assert_eq!(back.slides, before.slides, "back whole, at its old place");
    assert!(back.archive.is_empty());
}

#[test]
fn a_deck_keeps_one_slide_in_its_flow_and_the_refusal_says_so() {
    let mut kit = Kit::new();
    let name = kit.make("# Deck\n\n## Only\n- a");
    let all: Vec<String> = kit
        .deck(&name)
        .slides
        .iter()
        .map(|s| s.id.clone())
        .collect();
    let why = kit.err(
        "set_slide_flags",
        json!({ "deck": name, "ids": all, "archived": true }),
    );
    assert!(why.contains("at least one slide"), "{why}");
    assert!(kit.deck(&name).archive.is_empty());
}
