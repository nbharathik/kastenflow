//! A tag given another name, or made one with another tag: every place that
//! holds it follows, nothing else changes, and one undo takes it back.

use std::fs;

use crate::common;

use common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::agent::{AgentOp, Session};
use kasten_core::history::Actor;
use kasten_core::policy::Decision;

const FILES: [(&str, &str); 11] = [
    (
        "tags/film.yaml",
        "name: film # mine\ncolor: red\nproperties:\n  - {key: status, type: select, options: [Todo, Seen]}\n  - {key: year, type: text}\nviews:\n  - {name: All, type: table, sort: [{key: year, dir: asc}]}\n",
    ),
    (
        "library/heat.md",
        "---\nid: HEAT\ntitle: Heat\ntags: [film,  classic] # film\nupdated: 2026-01-01\n---\nA #film with [[film]].\n",
    ),
    (
        "library/ran.md",
        "---\ntitle: Ran\ntags:\n  - Film\n  - movie\n---\nBody\n",
    ),
    (
        "library/noir.md",
        "---\ntitle: Noir\ntags: [film/noir]\n---\nBody\n",
    ),
    (
        "library/shelf.md",
        "---\ntitle: Shelf\n---\nMine: ![[tags/film.yaml#All|#film]]\n\n`![[tags/film.yaml]]`\n",
    ),
    (
        "templates/a-film.md",
        "---\ntitle: A film\ntype: template\ntags: [film]\n---\n",
    ),
    (
        "views/films.yaml",
        "format: 1\nname: Films # mine\nquery: \"#film tag:Film ana\"\n",
    ),
    (
        "projects/cinema/_project.md",
        "---\ntitle: Cinema\ntype: project\nprops:\n  status: Active\n  overview: [\"{\\\"name\\\":\\\"T\\\",\\\"type\\\":\\\"table\\\",\\\"scope\\\":\\\"project\\\",\\\"filter\\\":[{\\\"key\\\":\\\"tags\\\",\\\"op\\\":\\\"is\\\",\\\"value\\\":\\\"film\\\"}]}\"]\n---\nHome\n",
    ),
    (
        "projects/cinema/pages/desk.md",
        "---\nid: DESK\ntitle: Desk\nlayout: smart\n---\nFilms\n",
    ),
    (
        "projects/cinema/pages/desk.smart/smart.yaml",
        "version: 1\ntitle: Desk\n# what it reads\nqueries:\n  films:\n    tag: film\n",
    ),
    (
        "projects/cinema/shelf.canvas",
        "{\"nodes\":[{\"id\":\"a\",\"type\":\"file\",\"file\":\"tags/film.yaml\",\"x\":0,\"y\":0,\"width\":10,\"height\":10}],\"edges\":[]}",
    ),
];

