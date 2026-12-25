//! A project goes to the trash whole and comes back whole: its folder with
//! every page, board, deck, diagram and file in it, whatever kind it is, and
//! the pages filed elsewhere that belong under it. Nothing is ever left
//! behind in a folder with no project page, where the app would not show it.

use crate::common;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use common::{NOW, TempVault, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Kind, NewNote};

const PAGE: &str = "projects/toolbim/_project.md";
const PLAN: &str = "projects/toolbim/pages/plan.md";
const BOARD: &str = "projects/toolbim/boards/map.canvas";
const DECK: &str = "projects/toolbim/decks/talk.deck";
const OUTSIDE: &str = "library/site-notes.md";
const H: Actor = Actor::Human;

fn later(minutes: u64) -> Instant {
    Instant {
        millis: NOW.millis + minutes * 60_000,
    }
}

fn note(id: &str, title: &str, kind: &str, parent: Option<&str>, body: &str) -> String {
    let parent = parent.map_or(String::new(), |p| format!("parent: {p}\n"));
    format!(
        "---\nid: {id}\ntype: {kind}\ntitle: {title}\n{parent}x-mine: kept as written\n---\n{body}\n"
    )
}

fn put(root: &Path, path: &str, bytes: impl AsRef<[u8]>) {
    let file = root.join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, bytes).unwrap();
}

/// A project with one of everything a project folder can hold, a page in the
/// library that is a sub-page of one of its pages, and a note that links in.
fn write_project(root: &Path) {
    let project = "01J8PR0JECT00000000000000A";
    let plan = "01J8P1AN0000000000000000AA";
    put(
        root,
        PAGE,
        note(project, "ToolBIM", "project", None, "The project."),
    );
    put(
        root,
        PLAN,
        note(
            plan,
            "Plan",
            "page",
            Some(project),
            "See [[projects/toolbim/pages/loose|Loose]] and ![[flow.drawio]].\r\nTwo line endings.",
        ),
    );
    put(
        root,
        "projects/toolbim/pages/plan.comments.json",
        "{\"comments\": []}\n",
    );
    put(
        root,
        "projects/toolbim/pages/loose.md",
        "No header at all, only text.\n",
    );
    put(
        root,
        "projects/toolbim/pages/app.md",
        note(
            "01J8APP00000000000000000AA",
            "App",
            "page",
            None,
            "A smart page.",
        ),
    );
    put(
        root,
        "projects/toolbim/pages/app.smart/index.html",
        "<p>hi</p>",
    );
    put(root, "projects/toolbim/pages/app.smart/data/x.json", "{}");
    put(
        root,
        "projects/toolbim/cards/idea.md",
        note(
            "01J8CARD0000000000000000AA",
            "Idea",
            "card",
            None,
            "A card.",
        ),
    );
    put(
        root,
        "projects/toolbim/journal/2026/2026-09-20.md",
        "A day of the project.\n",
    );
    put(
        root,
        BOARD,
        r#"{"nodes":[{"id":"a","type":"file","file":"projects/toolbim/pages/plan.md","x":0,"y":0,"width":200,"height":100},{"id":"b","type":"file","file":"projects/toolbim/cards/idea.md","x":0,"y":200,"width":200,"height":100}],"edges":[]}"#,
    );
    put(
        root,
        DECK,
        r#"{"version": 1, "title": "Talk", "slides": []}"#,
    );
    put(
        root,
        "projects/toolbim/decks/talk.scripts/results.js",
        "// draw\n",
    );
    put(
        root,
        "projects/toolbim/diagrams/flow.drawio",
        "<mxfile></mxfile>",
    );
    put(
        root,
        "projects/toolbim/diagrams/flow.drawio.svg",
        "<svg></svg>",
    );
    let every_byte: Vec<u8> = (0..=255).collect();
    put(root, "projects/toolbim/files/raw.bin", every_byte);
    put(root, "projects/toolbim/files/deep/er/notes.txt", "deep\n");
    put(
        root,
        OUTSIDE,
        note(
            "01J8S1TE0000000000000000AA",
            "Site notes",
            "page",
            Some(plan),
            "Filed in the library.",
        ),
    );
    put(
        root,
        "library/site-notes.comments.json",
        "{\"comments\": []}\n",
    );
}

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    write_project(t.vault.root());
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

