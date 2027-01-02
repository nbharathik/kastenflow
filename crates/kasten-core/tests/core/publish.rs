//! What may leave the vault for the web and the record of what is there:
//! nothing private is in the source, only a person changes the record, and no
//! undo, restore or damaged file loses sight of a page that is on the web.

use std::fs;

use crate::common::{NOW, TempVault, dev_vault};

use kasten_core::agent::{AgentOp, Session};
use kasten_core::history::Actor;
use kasten_core::publish::{
    Item, ItemPage, LeftOutWhy, PublishAsk, PublishKind, PublishSource, PublishedNow, Site,
};
use kasten_core::{Instant, Kasten};
use serde_json::{Value, json};

const RECORD: &str = ".kasten/published.json";
const HOME: &str = "projects/trip/_project.md";
const DECK: &str = "library/tool-use-in-language-models.deck";
const LATER: Instant = Instant {
    millis: NOW.millis + 60_000,
};

fn note(t: &TempVault, path: &str, front: &str, body: &str) {
    let file = t.vault.root().join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, format!("---\n{front}\n---\n{body}")).unwrap();
}

/// The dev vault with a project that has something of everything in it.
fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    note(
        &t,
        HOME,
        "id: HOME\ntitle: Trip\ntype: project\ntags: [secret-tag]\nchildren_order: [DAYS, FOOD]\nicon: 🌍",
        "Where we go\n",
    );
    let page = |name: &str, front: &str, body: &str| {
        note(&t, &format!("projects/trip/pages/{name}.md"), front, body);
    };
    page(
        "days",
        "id: DAYS\ntitle: The days\nparent: HOME\ncover: assets/sea.png\nprops: {cost: secret-prop}",
        "Day one\n",
    );
    page("food", "id: FOOD\ntitle: Food\nparent: HOME", "Eat\n");
    page("lunch", "id: LUNCH\ntitle: Lunch\nparent: FOOD", "Bread\n");
    page(
        "costs",
        "id: COSTS\ntitle: Costs\nlocked: true",
        "secret-sum\n",
    );
    page(
        "bank",
        "id: BANK\ntitle: Bank\nparent: COSTS",
        "Opening hours\n",
    );
    page("about", "id: ABOUT\ntitle: About", "Who we are\n");
    note(
        &t,
        "projects/trip/cards/boat.md",
        "id: BOAT\ntitle: Boat\ntype: card",
        "A boat\n",
    );
    note(
        &t,
        "projects/trip/journal/2026/2026-09-20.md",
        "id: DAY",
        "secret-day\n",
    );
    note(
        &t,
        "projects/trip/pages/talk.md",
        "id: TALK\ntitle: Talk\ntype: chat",
        "secret-chat\n",
    );
    fs::create_dir_all(t.vault.root().join("projects/trip/boards")).unwrap();
    fs::write(
        t.vault.root().join("projects/trip/boards/map.canvas"),
        "{\"nodes\":[],\"edges\":[]}",
    )
    .unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn ask(kind: PublishKind, path: &str) -> PublishAsk {
    PublishAsk {
        kind,
        path: path.to_owned(),
        ..PublishAsk::default()
    }
}

fn project() -> PublishAsk {
    ask(PublishKind::Project, HOME)
}

fn site() -> Site {
    Site {
        repo: "me/pages".into(),
        url: "https://me.github.io/pages/".into(),
        public: false,
        mark: "MARK".into(),
    }
}

fn agent() -> Actor {
    Actor::Agent {
        client: "claude-code".into(),
        session: "01K5ZK00000000000000000009".into(),
    }
}

/// What the app records once `source` is on the web.
fn sent(source: &PublishSource, ask: &PublishAsk) -> Item {
    Item {
        kind: source.kind,
        path: source.path.clone(),
        title: source.title.clone(),
        slug: source.slug.clone(),
        subpages: ask.subpages,
        skip: ask.skip.clone(),
        pages: source
            .pages
            .iter()
            .map(|page| ItemPage {
                path: page.path.clone(),
                id: page.id.clone(),
                title: page.title.clone(),
                slug: page.slug.clone(),
                mark: page.mark.clone(),
            })
            .collect(),
        ..Item::default()
    }
}

