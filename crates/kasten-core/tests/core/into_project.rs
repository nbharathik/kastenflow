//! A page that gets pages inside it becomes a project (`page_to_project`):
//! nothing of it is lost or changed but where it lies, one undo takes it back,
//! and what would lose something by it stays a page.

use std::fs;
use std::path::Path;

use crate::change_sets::{open, snapshot};
use crate::common::{NOW, TempVault};
use crate::structure::{commits, id_of, page, text_of};
use kasten_core::agent::AgentOp;
use kasten_core::history::Actor;
use kasten_core::{Error, Kasten, Kind, NewNote};
use serde_json::json;

const TRIP: &str = "library/trip.md";
const PAGE: &str = "projects/trip/_project.md";

/// Keys KastenFlow does not know, a comment, an order, spacing of its own.
const TRIP_TEXT: &str = "---\nid: 01TRIP0000000000000000000A\ntitle:   Trip\ntype: page # a page\n# kept as written\nx-other: {a: 1, b: [2, 3]}\nchildren_order: [01ROUTE000000000000000000A, 01FOOD0000000000000000000A]\nupdated: 2026-01-02T03:04:05Z\nprops:\n  start:   2026-05-01\n---\n\nTo [the route](route.md) and [[Food]], [map](../assets/map.png).\n\n## Method\n\nBy train.  \n";