fn open(extra: &[(&str, &str)]) -> (common::TempVault, Kasten) {
    let t = dev_vault();
    for (path, text) in FILES.iter().chain(extra) {
        let file = t.vault.root().join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn read(t: &common::TempVault, path: &str) -> String {
    fs::read_to_string(t.vault.root().join(path)).unwrap_or_else(|e| format!("{path}: {e}"))
}

fn text(path: &str) -> &'static str {
    FILES.iter().find(|(p, _)| *p == path).unwrap().1
}

#[test]
fn every_place_that_holds_the_tag_follows_and_one_undo_takes_it_back() {
    let (t, k) = open(&[]);
    let plan = k.plan_tag_rename("#Film", "cinema").unwrap();
    assert!(!plan.merging);
    assert_eq!((plan.notes, plan.templates, plan.pages), (2, 1, 1));
    assert_eq!(plan.collections, ["Films"]);
    assert_eq!(plan.projects, ["Cinema"]);
    assert_eq!(plan.smart_pages, ["Desk"]);
    assert_eq!(plan.boards, ["projects/cinema/shelf.canvas"]);
    assert_eq!(
        read(&t, "tags/film.yaml"),
        text("tags/film.yaml"),
        "a plan writes nothing"
    );

    let done = k.rename_tag(&Actor::Human, "film", "cinema", NOW).unwrap();
    assert_eq!(done.database.as_deref(), Some("tags/cinema.yaml"));
    assert_eq!(
        read(&t, "tags/cinema.yaml"),
        text("tags/film.yaml").replace("name: film", "name: cinema")
    );
    assert!(!t.vault.root().join("tags/film.yaml").exists());
    assert_eq!(
        read(&t, "library/heat.md"),
        text("library/heat.md").replace("[film,", "[cinema,")
    );
    assert_eq!(
        read(&t, "library/ran.md"),
        text("library/ran.md").replace("- Film", "- cinema")
    );
    assert_eq!(read(&t, "library/noir.md"), text("library/noir.md"));
    assert_eq!(
        read(&t, "library/shelf.md"),
        text("library/shelf.md").replacen(
            "[[tags/film.yaml#All|#film]]",
            "[[tags/cinema.yaml#All|#cinema]]",
            1
        )
    );
    assert!(read(&t, "templates/a-film.md").contains("[cinema]"));
    assert_eq!(
        read(&t, "views/films.yaml"),
        text("views/films.yaml").replace("#film tag:Film", "#cinema tag:cinema")
    );
    assert!(read(&t, "projects/cinema/_project.md").contains("\\\"value\\\":\\\"cinema\\\""));
    let smart = read(&t, "projects/cinema/pages/desk.smart/smart.yaml");
    assert!(
        smart.contains("tag: cinema") && smart.contains("# what it reads"),
        "{smart}"
    );
    assert!(read(&t, "projects/cinema/shelf.canvas").contains("tags/cinema.yaml"));

    let log = k.log(None, 1).unwrap();
    assert_eq!(log[0].summary, "tags: rename #film to #cinema (3 notes)");
    assert_eq!(done.commit.as_deref(), Some(log[0].id.as_str()));
    k.undo_commit(&log[0].id, NOW).unwrap();
    for (path, text) in FILES {
        assert_eq!(read(&t, path), text, "{path}");
    }
    assert!(!t.vault.root().join("tags/cinema.yaml").exists());
}

#[test]
fn two_tags_become_one_and_the_one_that_stays_loses_nothing() {
    let movie = "name: movie\nproperties:\n  - {key: year, type: number}\nviews:\n  - {name: All, type: list}\n";
    let (t, k) = open(&[("tags/movie.yaml", movie)]);
    let done = k.rename_tag(&Actor::Human, "film", "movie", NOW).unwrap();
    assert!(done.merging);
    assert_eq!(done.properties, ["status"]);
    assert_eq!(done.differs, ["year"]);
    assert_eq!(done.views, ["All 2"]);
    assert_eq!(
        read(&t, "tags/movie.yaml"),
        "name: movie\nproperties:\n  - {key: year, type: number}\n  - {key: status, type: select, options: [Todo, Seen]}\nviews:\n  - {name: All, type: list}\n  - {name: All 2, type: table, sort: [{key: year, dir: asc}]}\n"
    );
    // A note that had both has the one, once.
    assert!(read(&t, "library/ran.md").contains("tags: [movie]\n"));
    assert!(read(&t, "library/shelf.md").contains("![[tags/movie.yaml#All 2|#movie]]"));
    assert!(!t.vault.root().join("tags/film.yaml").exists());
    k.undo_commit(done.commit.as_deref().unwrap(), NOW).unwrap();
    assert_eq!(read(&t, "tags/movie.yaml"), movie);
    assert_eq!(read(&t, "tags/film.yaml"), text("tags/film.yaml"));
    assert_eq!(read(&t, "library/ran.md"), text("library/ran.md"));
}

/// The vault of these tests with no history kept.
fn open_plain(extra: &[(&str, &str)]) -> (common::TempVault, Kasten) {
    let t = dev_vault();
    for (path, text) in FILES.iter().chain(extra) {
        let file = t.vault.root().join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }
    let k = Kasten::open(t.vault.root()).unwrap();
    (t, k)
}

#[test]
fn without_history_two_tags_made_one_are_two_again() {
    let movie = "name: movie\nviews:\n  - {name: All, type: list}\n";
    let (t, k) = open_plain(&[("tags/movie.yaml", movie)]);
    let done = k.rename_tag(&Actor::Human, "film", "movie", NOW).unwrap();
    assert_eq!(done.commit, None);
    let id = done.undo.unwrap();

    // Nothing goes back over what was written since.
    let merged = read(&t, "library/ran.md");
    let heat = t.vault.root().join("library/ran.md");
    fs::write(&heat, format!("{merged}More.\n")).unwrap();
    let why = k.undo_kept_change(&id, NOW).unwrap_err().to_string();
    assert!(why.contains("library/ran.md changed since"), "{why}");
    assert!(!t.vault.root().join("tags/film.yaml").exists());

    fs::write(&heat, merged).unwrap();
    k.undo_kept_change(&id, NOW).unwrap();
    for (path, text) in FILES {
        assert_eq!(read(&t, path), text, "{path}");
    }
    assert_eq!(read(&t, "tags/movie.yaml"), movie);
    let tagged = |tag: &str| {
        let notes = k.list().unwrap();
        notes
            .iter()
            .filter(|n| n.tags.iter().any(|t| t == tag))
            .count()
    };
    assert_eq!(tagged("movie"), 1, "the lists follow");
    assert!(k.undo_kept_change(&id, NOW).is_err(), "once");
}

#[test]
fn a_new_spelling_keeps_the_file_and_what_cannot_be_is_told_plainly() {
    let (t, k) = open(&[]);
    k.rename_tag(&Actor::Human, "film", "Film", NOW).unwrap();
    assert!(read(&t, "tags/film.yaml").starts_with("name: Film # mine\n"));
    assert!(read(&t, "library/heat.md").contains("[Film,"));
    let why = |from: &str, to: &str| k.plan_tag_rename(from, to).unwrap_err().to_string();
    assert!(
        why("task", "todo").contains("keeps your to-dos"),
        "{}",
        why("task", "todo")
    );
    assert!(why("nothing-has-this", "x").contains("No page has"));
    assert!(why("Film", "two words").contains("cannot be a tag"));
    assert!(why("Film", "Film").contains("already"));
    assert!(k.plan_tag_rename("film", "task").unwrap().merging);
}

#[test]
fn an_agent_proposes_it_and_a_locked_note_stops_it() {
    let locked = "---\ntitle: Kept\nlocked: true\ntags: [locked-tag]\n---\n";
    let other = locked.replace("locked-tag", "other-tag");
    let (t, k) = open(&[
        ("library/kept.md", locked),
        ("library/also.markdown", &other),
    ]);
    let session = Session::start("claude-code", NOW);
    let op = |tag: &str| AgentOp::RenameTag {
        tag: tag.to_owned(),
        to: "cinema".to_owned(),
    };
    let decision = k.decide(&session, &op("film"), NOW).unwrap();
    assert!(matches!(decision, Decision::Propose(_)), "{decision:?}");
    for tag in ["locked-tag", "other-tag"] {
        let decision = k.decide(&session, &op(tag), NOW).unwrap();
        assert!(
            matches!(decision, Decision::Refuse(_)),
            "{tag}: {decision:?}"
        );
    }
    assert_eq!(read(&t, "library/kept.md"), locked);
}