fn publish(k: &Kasten, ask: &PublishAsk) -> Item {
    let source = k.publish_source(ask).unwrap();
    k.record_publish(&Actor::Human, &sent(&source, ask), &site(), NOW)
        .unwrap()
}

fn only(k: &Kasten) -> PublishedNow {
    let mut items = k.published().unwrap().items;
    assert_eq!(items.len(), 1);
    items.remove(0)
}

fn slugs(source: &PublishSource) -> Vec<&str> {
    source.pages.iter().map(|page| page.slug.as_str()).collect()
}

fn record(t: &TempVault) -> Value {
    serde_json::from_slice(&fs::read(t.vault.root().join(RECORD)).unwrap()).unwrap()
}

fn commits(k: &Kasten) -> usize {
    k.log(None, 1000).unwrap().len()
}

/// Writes a file by hand and lets the vault know.
fn by_hand(t: &TempVault, k: &Kasten, path: &str, change: impl Fn(String) -> String) {
    let file = t.vault.root().join(path);
    fs::write(&file, change(fs::read_to_string(&file).unwrap())).unwrap();
    k.reindex().unwrap();
}

#[test]
fn a_project_goes_out_in_the_order_the_sidebar_has_and_nothing_private_with_it() {
    let (_t, k) = open();
    let source = k.publish_source(&project()).unwrap();
    assert_eq!(
        (source.title.as_str(), source.slug.as_str()),
        ("Trip", "trip")
    );
    assert_eq!(
        slugs(&source),
        ["", "the-days", "food", "lunch", "about", "bank", "boat"]
    );
    let of = |title: &str| source.pages.iter().find(|p| p.title == title).unwrap();
    assert_eq!(of("The days").cover.as_deref(), Some("assets/sea.png"));
    assert_eq!(of("Lunch").parent, Some(of("Food").path.clone()));
    assert_eq!(of("Bank").parent, None, "its parent is locked");
    assert_eq!(of("Trip").body, "Where we go\n");

    let mut left: Vec<_> = source
        .left_out
        .iter()
        .map(|l| (l.title.as_str(), l.why))
        .collect();
    left.sort_by_key(|(title, _)| title.to_lowercase());
    assert_eq!(
        left,
        [
            ("2026-09-20", LeftOutWhy::Journal),
            ("Costs", LeftOutWhy::Locked),
            ("map", LeftOutWhy::File),
            ("Talk", LeftOutWhy::File),
        ]
    );
    let out = serde_json::to_string(&source.pages).unwrap();
    for private in ["secret", "Costs", "COSTS", "props", "children_order"] {
        assert!(!out.contains(private), "{private} is in {out}");
    }
}

#[test]
fn a_page_goes_alone_or_with_its_sub_pages_and_without_the_skipped_ones() {
    let (_t, k) = open();
    let food = "projects/trip/pages/food.md";
    let mut asked = ask(PublishKind::Page, food);
    assert_eq!(slugs(&k.publish_source(&asked).unwrap()), [""]);
    asked.subpages = true;
    assert_eq!(slugs(&k.publish_source(&asked).unwrap()), ["", "lunch"]);

    let mut whole = project();
    whole.skip = vec![food.to_owned()];
    let source = k.publish_source(&whole).unwrap();
    assert!(source.pages.iter().all(|page| page.path != food));
    let lunch = source.pages.iter().find(|p| p.title == "Lunch").unwrap();
    assert_eq!(lunch.parent, None);
    assert!(
        source
            .left_out
            .iter()
            .any(|l| l.path == food && l.why == LeftOutWhy::Skipped)
    );
}

#[test]
fn a_locked_page_a_chat_and_a_template_are_refused_and_a_journal_day_goes_when_asked_for() {
    let (_t, k) = open();
    for (path, word) in [
        ("projects/trip/pages/costs.md", "locked"),
        ("projects/trip/pages/talk.md", "chat"),
        ("templates/meeting.md", "template"),
        ("library/not-there.md", "No note"),
    ] {
        let err = k
            .publish_source(&ask(PublishKind::Page, path))
            .unwrap_err()
            .to_string();
        assert!(err.contains(word), "{path}: {err}");
        assert!(!err.contains("secret"), "{err}");
    }
    assert!(
        k.publish_source(&ask(PublishKind::Project, "library/welcome-to-kasten.md"))
            .is_err()
    );
    let day = ask(PublishKind::Page, "journal/2026/2026-09-23.md");
    assert_eq!(k.publish_source(&day).unwrap().pages.len(), 1);
}

