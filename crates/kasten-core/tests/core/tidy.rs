//! "Tidy this project": what the rules find by themselves, what they leave
//! alone because it is not clear, and that looking changes nothing.

use std::fs;

use crate::change_sets::snapshot;
use crate::common::{NOW, TempVault, dev_vault};
use kasten_core::history::Actor;
use kasten_core::plan::{Plan, What};
use kasten_core::{Kasten, Kind, NewNote};

const PAGES: &str = "projects/tidy-me/pages";
const TEXT: &str = "The ferry leaves at nine from the old harbour, and the tickets are sold on board. Bring cash, a coat and something to read, as the crossing takes two hours when the sea is calm.\n";

fn start() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.create(
        &Actor::Human,
        &NewNote {
            kind: Kind::Project,
            title: "Tidy me".into(),
            date: "2026-10-10".into(),
            project: None,
            parent: None,
            template: None,
            icon: None,
        },
        NOW,
    )
    .unwrap();
    (t, k)
}

/// A page written by hand: its header's lines and its body.
fn put(t: &TempVault, name: &str, head: &str, body: &str) -> String {
    let path = format!("{PAGES}/{name}.md");
    let file = t.vault.root().join(&path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    let id = format!("01TIDY{}", name.to_uppercase().replace('-', ""));
    fs::write(
        file,
        format!("---\nid: {id}\ntype: page\n{head}\n---\n{body}"),
    )
    .unwrap();
    path
}

fn tidy(k: &Kasten) -> Plan {
    k.reindex().unwrap();
    k.tidy_project("tidy-me").unwrap()
}

fn whats(plan: &Plan) -> Vec<&What> {
    plan.changes.iter().map(|c| &c.what).collect()
}

fn at(name: &str) -> String {
    format!("{PAGES}/{name}.md")
}

#[test]
fn a_clean_project_has_nothing_to_tidy_and_an_unknown_one_is_refused() {
    let (t, k) = start();
    put(&t, "a", "title: Ferry", TEXT);
    let before = snapshot(t.vault.root());
    let plan = tidy(&k);
    assert_eq!(plan.project, "tidy-me");
    assert!(plan.changes.is_empty(), "{plan:?}");
    let project = format!("{PAGES}/a.md");
    assert_eq!(snapshot(t.vault.root())[&project], before[&project]);
    assert!(k.tidy_project("no-such").is_err());
    assert!(k.tidy_project("../library").is_err());
}

#[test]
fn a_second_copy_goes_to_the_trash_and_one_with_links_is_merged() {
    let (t, k) = start();
    put(&t, "a", "title: Ferry", TEXT);
    put(&t, "b", "title: Ferry copy", &TEXT.replace('\n', "\r\n"));
    put(&t, "c", "title: Reader", "See [[Ferry]] before you go.\n");
    let plan = tidy(&k);
    assert_eq!(whats(&plan), [&What::Trash { path: at("b") }]);
    assert!(plan.changes[0].why.contains("“Ferry”"));
    assert_eq!(plan.changes[0].id, "c1");
    assert_eq!(plan.seen[&at("b")], k.read(&at("b")).unwrap().hash);

    // With links into both, the links must go along.
    put(
        &t,
        "c",
        "title: Reader",
        "See [[Ferry]] and [[Ferry copy]].\n",
    );
    let merge = What::Merge {
        into: at("a"),
        from: vec![at("b")],
    };
    assert_eq!(whats(&tidy(&k)), [&merge]);
}

#[test]
fn a_link_by_id_or_by_file_keeps_a_page_from_the_trash() {
    for link in [
        "[f](kasten:note/01TIDYB)",
        "[f](b.md)",
        "[f](<../pages/b.md#x>)",
    ] {
        let (t, k) = start();
        put(&t, "b", "title: Later", "\n- [ ] \n");
        assert_eq!(whats(&tidy(&k)), [&What::Trash { path: at("b") }]);
        put(
            &t,
            "c",
            "title: Reader",
            &format!("Something with a {link}.\n"),
        );
        assert!(tidy(&k).changes.is_empty(), "{link}");
    }
}

#[test]
fn similar_pages_are_merged_but_not_two_of_a_row() {
    let (t, k) = start();
    put(&t, "a", "title: Ferry", &TEXT.repeat(3));
    put(
        &t,
        "b",
        "title: Boat",
        &format!("{}Ask about bikes.\n", TEXT.repeat(3)),
    );
    let plan = tidy(&k);
    // The longer text stays.
    let merge = What::Merge {
        into: at("b"),
        from: vec![at("a")],
    };
    assert_eq!(whats(&plan), [&merge]);

    put(&t, "a", "title: Week 3", TEXT);
    put(&t, "b", "title: Week 4", TEXT);
    assert!(tidy(&k).changes.is_empty());

    // Properties and tags would stay behind in the trash.
    put(&t, "a", "title: Ferry", TEXT);
    put(
        &t,
        "b",
        "title: Boat\nprops:\n  price: 4\ntags: [trip]",
        TEXT,
    );
    let left = tidy(&k);
    assert!(
        left.changes.iter().all(|c| match &c.what {
            What::Trash { path } => *path == at("a"),
            _ => false,
        }),
        "{left:?}"
    );
}

#[test]
fn an_empty_page_goes_unless_it_is_something_to_somebody() {
    let (t, k) = start();
    put(&t, "empty", "title: Later", "\n<br />\n");
    put(&t, "tagged", "title: Tagged\ntags: [trip]", "");
    put(&t, "picture", "title: Picture", "![[harbour.png]]\n");
    put(&t, "holds", "title: Holds", "");
    put(&t, "inside", "title: Inside\nparent: 01TIDYHOLDS", TEXT);
    put(&t, "linked", "title: To write", "");
    put(&t, "reader", "title: Reader", "Then [[To write]] it.\n");
    put(&t, "locked", "title: Locked\nlocked: true", "");
    assert_eq!(whats(&tidy(&k)), [&What::Trash { path: at("empty") }]);
}

#[test]
fn a_name_that_says_nothing_gets_the_first_heading_or_line() {
    let (t, k) = start();
    put(&t, "a", "title: Untitled", "# Ferry times\n\nAt nine.\n");
    put(&t, "b", "title: 2026-10-05", "Met Ana about the harbour.\n");
    // Its words are another page's name already, so links would ask.
    put(&t, "c", "title: New page 3", "# Tickets\n\nOn board.\n");
    put(&t, "d", "title: Tickets", "Sold by the crew.\n");
    // Nothing here to name it by, and a locked page is never renamed.
    put(&t, "e", "title: Untitled 2", "![[harbour.png]]\n");
    put(&t, "f", "title: Untitled 3\nlocked: true", "# Coats\n");
    let rename = |name: &str, title: &str| What::Rename {
        path: at(name),
        title: title.into(),
    };
    let plan = tidy(&k);
    assert_eq!(
        whats(&plan),
        [
            &rename("a", "Ferry times"),
            &rename("b", "Met Ana about the harbour, 2026-10-05")
        ]
    );
}

#[test]
fn a_copy_that_goes_is_not_renamed_nested_or_repaired_too() {
    let (t, k) = start();
    let text = format!("# Ferry times\n\n{TEXT}\nSee [[Feryr timetable]].\n");
    put(&t, "a", "title: The crossing", &text);
    put(&t, "b", "title: Untitled\nparent: 01GONE", &text);
    put(
        &t,
        "c",
        "title: Ferry timetable",
        "Nine, eleven and four.\n",
    );
    let plan = tidy(&k);
    let about_b: Vec<&What> = plan
        .changes
        .iter()
        .map(|c| &c.what)
        .filter(|w| format!("{w:?}").contains(&at("b")))
        .collect();
    assert_eq!(about_b, [&What::Trash { path: at("b") }]);
}

#[test]
fn a_broken_link_is_repaired_only_when_one_page_clearly_fits() {
    let (t, k) = start();
    put(&t, "a", "title: Ferry timetable", "Nine and four.\n");
    put(&t, "w3", "title: Week 3", "Sail.\n");
    put(&t, "p1", "title: Packing lists", "Coats.\n");
    put(&t, "p2", "title: Packing listed", "Shoes.\n");
    put(
        &t,
        "r",
        "title: Reader",
        "[[ferry time-table]], [[Ferry timetabel#Nine|x]], [[old/folder/w3]], [[Week 4]], [[Packing liste]], [[Nobody knows]], [[2026-10-05]], [[gone.canvas]], `[[Ferry timetabl]]`\n",
    );
    put(
        &t,
        "l",
        "title: Locked\nlocked: true",
        "[[ferry time-table]]\n",
    );
    let fix = |target: &str, to: &str| What::FixLink {
        path: at("r"),
        target: target.into(),
        to: at(to),
    };
    assert_eq!(
        whats(&tidy(&k)),
        [
            &fix("ferry time-table", "a"),
            &fix("Ferry timetabel", "a"),
            &fix("old/folder/w3", "w3")
        ]
    );
}

#[test]
fn a_page_whose_place_is_gone_gets_one() {
    let (t, k) = start();
    put(&t, "a", "title: Lost\nparent: 01GONE", "Words here.\n");
    put(&t, "b", "title: One\nparent: 01TIDYC", "More words.\n");
    put(&t, "c", "title: Two\nparent: 01TIDYB", "Other words.\n");
    put(
        &t,
        "d",
        "title: Harbour",
        "Its pages:\n\n- [[Boats]]\n- [[Nets]]\n",
    );
    put(&t, "e", "title: Boats", "Red and blue ones.\n");
    put(&t, "f", "title: Nets", "[[Harbour]]\n");
    put(&t, "g", "title: Fish", "[[Nets]]\n");
    let nest = |name: &str, parent: Option<&str>| What::Nest {
        path: at(name),
        parent: parent.map(at),
    };
    // Two pages list Nets, so nobody knows. Harbour is listed by Nets alone.
    let plan = tidy(&k);
    assert_eq!(
        whats(&plan),
        [
            &nest("a", None),
            &nest("b", None),
            &nest("d", Some("f")),
            &nest("e", Some("d"))
        ]
    );
    assert!(plan.seen.contains_key(&at("f")), "{:?}", plan.seen);
}

#[test]
fn a_very_long_page_is_split_at_its_big_sections() {
    let (t, k) = start();
    let part = |name: &str, words: usize| {
        let text: Vec<String> = (0..words).map(|n| format!("{name}{n}")).collect();
        format!("## {name}\n\n{}\n\n", text.join(" "))
    };
    let body = [
        ("Boats", 1500),
        ("Nets", 1300),
        ("Short", 20),
        ("Fish", 1000),
    ]
    .map(|(name, words)| part(name, words))
    .concat();
    put(&t, "a", "title: Harbour", &body);
    put(
        &t,
        "b",
        "title: Shore",
        &body.replace("Boats1 ", "").replace("## ", "# ")[..9000],
    );
    let split = What::Split {
        path: at("a"),
        headings: vec!["Boats".into(), "Nets".into(), "Fish".into()],
        level: None,
    };
    let plan = tidy(&k);
    assert_eq!(whats(&plan), [&split]);
    assert!(plan.changes[0].why.contains("words"));
}

#[test]
fn what_the_rules_find_can_all_be_made_together_and_one_undo_takes_it_back() {
    let (t, k) = start();
    let part = |name: &str| format!("## {name}\n\n{}\n\n", format!("{name} word ").repeat(700));
    put(&t, "a", "title: Ferry", TEXT);
    put(&t, "b", "title: Ferry copy", TEXT);
    put(&t, "c", "title: Later", "");
    put(
        &t,
        "d",
        "title: Untitled",
        "# Coats and bags\n\nTwo of each.\n",
    );
    put(
        &t,
        "e",
        "title: Lost\nparent: 01GONE",
        "See [[Feryr]] or [[Ferry copy]].\n",
    );
    put(&t, "f", "title: Reader", "[[Harbor town]], [[Ferry]]\n");
    let long = ["Boats", "Nets", "Fish"].map(part).concat();
    put(&t, "g", "title: Harbour town", &long);
    k.reindex().unwrap();
    k.start_history().unwrap();
    k.commit_external().unwrap();
    let before = snapshot(t.vault.root());

    let plan = tidy(&k);
    let checked = k.check_plan(&plan).unwrap();
    assert!(
        checked.stands.iter().all(|s| s.refused.is_none()),
        "{checked:?}"
    );
    let ticked: Vec<String> = plan.changes.iter().map(|c| c.id.clone()).collect();
    assert_eq!(ticked.len(), 6, "{plan:?}");
    let applied = k
        .apply_plan(&Actor::Human, &checked.plan, &ticked, NOW)
        .unwrap();
    assert_eq!(
        (applied.made.len(), applied.left.len()),
        (6, 0),
        "{applied:?}"
    );
    let again = tidy(&k);
    assert!(
        again.changes.is_empty(),
        "nothing is left to tidy: {again:?}"
    );

    k.undo_commit(&applied.commit.unwrap(), NOW).unwrap();
    let after = snapshot(t.vault.root());
    for (path, bytes) in before
        .iter()
        .filter(|(path, _)| path.starts_with("projects/"))
    {
        assert_eq!(after.get(path), Some(bytes), "{path}");
    }
}