/// Every file outside the vault's own folders, by path, with its bytes.
fn snapshot(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(dir: &Path, rel: &str, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let entry = entry.unwrap();
            let name = entry.file_name().to_string_lossy().into_owned();
            if rel.is_empty() && name.starts_with('.') {
                continue;
            }
            let path = if rel.is_empty() {
                name
            } else {
                format!("{rel}/{name}")
            };
            if entry.file_type().unwrap().is_dir() {
                walk(&entry.path(), &path, out);
            } else {
                out.insert(path, fs::read(entry.path()).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, "", &mut out);
    out
}

/// Not `assert_eq!` on the bytes: a failure names the files, not every byte.
fn assert_same(now: &BTreeMap<String, Vec<u8>>, before: &BTreeMap<String, Vec<u8>>) {
    let names = |a: &BTreeMap<String, Vec<u8>>, b: &BTreeMap<String, Vec<u8>>| {
        a.iter()
            .filter(|(path, bytes)| b.get(*path) != Some(bytes))
            .map(|(path, _)| path.clone())
            .collect::<Vec<_>>()
    };
    assert_eq!(
        names(before, now),
        Vec::<String>::new(),
        "missing or changed"
    );
    assert_eq!(names(now, before), Vec::<String>::new(), "new or changed");
}

/// What a check of the vault finds wrong, in words.
fn problems(k: &Kasten) -> Vec<String> {
    let found = k.verify().unwrap().problems;
    found.iter().map(|p| format!("{p:?}")).collect()
}

fn head(k: &Kasten) -> (String, String) {
    let log = k.log(None, 1).unwrap();
    (log[0].id.clone(), log[0].summary.clone())
}

#[test]
fn a_project_goes_whole_in_one_change_and_comes_back_byte_for_byte() {
    let (t, k) = open();
    let root = t.vault.root();
    let before = snapshot(root);
    let sound = problems(&k);
    let was = head(&k).0;

    let trashed = k.trash(&H, PAGE, NOW).unwrap();

    assert_eq!(trashed, format!(".trash/20260924T080000Z/{PAGE}"));
    assert!(
        !root.join("projects/toolbim").exists(),
        "nothing stays behind"
    );
    assert!(!root.join(OUTSIDE).exists(), "its sub-page goes along");
    assert!(root.join("projects/photo-organiser/_project.md").is_file());
    let stamp = root.join(".trash/20260924T080000Z");
    for (path, bytes) in &before {
        if path.starts_with("projects/toolbim/") || path.starts_with("library/site-notes") {
            assert!(
                fs::read(stamp.join(path)).is_ok_and(|b| b == *bytes),
                "{path}"
            );
        }
    }
    // One change in history, holding both ends of every file.
    assert_eq!(k.log(None, 2).unwrap()[1].id, was);
    let changed: Vec<String> = k
        .commit_changes(&head(&k).0)
        .unwrap()
        .into_iter()
        .map(|c| c.path)
        .collect();
    assert_eq!(changed.len(), 2 * 18, "{changed:?}");
    assert!(
        k.list()
            .unwrap()
            .iter()
            .all(|n| !n.path.contains("toolbim"))
    );
    // One row, not one for each board and deck.
    let listed = k.list_trash().unwrap();
    assert_eq!(listed.len(), 1, "{listed:?}");
    assert_eq!(
        (listed[0].title.as_str(), listed[0].original.as_str()),
        ("ToolBIM", PAGE)
    );

    let back = k.restore_trashed(&H, &trashed).unwrap();

    assert_eq!(back.meta.path, PAGE);
    assert_same(&snapshot(root), &before);
    assert!(k.list_trash().unwrap().is_empty());
    assert!(!stamp.exists());
    assert!(k.list().unwrap().iter().any(|n| n.path == PLAN));
    assert_eq!(problems(&k), sound);
}

#[test]
fn archiving_a_project_and_bringing_it_back_touches_nothing_but_its_page() {
    let (t, k) = open();
    let root = t.vault.root();
    let before = snapshot(root);
    let set = |value: serde_json::Value, at: Instant| {
        let props = serde_json::Map::from_iter([("archived".to_owned(), value)]);
        k.update_props(&H, PAGE, &props, at).unwrap()
    };

    assert!(set(true.into(), NOW).text.contains("archived: true"));
    let mut away = snapshot(root);
    assert!(k.list().unwrap().iter().any(|n| n.path == PLAN));
    set(serde_json::Value::Null, later(1));
    let mut back = snapshot(root);

    // The page says when it last changed; all else of it is as it was.
    let undated = |bytes: &[u8]| {
        let text = String::from_utf8(bytes.to_vec()).unwrap();
        text.split_inclusive('\n')
            .filter(|line| !line.starts_with("updated:"))
            .collect::<String>()
    };
    assert_eq!(undated(&back[PAGE]), undated(&before[PAGE]));
    for now in [&mut away, &mut back] {
        now.insert(PAGE.to_owned(), before[PAGE].clone());
        assert_same(now, &before);
    }
}

#[test]
fn undo_in_history_brings_back_what_history_never_held() {
    let (t, k) = open();
    let root = t.vault.root();
    let ignore = fs::read_to_string(root.join(".gitignore")).unwrap();
    put(root, ".gitignore", format!("{ignore}*.log\n"));
    put(root, "projects/toolbim/files/run.log", "not in history\n");
    put(root, "projects/toolbim/node.log/deep.txt", "nor is this\n");
    k.commit_external().unwrap();
    let before = snapshot(root);

    k.trash(&H, PAGE, NOW).unwrap();
    let (commit, _) = head(&k);
    let named: Vec<String> = k
        .commit_changes(&commit)
        .unwrap()
        .into_iter()
        .map(|c| c.path)
        .collect();
    assert!(named.iter().all(|p| !p.contains(".log")), "{named:?}");
    let undone = k.undo_commit(&commit, later(1)).unwrap();

    assert_eq!(undone.conflict, None);
    assert_same(&snapshot(root), &before);
    assert!(!root.join(".trash/20260924T080000Z").exists());
}

/// What an earlier version left: it took the project's page and the pages
/// under it, and every other file of the folder stayed where it was.
#[test]
fn a_folder_left_without_its_project_takes_it_back_and_loses_nothing() {
    let (t, _) = open();
    let root = t.vault.root();
    let whole = snapshot(root);
    let stamp = root.join(".trash/20260901T080000Z");
    for path in [PAGE, PLAN, "projects/toolbim/pages/plan.comments.json"] {
        fs::create_dir_all(stamp.join(path).parent().unwrap()).unwrap();
        fs::rename(root.join(path), stamp.join(path)).unwrap();
    }
    // Something else took the place of one of its pages meanwhile.
    put(root, PLAN, "A new plan, written since.\n");
    let k = Kasten::open(root).unwrap();
    k.commit_external().unwrap();
    assert_eq!(k.list_trash().unwrap().len(), 1);

    k.restore_trashed(&H, &format!(".trash/20260901T080000Z/{PAGE}"))
        .unwrap();

    let now = snapshot(root);
    assert_eq!(
        now[PLAN], b"A new plan, written since.\n",
        "nothing is replaced"
    );
    assert_eq!(now["projects/toolbim/pages/plan-2.md"], whole[PLAN]);
    assert_eq!(
        now["projects/toolbim/pages/plan-2.comments.json"],
        whole["projects/toolbim/pages/plan.comments.json"],
        "a page's comments follow it to its new name"
    );
    for (path, bytes) in &whole {
        if path != PLAN && path != "projects/toolbim/pages/plan.comments.json" {
            assert!(now.get(path) == Some(bytes), "{path}");
        }
    }
    assert!(k.list_trash().unwrap().is_empty());
}

#[test]
fn beside_another_project_of_the_same_name_it_takes_a_free_folder_and_its_references_follow() {
    let (t, k) = open();
    let root = t.vault.root();
    let whole = snapshot(root);
    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    // Another project is given the name, with a page of the same name in it.
    let project = |title: &str, kind: Kind, project: Option<&str>| NewNote {
        kind,
        title: title.to_owned(),
        date: "2026-09-24".to_owned(),
        project: project.map(str::to_owned),
        parent: None,
        template: None,
        icon: None,
    };
    let other = k
        .create(&H, &project("ToolBIM", Kind::Project, None), later(1))
        .unwrap();
    assert_eq!(other.meta.path, PAGE);
    k.create(&H, &project("Plan", Kind::Page, Some("toolbim")), later(1))
        .unwrap();
    // A board elsewhere with a card for a page only the first project had, and one for a page both have.
    let library = "library/overview.canvas";
    put(
        root,
        library,
        r#"{"nodes":[{"id":"a","type":"file","file":"projects/toolbim/cards/idea.md","x":0,"y":0,"width":200,"height":100},{"id":"b","type":"file","file":"projects/toolbim/pages/plan.md","x":0,"y":200,"width":200,"height":100}],"edges":[]}"#,
    );
    put(
        root,
        "library/links.md",
        "[[projects/toolbim/cards/idea|Idea]] and [[projects/toolbim/pages/plan|Plan]]\n",
    );
    k.reindex().unwrap();
    k.commit_external().unwrap();
    let theirs: BTreeMap<_, _> = snapshot(root);

    let back = k.restore_trashed(&H, &trashed).unwrap();

    assert_eq!(back.meta.path, "projects/toolbim-2/_project.md");
    let now = snapshot(root);
    for (path, bytes) in theirs
        .iter()
        .filter(|(p, _)| p.starts_with("projects/toolbim/"))
    {
        assert!(
            now.get(path) == Some(bytes),
            "the other project is as it was: {path}"
        );
    }
    let text = |path: &str| String::from_utf8(now[path].clone()).unwrap();
    // In what came back, every path follows; every other byte is as it was.
    let follow = |path: &str| {
        String::from_utf8(whole[path].clone())
            .unwrap()
            .replace("projects/toolbim/", "projects/toolbim-2/")
    };
    assert_eq!(text("projects/toolbim-2/pages/plan.md"), follow(PLAN));
    assert_eq!(text("projects/toolbim-2/boards/map.canvas"), follow(BOARD));
    assert_eq!(
        now["projects/toolbim-2/files/raw.bin"],
        whole["projects/toolbim/files/raw.bin"]
    );
    assert_eq!(now[OUTSIDE], whole[OUTSIDE]);
    // Elsewhere, what pointed at a file that is only in the project that came back follows it,
    // and what could mean the other project's file is left as written.
    let board = text(library);
    assert!(
        board.contains("projects/toolbim-2/cards/idea.md"),
        "{board}"
    );
    assert!(board.contains("projects/toolbim/pages/plan.md"), "{board}");
    assert_eq!(
        text("library/links.md"),
        "[[projects/toolbim-2/cards/idea|Idea]] and [[projects/toolbim/pages/plan|Plan]]\n"
    );

    // One undo takes all of it back.
    let undone = k.undo_commit(&head(&k).0, later(2)).unwrap();
    assert_eq!(undone.conflict, None);
    assert_same(&snapshot(root), &theirs);
    assert_eq!(k.list_trash().unwrap().len(), 1);
}

/// A move that fails after the folder went puts the folder back. The failure is
/// a page whose path fits where it is, and is too long for the system in the trash.
#[cfg(unix)]
#[test]
fn a_trashing_that_fails_part_way_leaves_everything_where_it_was() {
    let (t, k) = open();
    let root = t.vault.root();
    let most = if cfg!(target_os = "macos") {
        1024
    } else {
        4096
    };
    // Folder after folder, until the trash's own folder name would be too much.
    let mut dir = "library".to_owned();
    while root.as_os_str().len() + dir.len() + 230 < most {
        dir = format!("{dir}/{}", "d".repeat(200));
    }
    let spare = most - 8 - (root.as_os_str().len() + dir.len() + 2);
    let far = format!("{dir}/{}.md", "n".repeat(spare.clamp(1, 200)));
    put(
        root,
        &far,
        note(
            "01J8FAR00000000000000000AA",
            "Far",
            "page",
            Some("01J8PR0JECT00000000000000A"),
            "Far down.",
        ),
    );
    k.reindex().unwrap();
    k.commit_external().unwrap();
    let before = snapshot(root);
    let was = head(&k);

    k.trash(&H, PAGE, NOW).unwrap_err();

    assert_same(&snapshot(root), &before);
    assert_eq!(head(&k), was, "no history for what did not happen");
    assert!(k.list_trash().unwrap().is_empty());
    assert!(k.list().unwrap().iter().any(|n| n.path == PLAN));
}

#[test]
fn a_restore_that_fails_part_way_leaves_the_project_in_the_trash() {
    let (t, k) = open();
    let root = t.vault.root();
    put(
        root,
        "notes/site/far.md",
        note(
            "01J8FAR00000000000000000AA",
            "Far",
            "page",
            Some("01J8PR0JECT00000000000000A"),
            "Elsewhere.",
        ),
    );
    k.reindex().unwrap();
    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    // A file stands where the sub-page's folder was, so it cannot go back.
    let _ = fs::remove_dir(root.join("notes/site"));
    let _ = fs::remove_dir(root.join("notes"));
    put(root, "notes", "a file\n");
    let before = snapshot(root);

    k.restore_trashed(&H, &trashed).unwrap_err();

    assert_same(&snapshot(root), &before);
    assert_eq!(k.list_trash().unwrap().len(), 1);
    assert!(root.join(&trashed).is_file());
}
