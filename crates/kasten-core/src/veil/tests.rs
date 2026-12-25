//! What is hidden, by which choice, and what an AI reads in its place.

use std::collections::HashMap;
use std::sync::Arc;

use serde_json::json;

use super::{Page, Veil, own_choice, scope};

fn page(path: &str, title: &str, parent: Option<&str>, hidden: Option<bool>) -> Page {
    Page {
        path: path.to_owned(),
        id: Some(format!("ID-{title}")),
        title: title.to_owned(),
        parent: parent.map(|p| format!("ID-{p}")),
        hidden,
    }
}

fn veil() -> Veil {
    let pages = [
        page("library/plan.md", "Plan", None, None),
        page("library/diary.md", "Diary", None, Some(true)),
        page("library/spring.md", "Spring walks", Some("Diary"), None),
        page(
            "library/recipe.md",
            "Soup recipe",
            Some("Diary"),
            Some(false),
        ),
        page(
            "projects/clinic/_project.md",
            "The clinic",
            None,
            Some(true),
        ),
        page(
            "projects/clinic/pages/results.md",
            "Blood results",
            None,
            None,
        ),
        page(
            "projects/clinic/pages/open.md",
            "Opening hours",
            None,
            Some(false),
        ),
        page("journal/2026/2026-09-25.md", "2026-09-25", None, None),
    ];
    let places = HashMap::from([
        ("journal".to_owned(), true),
        ("library/talk.deck".to_owned(), true),
    ]);
    let others = [("library/talk.deck".to_owned(), "Salary talk".to_owned())];
    Veil::new(&pages, &places, &others, Arc::default())
}

#[test]
fn a_page_hides_itself_unless_it_plainly_says_no() {
    let own = |line: &str| own_choice(&format!("---\ntitle: x\n{line}\n---\n"));
    assert_eq!(own("tags: []"), None);
    for yes in [
        "true",
        "yes",
        "True",
        "'true'",
        "maybe",
        "[1]",
        "true # keep",
    ] {
        assert_eq!(own(&format!("hidden_from_ai: {yes}")), Some(true), "{yes}");
    }
    for no in ["false", "no", "off", "\"false\""] {
        assert_eq!(own(&format!("hidden_from_ai: {no}")), Some(false), "{no}");
    }
    assert_eq!(own("hidden_from_ai:"), None);
    // A header that does not parse still hides the page.
    assert_eq!(own("a: [\nhidden_from_ai: true"), Some(true));
}

#[test]
fn the_nearest_choice_wins() {
    let veil = veil();
    for hidden in [
        "library/diary.md",
        "library/diary",
        "LIBRARY/Diary.md",
        "library/spring.md",
        "library/diary.highlights.json",
        "library/diary.smart/index.html",
        "library/diary.pdf",
        ".trash/20260924T080000Z/library/diary.md",
        "projects/clinic",
        "projects/clinic/_project.md",
        "projects/clinic/pages/results.md",
        "projects/clinic/pages/new.md",
        "projects/clinic/decks/x.deck",
        "journal/2026/2026-09-25.md",
        "library/talk.deck",
    ] {
        assert!(veil.hides(hidden), "{hidden}");
    }
    for shown in [
        "library/plan.md",
        "library/recipe.md",
        "projects/clinic/pages/open.md",
        "library/diary.deck",
        "library",
        "projects/clinical/_project.md",
    ] {
        assert!(!veil.hides(shown), "{shown}");
    }
    assert!(veil.hides_project("Clinic") && !veil.hides_project("trip"));
}

#[test]
fn an_answer_holds_no_name_of_a_hidden_page() {
    let veil = veil();
    let answer = veil.clean(json!({
        "notes": [{"path": "library/plan.md", "title": "Plan"}, {"path": "library/diary.md", "title": "Diary"}],
        "body": "See [[Diary]], [[Diary#May|my days]], [it](../library/diary.md), kasten:note/ID-Diary and spring walks. [[Plan]] stays, [[2026-09-25]] too.",
        "excerpt": "See Diary for more",
        "touched": ["library/plan.md", "projects/clinic/pages/results.md"],
        "message": "edit: Blood results",
        "parent": "ID-Diary",
        "session": {"page": "library/diary.md", "text": "private"},
        "by": {"library/diary.md": 3},
    }));
    let text = answer.to_string();
    for word in ["Diary", "diary", "alks", "results", "private", "my days"] {
        assert!(!text.contains(word), "{word} in {text}");
    }
    assert_eq!(answer["notes"].as_array().unwrap().len(), 1);
    assert_eq!(answer["touched"], json!(["library/plan.md"]));
    assert!(text.contains("[[Plan]] stays, [[hidden page "), "{text}");
    // A date is only a date, though the day's page is hidden.
    let due = json!({"due": "2026-09-25", "title": "2026-09-25"});
    assert_eq!(veil.clean(due.clone()), due);
}

#[test]
fn what_an_ai_writes_back_holds_the_persons_links_again() {
    let veil = veil();
    let written = "See [[Diary#May|my days]] and [it](../library/diary.md#top), then spring Walks.";
    let shown = veil.clean_text(written, false);
    assert!(!shown.contains("iary"), "{shown}");
    assert_eq!(veil.restore(&shown).unwrap(), written);
    // One it was never given is refused, not written.
    assert!(veil.restore("[[hidden page 99]]").is_err());
    assert!(veil.restore("[there](hidden page 99)").is_err());
    assert_eq!(
        veil.restore("a hidden page 99").unwrap(),
        "a hidden page 99"
    );
}

#[test]
fn half_a_hidden_name_beside_a_cut_is_no_name_either() {
    let veil = veil();
    let cut = |text: &str| veil.clean(json!({"snippet": text}))["snippet"].to_string();
    for text in [
        "Then the [[Spring wa…",
        "[there](../projects/clinic/pages/resu…",
        "…ing walks were long",
        "We went for the Spring walk",
        "…clinic/pages/results.md) is open",
    ] {
        let shown = cut(text);
        assert!(shown.contains("hidden page"), "{text} → {shown}");
        for word in ["Spring", "walk", "clinic", "resu"] {
            assert!(!shown.contains(word), "{text} → {shown}");
        }
    }
    assert_eq!(cut("The plan for today…"), "\"The plan for today…\"");
}

#[test]
fn only_what_an_ai_asks_for_is_looked_at_through_the_veil() {
    let veil = Arc::new(veil());
    assert!(!scope::hidden("library/diary.md"));
    scope::looking(veil, || {
        assert!(scope::hidden("library/diary.md"));
        scope::lifted(|| assert!(!scope::hidden("library/diary.md")));
        assert!(scope::hidden("library/diary.md"));
    });
    assert!(!scope::hidden("library/diary.md"));
}