#[test]
fn a_page_whose_properties_do_not_read_stays_since_it_may_be_locked() {
    let (t, k) = open();
    let about = "projects/trip/pages/about.md";
    for broken in [
        "---\nid: ABOUT\nlocked: true\ntitle: \"About\n---\nsecret\n",
        "---\nid: ABOUT\nlocked: true\nsecret\n",
    ] {
        by_hand(&t, &k, about, |_| broken.to_owned());
        assert!(k.publish_source(&ask(PublishKind::Page, about)).is_err());
        let source = k.publish_source(&project()).unwrap();
        assert!(source.pages.iter().all(|page| page.path != about));
        assert!(
            source
                .left_out
                .iter()
                .any(|l| l.path == about && l.why == LeftOutWhy::Unreadable)
        );
    }
    // A title that is a list hides the lock from the index, not from here.
    by_hand(&t, &k, about, |_| {
        "---\ntitle: [a, b]\nlocked: true\n---\nsecret\n".to_owned()
    });
    let err = k
        .publish_source(&ask(PublishKind::Page, about))
        .unwrap_err()
        .to_string();
    assert!(err.contains("locked"), "{err}");
}

#[test]
fn a_page_locked_on_disk_a_moment_ago_stays() {
    let (t, k) = open();
    let file = t.vault.root().join("projects/trip/pages/about.md");
    let text = fs::read_to_string(&file).unwrap();
    // The index has not seen this yet.
    fs::write(&file, text.replacen("---\n", "---\nlocked: true\n", 1)).unwrap();
    let source = k.publish_source(&project()).unwrap();
    assert!(source.pages.iter().all(|page| page.title != "About"));
}

#[test]
fn a_deck_is_one_page_without_its_text() {
    let (_t, k) = open();
    let source = k.publish_source(&ask(PublishKind::Deck, DECK)).unwrap();
    assert_eq!(source.pages.len(), 1);
    assert_eq!(source.pages[0].body, "");
    assert!(!source.pages[0].mark.is_empty() && !source.slug.is_empty());
    publish(&k, &ask(PublishKind::Deck, DECK));
    let now = only(&k);
    assert_eq!((now.changed, now.gone, now.missing), (0, 0, false));
}

#[test]
fn what_was_published_keeps_its_folders_whatever_it_is_called_now() {
    let (t, k) = open();
    let first = publish(&k, &project());
    by_hand(&t, &k, HOME, |text| {
        text.replace("title: Trip", "title: Holiday")
    });
    by_hand(&t, &k, "projects/trip/pages/food.md", |text| {
        text.replace("title: Food", "title: Kitchen")
    });
    // A new page takes neither the old name nor the site's own folders.
    note(
        &t,
        "projects/trip/pages/new.md",
        "id: NEW\ntitle: FOOD",
        "x",
    );
    note(
        &t,
        "projects/trip/pages/files.md",
        "id: FILES\ntitle: Files",
        "x",
    );
    k.reindex().unwrap();
    let source = k.publish_source(&project()).unwrap();
    assert_eq!(
        (source.title.as_str(), source.slug.as_str()),
        ("Holiday", "trip")
    );
    let slug = |id: &str| {
        let page = source.pages.iter().find(|p| p.id.as_deref() == Some(id));
        page.unwrap().slug.clone()
    };
    assert_eq!(slug("FOOD"), "food");
    assert_eq!(slug("NEW"), "food-2");
    assert_eq!(slug("FILES"), "files-2");
    let now = only(&k);
    assert_eq!(now.item.id, first.id);
    assert_eq!((now.changed, now.added, now.gone), (2, 2, 0));

    // Another item of the same name gets a folder of its own.
    note(&t, "library/trip.md", "id: OTHER\ntitle: Trip", "x");
    k.reindex().unwrap();
    let other = k
        .publish_source(&ask(PublishKind::Page, "library/trip.md"))
        .unwrap();
    assert_eq!(other.slug, "trip-2");
}