fn write(t: &TempVault, path: &str, text: &str) {
    let file = t.vault.root().join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

/// The trip with two pages and a card inside it, one page further down, and
/// what points at them from outside.
fn trip() -> (TempVault, Kasten) {
    let (t, k, _) = open();
    write(&t, TRIP, TRIP_TEXT);
    for (path, text) in [
        (
            "library/route.md",
            "---\nid: 01ROUTE000000000000000000A\nparent: 01TRIP0000000000000000000A # stays\ntitle: Route\ntype: page\n---\nOf [[Trip]], see [food](food.md).\n",
        ),
        (
            "library/food.md",
            "---\nid: 01FOOD0000000000000000000A\ntitle: Food\nparent: 01TRIP0000000000000000000A\ntype: page\n---\nEat.\n",
        ),
        (
            "library/stop.md",
            "---\nid: 01STOP0000000000000000000A\ntitle: Stop\nparent: 01ROUTE000000000000000000A\ntype: page\n---\nOn the [route](route.md).\n",
        ),
        (
            "library/idea.md",
            "---\nid: 01IDEA0000000000000000000A\ntitle: Idea\nparent: 01TRIP0000000000000000000A\ntype: card\n---\nA boat.\n",
        ),
        (
            "library/index.md",
            "---\ntitle: Index\n---\n[Trip](trip.md), [[trip]], [[Trip#Method|how]] and ![[Stop]]\n",
        ),
    ] {
        write(&t, path, text);
    }
    write(&t, "assets/map.png", "a map");
    write(&t, "library/food.smart/index.html", "<p>Food</p>");
    let card = |id: &str, file: &str| json!({"id": id, "type": "file", "file": file, "x": 0, "y": 0, "width": 9, "height": 9});
    write(
        &t,
        "library/wall.canvas",
        &json!({"nodes": [card("a", TRIP), card("b", "library/stop.md")], "edges": []}).to_string(),
    );
    k.reindex().unwrap();
    k.commit_external().unwrap();
    crate::comments::say(&k, TRIP, "Which train?");
    (t, k)
}

/// A vault's folder is as it was: its files with their bytes, and no folder more.
fn as_before(t: &TempVault, before: &std::collections::BTreeMap<String, Vec<u8>>, why: &str) {
    // Not assert_eq!: a failure would print every byte of the vault.
    let now = snapshot(t.vault.root());
    let other: Vec<&String> = before
        .keys()
        .chain(now.keys())
        .filter(|path| before.get(*path) != now.get(*path))
        .collect();
    assert!(other.is_empty(), "{why}: {other:?}");
}

#[test]
fn it_goes_into_a_folder_of_its_own_with_all_that_is_inside_it() {
    let (t, k) = trip();
    let before = commits(&k);

    let placed = k.page_to_project(TRIP, NOW).unwrap();

    let mut moves = placed.moves.clone();
    moves[1..].sort();
    let pairs: Vec<(&str, &str)> = moves
        .iter()
        .map(|(from, to)| (from.as_str(), to.as_str()))
        .collect();
    assert_eq!(
        pairs,
        [
            (TRIP, PAGE),
            ("library/food.md", "projects/trip/pages/food.md"),
            ("library/idea.md", "projects/trip/cards/idea.md"),
            ("library/route.md", "projects/trip/pages/route.md"),
            ("library/stop.md", "projects/trip/pages/stop.md"),
        ]
    );
    assert_eq!(commits(&k), before + 1, "one change");
    assert!(placed.commit.is_some());
    assert!(placed.not_relinked.is_empty());
    assert!(
        k.log(None, 1).unwrap()[0]
            .summary
            .starts_with("convert: Trip to a project")
    );

    // Its header and its text are as they were but for the kind, the links,
    // and that nothing of a project comes in above the text.
    let want = TRIP_TEXT
        .replace("type: page # a page", "type: project # a page")
        .replace("2026-05-01\n", "2026-05-01\n  home: false\n")
        .replace("](route.md)", "](pages/route.md)")
        .replace("](../assets/map.png)", "](../../assets/map.png)");
    assert_eq!(text_of(&t, PAGE), want);
    let meta = k.read(PAGE).unwrap().meta;
    assert_eq!(
        (
            meta.kind.as_str(),
            meta.title.as_str(),
            meta.project.as_deref()
        ),
        ("project", "Trip", Some("trip"))
    );
    // The sub-pages are inside it, in the order they had.
    assert_eq!(meta.children_order.len(), 2);
    for path in ["pages/route.md", "pages/food.md", "cards/idea.md"] {
        let note = k.read(&format!("projects/trip/{path}")).unwrap().meta;
        assert_eq!(note.parent, meta.id, "{path}");
    }
    // Everything that points at them still does.
    for (title, path) in [("Trip", PAGE), ("Stop", "projects/trip/pages/stop.md")] {
        assert_eq!(k.resolve(title).unwrap(), path);
    }
    let index = text_of(&t, "library/index.md");
    assert!(
        index.contains("[Trip](../projects/trip/_project.md)"),
        "{index}"
    );
    assert!(
        index.contains("[[Trip#Method|how]] and ![[Stop]]"),
        "{index}"
    );
    let linking: Vec<String> = k
        .backlinks(PAGE)
        .unwrap()
        .into_iter()
        .map(|link| link.path)
        .collect();
    assert!(
        linking.contains(&"library/index.md".to_owned()),
        "{linking:?}"
    );
    assert!(
        linking.contains(&"projects/trip/pages/route.md".to_owned()),
        "{linking:?}"
    );
    let wall = text_of(&t, "library/wall.canvas");
    assert!(
        wall.contains(PAGE) && wall.contains("projects/trip/pages/stop.md"),
        "{wall}"
    );
    assert!(!wall.contains("library/"), "{wall}");
    // What belongs to a page went with it.
    assert_eq!(k.comments(PAGE).unwrap().len(), 1);
    assert!(
        t.vault
            .root()
            .join("projects/trip/pages/food.smart/index.html")
            .is_file()
    );
    for gone in [
        TRIP,
        "library/trip.comments.json",
        "library/food.smart",
        "library/stop.md",
    ] {
        assert!(!t.vault.root().join(gone).exists(), "{gone}");
    }
    assert!(
        k.project_summaries("2026-09-24")
            .unwrap()
            .iter()
            .any(|p| p.path == PAGE)
    );
}

#[test]
fn one_undo_brings_every_byte_back() {
    let (t, k) = trip();
    // Typed in another app a moment ago: undoing the change does not lose it.
    let typed = TRIP_TEXT.replace("By train.", "By train, at night.");
    write(&t, TRIP, &typed);
    let before = snapshot(t.vault.root());
    let placed = k.page_to_project(TRIP, NOW).unwrap();
    assert!(text_of(&t, PAGE).contains("at night"));
    let undone = k.undo_commit(&placed.commit.unwrap(), NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    as_before(&t, &before, "undone");
    assert_eq!(k.read(TRIP).unwrap().meta.kind, "page");
    assert_eq!(k.resolve("Stop").unwrap(), "library/stop.md");
}

#[test]
fn a_page_without_a_header_keeps_its_name_as_its_title() {
    let (t, k, _) = open();
    write(&t, "library/My Trip.md", "Only words, to [[My List]].\n");
    write(&t, "library/My List.md", "Of [[My Trip]].\n");
    write(&t, "library/plain.md", "Nothing more.\n");
    k.reindex().unwrap();
    k.page_to_project("library/My Trip.md", NOW).unwrap();
    assert_eq!(
        text_of(&t, "projects/my-trip/_project.md"),
        "---\ntitle: My Trip\nprops:\n  home: false\n---\nOnly words, to [[My List]].\n"
    );
    assert_eq!(text_of(&t, "library/My List.md"), "Of [[My Trip]].\n");
    assert_eq!(
        k.resolve("My Trip").unwrap(),
        "projects/my-trip/_project.md"
    );
    // Where the folder says the same as the file's name did, no title is added.
    k.page_to_project("library/plain.md", NOW).unwrap();
    assert_eq!(
        text_of(&t, "projects/plain/_project.md"),
        "---\nprops:\n  home: false\n---\nNothing more.\n"
    );
}

#[test]
fn what_a_page_says_under_home_itself_stays() {
    let (t, k, _) = open();
    let text = "---\ntitle: Family\nprops:\n  home: Rome\n---\nAll of us.\n";
    write(&t, "library/family.md", text);
    k.reindex().unwrap();
    k.page_to_project("library/family.md", NOW).unwrap();
    assert_eq!(text_of(&t, "projects/family/_project.md"), text);
}

#[test]
fn it_never_goes_into_a_folder_that_is_there() {
    let (t, k) = trip();
    write(&t, "projects/trip/notes.txt", "mine");
    k.create_project(&Actor::Human, "Trip 2", None, NOW)
        .unwrap();
    let placed = k.page_to_project(TRIP, NOW).unwrap();
    assert_eq!(placed.note.meta.path, "projects/trip-3/_project.md");
    assert_eq!(text_of(&t, "projects/trip/notes.txt"), "mine");
    assert!(k.read("projects/trip-3/pages/stop.md").is_ok());
}

#[test]
fn what_would_lose_something_stays_a_page() {
    let (t, k) = trip();
    for (path, text) in [
        (
            "library/home.md",
            "---\nid: 01HOME\ntitle: Start\nprops:\n  home: true\n---\nMine.\n",
        ),
        ("library/tool.md", "---\ntitle: Tool\nlayout: smart\n---\n"),
        (
            "library/talk.md",
            "---\ntitle: Talk\nlayout: talk\n---\n# One\n",
        ),
        (
            "library/old.md",
            "---\ntitle: Old\nprops:\n  archived: true\n---\n",
        ),
        ("library/mine/own.md", "---\ntitle: Own folder\n---\n"),
        ("Trips/rome.md", "---\ntitle: Rome\n---\n"),
        ("library/broken.md", "---\ntitle: [a\n---\nWords.\n"),
        (
            "library/meeting.md",
            "---\ntitle: Meeting\ntype: meeting\n---\n",
        ),
        ("inbox/caught.md", "---\ntitle: Caught\ntype: page\n---\n"),
    ] {
        write(&t, path, text);
    }
    fs::write(t.vault.root().join("library/latin.md"), b"Caf\xe9\n").unwrap();
    k.reindex().unwrap();
    k.commit_external().unwrap();
    let (before, head) = (snapshot(t.vault.root()), commits(&k));
    for path in [
        "library/home.md",
        "library/tool.md",
        "library/talk.md",
        "library/old.md",
        "library/mine/own.md",
        "Trips/rome.md",
        "library/broken.md",
        "library/meeting.md",
        "library/latin.md",
        "inbox/caught.md",
        // Inside a page already: that one is the project.
        "library/route.md",
        "library/idea.md",
        "journal/2026/2026-09-23.md",
        "projects/note-taking-study/_project.md",
        "projects/note-taking-study/pages/report-draft.md",
        "templates/paper.md",
    ] {
        let refused = k.page_to_project(path, NOW);
        assert!(
            matches!(refused, Err(Error::Invalid(_))),
            "{path}: {refused:?}"
        );
    }
    assert!(k.page_to_project("library/nowhere.md", NOW).is_err());
    as_before(&t, &before, "nothing is written");
    assert_eq!(commits(&k), head);
    assert!(!t.vault.root().join("projects/start").exists());
}

/// A page whose `parent` is not in the vault, or holds no pages, is a page of
/// its own, and keeps the key.
#[test]
fn a_parent_that_is_gone_is_none() {
    let (t, k, _) = open();
    write(&t, "library/a.md", "---\ntitle: A\nparent: 01GONE\n---\n");
    write(&t, "inbox/c.md", "---\nid: 01CARD\ntitle: C\n---\n");
    write(&t, "library/b.md", "---\ntitle: B\nparent: 01CARD\n---\n");
    k.reindex().unwrap();
    k.page_to_project("library/a.md", NOW).unwrap();
    k.page_to_project("library/b.md", NOW).unwrap();
    assert_eq!(
        text_of(&t, "projects/a/_project.md"),
        "---\ntitle: A\nparent: 01GONE\nprops:\n  home: false\n---\n"
    );
}

fn hide(k: &Kasten, path: &str, hidden: Option<bool>) {
    k.set_hidden_from_ai(&Actor::Human, path, hidden, NOW)
        .unwrap();
}

/// What an AI sees of the trip is what it saw: the folder a page lies in
/// decides for it where its header says nothing, and that is another one now.
#[test]
fn what_is_hidden_from_ai_stays_hidden_and_what_is_shown_stays_shown() {
    for (folder, says) in [("library", true), ("projects", false)] {
        let (t, k) = trip();
        hide(&k, folder, Some(true));
        let placed = k.page_to_project(TRIP, NOW).unwrap();
        for (_, to) in &placed.moves {
            assert_eq!(k.veil().hides(to), says, "{folder} hidden: {to}");
        }
        assert_eq!(k.veil().hides("projects/trip/pages/new.md"), says);
        assert!(k.veil().hides("projects/note-taking-study/_project.md") != says);
        let line = format!("\nhidden_from_ai: {says}\n");
        assert!(text_of(&t, PAGE).contains(&line), "{}", text_of(&t, PAGE));
    }
    // Its own word holds, and nothing is added to it.
    let (t, k) = trip();
    hide(&k, TRIP, Some(true));
    hide(&k, "library/food.md", Some(false));
    let was = text_of(&t, TRIP);
    k.page_to_project(TRIP, NOW).unwrap();
    assert_eq!(text_of(&t, PAGE).matches("hidden_from_ai").count(), 1);
    assert_eq!(was.matches("hidden_from_ai").count(), 1);
    for (path, hidden) in [("pages/stop.md", true), ("pages/food.md", false)] {
        assert_eq!(
            k.veil().hides(&format!("projects/trip/{path}")),
            hidden,
            "{path}"
        );
    }
}

#[test]
fn a_sub_page_that_only_its_folder_hides_keeps_the_page_where_it_is() {
    let (t, k) = trip();
    write(
        &t,
        "library/secret/plan.md",
        "---\ntitle: Plan\nparent: 01TRIP0000000000000000000A\n---\nQuiet.\n",
    );
    k.reindex().unwrap();
    k.commit_external().unwrap();
    hide(&k, "library/secret", Some(true));
    let before = snapshot(t.vault.root());
    assert!(matches!(
        k.page_to_project(TRIP, NOW),
        Err(Error::Invalid(_))
    ));
    as_before(&t, &before, "refused");
    // Once it says so itself it goes along.
    hide(&k, "library/secret/plan.md", Some(true));
    k.page_to_project(TRIP, NOW).unwrap();
    assert!(k.veil().hides("projects/trip/pages/plan.md"));
}

/// A file the person keeps out of the backup does not get into it because its
/// page became a project, and one in the backup does not drop out.
#[test]
fn the_ignore_lists_hold_for_it_as_before() {
    for rule in [
        "library/trip.md\n",
        "library/\n",
        "projects/\n",
        "library/stop.md\n",
    ] {
        let (t, k) = trip();
        let list = t.vault.root().join(".gitignore");
        let was = fs::read_to_string(&list).unwrap_or_default();
        fs::write(&list, format!("{was}\n{rule}")).unwrap();
        let before = snapshot(t.vault.root());
        let refused = k.page_to_project(TRIP, NOW);
        assert!(
            matches!(refused, Err(Error::Invalid(_))),
            "{rule}: {refused:?}"
        );
        as_before(&t, &before, rule);
    }
}

/// A step that cannot be done after others were: here the folder for it. The
/// page's header was written by then.
#[test]
fn a_step_that_fails_puts_back_the_ones_before_it() {
    let (t, k) = trip();
    let (before, head) = (snapshot(t.vault.root()), commits(&k));
    let aside = t.vault.root().join("aside");
    fs::rename(t.vault.root().join("projects"), &aside).unwrap();
    fs::write(t.vault.root().join("projects"), "a file").unwrap();

    assert!(k.page_to_project(TRIP, NOW).is_err());

    fs::remove_file(t.vault.root().join("projects")).unwrap();
    fs::rename(&aside, t.vault.root().join("projects")).unwrap();
    as_before(&t, &before, "put back");
    assert!(commits(&k) <= head + 1, "no change of it in History");
    assert!(!k.log(None, 1).unwrap()[0].summary.starts_with("convert"));
    assert!(!Path::new(&t.vault.root().join("projects/trip")).exists());
}

#[test]
fn a_page_made_in_a_projects_page_lies_with_the_projects_pages() {
    let (_t, k, _) = open();
    let project = k
        .create_project(&Actor::Human, "Garden", None, NOW)
        .unwrap();
    let inside = page(&k, "Beds", None, Some(&project.path));
    assert_eq!(inside.meta.path, "projects/garden/pages/beds.md");
    assert_eq!(inside.meta.parent, k.read(&project.path).unwrap().meta.id);
    let card = NewNote {
        kind: Kind::Card,
        title: "Seeds".to_owned(),
        date: "2026-10-10".to_owned(),
        project: None,
        parent: Some(project.path.clone()),
        template: None,
        icon: None,
    };
    let card = k.create(&Actor::Human, &card, NOW).unwrap();
    assert_eq!(card.meta.path, "projects/garden/cards/seeds.md");
    // Below a page of it, beside that page, as ever.
    let deeper = page(&k, "Roses", None, Some(&inside.meta.path));
    assert_eq!(deeper.meta.path, "projects/garden/pages/roses.md");
}

#[test]
fn what_is_in_a_project_has_an_order_too() {
    let (t, k, _) = open();
    let project = k
        .create_project(&Actor::Human, "Garden", None, NOW)
        .unwrap();
    let own = page(&k, "Own", Some("garden"), None);
    let sub = page(&k, "Sub", None, Some(&project.path));
    let below = page(&k, "Below", None, Some(&own.meta.path));
    let before = text_of(&t, &project.path);
    let ids = [id_of(&sub), id_of(&below), id_of(&own)];
    let note = k
        .reorder_children(&Actor::Human, &project.path, &ids, NOW)
        .unwrap();
    assert_eq!(note.meta.children_order, [id_of(&sub), id_of(&own)]);
    k.reorder_children(&Actor::Human, &project.path, &[], NOW)
        .unwrap();
    assert_eq!(text_of(&t, &project.path), before);
}

#[test]
fn a_page_goes_inside_a_project_s_page_with_its_sub_pages_and_out_again() {
    let (t, k) = trip();
    k.page_to_project(TRIP, NOW).unwrap();
    let late = page(&k, "Late idea", None, None);
    let below = page(&k, "Below it", None, Some(&late.meta.path));
    let before = snapshot(t.vault.root());
    let placed = k
        .nest_placed(&Actor::Human, &late.meta.path, Some(PAGE), NOW)
        .unwrap();
    assert_eq!(placed.note.meta.path, "projects/trip/pages/late-idea.md");
    assert_eq!(
        placed.note.meta.parent.as_deref(),
        Some("01TRIP0000000000000000000A")
    );
    let under = k.read("projects/trip/pages/below-it.md").unwrap();
    assert_eq!(under.meta.id, below.meta.id);
    assert_eq!(under.meta.parent, late.meta.id);
    // One step back gives every byte back.
    k.undo_commit(placed.commit.as_deref().unwrap(), NOW)
        .unwrap();
    as_before(&t, &before, "undone");
    // A page that is in the project already only says so.
    let own = page(&k, "Own", Some("trip"), None);
    let placed = k
        .nest_placed(&Actor::Human, &own.meta.path, Some(PAGE), NOW)
        .unwrap();
    assert!(placed.moves.is_empty());
    assert_eq!(placed.note.meta.path, own.meta.path);
    let out = k
        .nest_placed(&Actor::Human, &own.meta.path, None, NOW)
        .unwrap();
    assert_eq!(out.note.text, own.text);
}

#[test]
fn a_project_goes_inside_a_page_by_its_header_alone_and_out_again() {
    let (t, k) = trip();
    let study = "projects/note-taking-study/_project.md";
    let before = snapshot(t.vault.root());
    let placed = k
        .nest_placed(&Actor::Human, study, Some(TRIP), NOW)
        .unwrap();
    assert!(placed.moves.is_empty(), "no file goes anywhere");
    assert_eq!(
        placed.note.meta.parent.as_deref(),
        Some("01TRIP0000000000000000000A")
    );
    let now = snapshot(t.vault.root());
    let changed: Vec<&String> = now
        .keys()
        .filter(|p| now.get(*p) != before.get(*p))
        .collect();
    assert_eq!(changed, [study]);
    // What is in it cannot hold what it is in.
    let inside = "projects/note-taking-study/pages/report-draft.md";
    assert!(
        k.nest_placed(&Actor::Human, TRIP, Some(inside), NOW)
            .is_err()
    );
    // It stays where it is as the page around it becomes a project.
    k.page_to_project(TRIP, NOW).unwrap();
    assert_eq!(
        k.read(study).unwrap().meta.parent.as_deref(),
        Some("01TRIP0000000000000000000A")
    );
    // Hidden with that page, and so is all in it.
    hide(&k, PAGE, Some(true));
    assert!(k.veil().hides(study) && k.veil().hides(inside));
    hide(&k, PAGE, None);
    k.nest_placed(&Actor::Human, study, None, NOW).unwrap();
    assert_eq!(text_of(&t, study).as_bytes(), &before[study][..]);
}

/// Several that are dropped on one page at once: a page and a project, one commit and one undo.
#[test]
fn a_persons_batch_puts_pages_and_projects_into_a_project_s_page() {
    let (t, k) = trip();
    k.page_to_project(TRIP, NOW).unwrap();
    let study = "projects/note-taking-study/_project.md";
    let late = page(&k, "Late idea", None, None);
    let before = snapshot(t.vault.root());
    let ops: Vec<AgentOp> = [late.meta.path.as_str(), study]
        .into_iter()
        .map(|path| AgentOp::SetParent {
            path: path.to_owned(),
            parent: Some(PAGE.to_owned()),
        })
        .collect();
    let done = k.batch_as_person(&ops, None, NOW).unwrap();
    for path in ["projects/trip/pages/late-idea.md", study] {
        assert_eq!(
            k.read(path).unwrap().meta.parent.as_deref(),
            Some("01TRIP0000000000000000000A"),
            "{path}"
        );
    }
    k.undo_commit(done.commit.as_deref().unwrap(), NOW).unwrap();
    as_before(&t, &before, "undone");
}