#[test]
fn a_page_on_the_web_goes_on_as_it_went_out_once_it_is_a_project() {
    let (t, k) = open();
    note(
        &t,
        "library/garden.md",
        "id: GARDEN\ntitle: Garden",
        "Beds\n",
    );
    note(
        &t,
        "library/herbs.md",
        "id: HERBS\ntitle: Herbs\nparent: GARDEN",
        "Basil\n",
    );
    k.reindex().unwrap();
    let alone = publish(&k, &ask(PublishKind::Page, "library/garden.md"));
    k.page_to_project("library/garden.md", LATER).unwrap();
    let home = "projects/garden/_project.md";
    // A page made in the project lies in its folder and names no parent.
    note(
        &t,
        "projects/garden/pages/mint.md",
        "id: MINT\ntitle: Mint",
        "secret-mint\n",
    );
    note(
        &t,
        "projects/shed/_project.md",
        "id: SHED\ntitle: Shed\ntype: project\nparent: GARDEN",
        "secret-shed\n",
    );
    k.reindex().unwrap();
    let now = only(&k);
    assert_eq!(now.item.id, alone.id);
    assert_eq!(now.item.path, home);
    assert_eq!((now.changed, now.added, now.gone), (0, 0, 0));

    let mut asked = ask(PublishKind::Page, home);
    assert_eq!(slugs(&k.publish_source(&asked).unwrap()), [""]);
    // All of it, asked for as a page or as a project, has the same address.
    asked.subpages = true;
    for whole in [asked, ask(PublishKind::Project, home)] {
        let source = k.publish_source(&whole).unwrap();
        assert_eq!(source.slug, alone.slug);
        assert_eq!(slugs(&source), ["", "herbs", "mint"]);
        let left: Vec<_> = source
            .left_out
            .iter()
            .map(|l| (l.title.as_str(), l.why))
            .collect();
        assert_eq!(left, [("Shed", LeftOutWhy::Project)]);
    }
}

#[test]
fn the_list_says_what_changed_and_finds_a_page_that_was_moved_locked_or_trashed() {
    let (t, k) = open();
    let about = "projects/trip/pages/about.md";
    publish(&k, &ask(PublishKind::Page, about));
    let now = only(&k);
    assert_eq!((now.changed, now.added, now.gone), (0, 0, 0));
    assert!(!now.missing && !now.locked);

    let moved = k.move_note(&Actor::Human, about, None).unwrap().meta.path;
    assert_ne!(moved, about);
    assert_eq!(only(&k).item.path, moved);
    assert_eq!(
        k.publish_source(&ask(PublishKind::Page, &moved))
            .unwrap()
            .slug,
        "about"
    );

    by_hand(&t, &k, &moved, |text| {
        text.replacen("---\n", "---\nlocked: true\n", 1)
    });
    assert!(only(&k).locked);
    k.trash(&Actor::Human, &moved, NOW).unwrap();
    let now = only(&k);
    assert!(now.missing && !now.locked);
    assert_eq!(now.item.pages[0].title, "About");
}

#[test]
fn a_page_left_out_by_hand_stays_out_when_it_moves() {
    let (_t, k) = open();
    let mut asked = project();
    asked.skip = vec!["projects/trip/pages/lunch.md".to_owned()];
    publish(&k, &asked);
    let renamed = k
        .rename(
            &Actor::Human,
            "projects/trip/pages/lunch.md",
            "Late lunch",
            NOW,
        )
        .unwrap()
        .note
        .meta
        .path;
    let now = only(&k);
    assert_eq!(now.item.skip, [renamed]);
    assert_eq!(now.added, 0);
}

#[test]
fn publishing_is_one_commit_each_and_taking_back_leaves_the_rest() {
    let (t, k) = open();
    let start = commits(&k);
    k.set_publish_site(&Actor::Human, &site(), NOW).unwrap();
    k.set_publish_site(&Actor::Human, &site(), NOW).unwrap();
    assert_eq!(commits(&k), start + 1, "the same site is no change");
    let trip = publish(&k, &project());
    let deck = publish(&k, &ask(PublishKind::Deck, DECK));
    assert_eq!(commits(&k), start + 3);
    assert_eq!(
        k.log(None, 1).unwrap()[0].summary,
        format!("publish: {}", deck.title)
    );
    assert_eq!(trip.at, NOW.rfc3339());

    // Sent again: the same item, with or without its id.
    let mut again = trip.clone();
    again.id = String::new();
    let again = k
        .record_publish(&Actor::Human, &again, &site(), LATER)
        .unwrap();
    assert_eq!(
        (again.id.as_str(), again.at),
        (trip.id.as_str(), LATER.rfc3339())
    );
    assert_eq!(k.published().unwrap().items.len(), 2);

    let gone = k.forget_publish(&Actor::Human, &trip.id, NOW).unwrap();
    assert_eq!(gone.slug, "trip");
    assert_eq!(only(&k).item.id, deck.id);
    assert!(k.forget_publish(&Actor::Human, &trip.id, NOW).is_err());
    assert_eq!(record(&t)["site"]["repo"], "me/pages");
}

#[test]
fn the_site_is_not_swapped_while_pages_are_on_it() {
    let (_t, k) = open();
    let item = publish(&k, &project());
    let other = Site {
        repo: "me/other".into(),
        mark: "OTHER".into(),
        ..site()
    };
    let err = k
        .set_publish_site(&Actor::Human, &other, NOW)
        .unwrap_err()
        .to_string();
    assert!(err.contains("me/pages"), "{err}");
    // The same site may become public.
    let public = Site {
        public: true,
        ..site()
    };
    k.set_publish_site(&Actor::Human, &public, NOW).unwrap();
    k.forget_publish(&Actor::Human, &item.id, NOW).unwrap();
    k.set_publish_site(&Actor::Human, &other, NOW).unwrap();
    assert_eq!(k.published().unwrap().site, Some(other));
}

#[test]
fn two_items_never_share_a_folder_and_a_folder_is_always_a_plain_name() {
    let (t, k) = open();
    let item = publish(&k, &project());
    let before = fs::read(t.vault.root().join(RECORD)).unwrap();
    let mut other = item.clone();
    other.id = "ANOTHER".into();
    let mut outside = item.clone();
    outside.slug = "../notes".into();
    let mut twice = item;
    twice.pages[2].slug = twice.pages[1].slug.clone();
    for bad in [other, outside, twice] {
        assert!(k.record_publish(&Actor::Human, &bad, &site(), NOW).is_err());
    }
    assert_eq!(fs::read(t.vault.root().join(RECORD)).unwrap(), before);
}

#[test]
fn an_agent_neither_publishes_nor_takes_back_nor_writes_the_record() {
    let (t, k) = open();
    let item = publish(&k, &project());
    let before = fs::read(t.vault.root().join(RECORD)).unwrap();
    let approved = Actor::Approved {
        client: "claude-code".into(),
        session: "s".into(),
        by: "me".into(),
    };
    for actor in [agent(), approved] {
        for refused in [
            k.record_publish(&actor, &item, &site(), NOW).map(|_| ()),
            k.forget_publish(&actor, &item.id, NOW).map(|_| ()),
            k.set_publish_site(&actor, &site(), NOW),
        ] {
            assert!(refused.unwrap_err().to_string().contains("Only a person"));
        }
    }
    let session = Session::start("claude-code", NOW);
    let path = RECORD.to_owned();
    for op in [
        json!({"kind": "append", "path": path, "markdown": "x"}),
        json!({"kind": "trash", "path": path}),
        json!({"kind": "rename", "path": path, "title": "x"}),
        json!({"kind": "save_source", "path": path, "text": "{}", "base": ""}),
        json!({"kind": "edit", "path": path, "body": "x", "base": ""}),
        json!({"kind": "template", "name": "../.kasten/published.json", "text": "x"}),
    ] {
        let op: AgentOp = serde_json::from_value(op).unwrap();
        let _ = k.agent_run(&session, &op, NOW);
    }
    let append = AgentOp::Append {
        path: RECORD.to_owned(),
        markdown: "x".into(),
        heading: None,
    };
    assert!(k.agent_run(&session, &append, NOW).is_err());
    assert_eq!(fs::read(t.vault.root().join(RECORD)).unwrap(), before);
}

#[test]
fn undo_does_not_take_a_publish_back_or_bring_one_back() {
    let (t, k) = open();
    let item = publish(&k, &project());
    let sent = k.log(None, 1).unwrap()[0].id.clone();
    k.forget_publish(&Actor::Human, &item.id, NOW).unwrap();
    let forgot = k.log(None, 1).unwrap()[0].id.clone();
    let before = fs::read(t.vault.root().join(RECORD)).unwrap();
    for commit in [sent, forgot] {
        let err = k.undo_commit(&commit, NOW).unwrap_err().to_string();
        assert!(
            err.contains("Take it back from “What is published”"),
            "{err}"
        );
    }
    assert_eq!(fs::read(t.vault.root().join(RECORD)).unwrap(), before);
}

#[test]
fn undoing_outside_changes_that_hold_the_record_leaves_the_record() {
    let (t, k) = open();
    publish(&k, &project());
    let about = t.vault.root().join("projects/trip/pages/about.md");
    let was = fs::read_to_string(&about).unwrap();
    fs::write(&about, format!("{was}more\n")).unwrap();
    by_hand(&t, &k, RECORD, |text| {
        text.replace("\"listed\": false", "\"listed\": true")
    });
    let commit = k.commit_external().unwrap().unwrap();
    k.undo_commit(&commit, NOW).unwrap();
    assert_eq!(fs::read_to_string(&about).unwrap(), was);
    assert!(only(&k).item.listed);
}

#[test]
fn restoring_the_vault_to_an_earlier_time_keeps_the_record() {
    let (t, k) = open();
    let before = k.log(None, 1).unwrap()[0].id.clone();
    publish(&k, &project());
    let record = fs::read(t.vault.root().join(RECORD)).unwrap();
    k.restore_vault(&Actor::Human, &before, NOW).unwrap();
    assert_eq!(fs::read(t.vault.root().join(RECORD)).unwrap(), record);
}

#[test]
fn keys_this_version_does_not_know_stay_in_the_record() {
    let (t, k) = open();
    let mut item = publish(&k, &project());
    by_hand(&t, &k, RECORD, |text| {
        let mut value: Value = serde_json::from_str(&text).unwrap();
        value["later"] = json!(1);
        value["site"]["later"] = json!(2);
        value["items"][0]["later"] = json!(3);
        value["items"][0]["pages"][1]["later"] = json!(4);
        value.to_string()
    });
    item.title = "New".into();
    k.record_publish(&Actor::Human, &item, &site(), NOW)
        .unwrap();
    let value = record(&t);
    assert_eq!(value["later"], 1);
    assert_eq!(value["site"]["later"], 2);
    assert_eq!(value["items"][0]["later"], 3);
    assert_eq!(value["items"][0]["pages"][1]["later"], 4);
    assert_eq!(value["items"][0]["title"], "New");
}

#[test]
fn a_damaged_record_is_said_and_never_written_over() {
    let (t, k) = open();
    let item = publish(&k, &project());
    let whole = fs::read_to_string(t.vault.root().join(RECORD)).unwrap();
    let newer = whole.replace("\"formatVersion\": 1", "\"formatVersion\": 2");
    for text in ["", "{\"format\": \"kasten-pub", newer.as_str()] {
        fs::write(t.vault.root().join(RECORD), text).unwrap();
        assert!(k.published().is_err());
        assert!(k.publish_source(&project()).is_err());
        assert!(
            k.record_publish(&Actor::Human, &item, &site(), NOW)
                .is_err()
        );
        assert!(k.forget_publish(&Actor::Human, &item.id, NOW).is_err());
        assert!(k.set_publish_site(&Actor::Human, &site(), NOW).is_err());
        assert_eq!(
            fs::read_to_string(t.vault.root().join(RECORD)).unwrap(),
            text
        );
    }
}

#[test]
fn the_window_gets_the_fields_it_reads() {
    let (_t, k) = open();
    publish(&k, &project());
    let value = serde_json::to_value(k.published().unwrap()).unwrap();
    let item = &value["items"][0];
    for key in [
        "id", "kind", "path", "title", "slug", "subpages", "skip", "listed", "pages", "at",
        "changed", "added", "gone", "missing", "locked",
    ] {
        assert!(item.get(key).is_some(), "{key}");
    }
    assert_eq!(item["kind"], "project");
    let source = serde_json::to_value(k.publish_source(&project()).unwrap()).unwrap();
    assert!(source["leftOut"].as_array().is_some_and(|l| !l.is_empty()));
    assert_eq!(
        source["leftOut"][0]["why"].as_str().map(str::is_empty),
        Some(false)
    );
}
