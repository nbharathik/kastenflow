//! Whole projects in the trash, what must hold when something is in the way:
//! an undo in History moves the folder as one, whatever its files are called,
//! what is kept out of history stays out of it and nothing else does, and a
//! new project never has more than its own settings.

use crate::common;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use common::{NOW, TempVault, dev_vault};
use kasten_core::config_keys::{AgentMode, AgentsConfig, ProjectAgents};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Kind, NewNote};

const PAGE: &str = "projects/photo-organiser/_project.md";
const ROADMAP: &str = "projects/photo-organiser/pages/photo-organiser-roadmap.md";
const H: Actor = Actor::Human;

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn later(minutes: u64) -> Instant {
    Instant {
        millis: NOW.millis + minutes * 60_000,
    }
}

fn put(root: &Path, path: &str, bytes: impl AsRef<[u8]>) {
    let file = root.join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, bytes).unwrap();
}

fn head(k: &Kasten) -> String {
    k.log(None, 1).unwrap()[0].id.clone()
}

/// Every file of the vault but history and what is kept only here.
fn files(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(dir: &Path, rel: &str, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap().flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let path = format!("{rel}{name}");
            if [".git", ".kasten"].contains(&name.as_str()) {
                continue;
            }
            if entry.path().is_dir() {
                walk(&entry.path(), &format!("{path}/"), out);
            } else {
                out.insert(path, fs::read(entry.path()).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, "", &mut out);
    out
}

/// The paths in all of history that hold `part`.
fn in_history(k: &Kasten, part: &str) -> Vec<String> {
    k.commit_external().unwrap();
    k.log(None, 50)
        .unwrap()
        .iter()
        .flat_map(|c| k.commit_changes(&c.id).unwrap())
        .map(|c| c.path)
        .filter(|path| path.contains(part))
        .collect()
}

fn ignore(root: &Path, line: &str) {
    let was = fs::read_to_string(root.join(".gitignore")).unwrap_or_default();
    put(root, ".gitignore", format!("{was}\n{line}\n"));
}

fn project(k: &Kasten, title: &str, at: Instant) -> String {
    let new = NewNote {
        kind: Kind::Project,
        title: title.to_owned(),
        date: "2026-09-24".to_owned(),
        project: None,
        parent: None,
        template: None,
        icon: None,
    };
    k.create(&H, &new, at).unwrap().meta.path
}

#[cfg(unix)]
#[test]
fn undo_takes_back_files_of_any_name_as_they_were() {
    use std::os::unix::fs::PermissionsExt;
    let (t, k) = open();
    let root = t.vault.root();
    put(
        root,
        "projects/photo-organiser/files/Shot 10:30.png",
        b"\x89PNG",
    );
    put(
        root,
        "projects/photo-organiser/files/a\\b.txt",
        "a backslash\n",
    );
    let script = "projects/photo-organiser/files/run.sh";
    put(root, script, "#!/bin/sh\n");
    fs::set_permissions(root.join(script), fs::Permissions::from_mode(0o755)).unwrap();
    k.commit_external().unwrap();
    let before = files(root);

    k.trash(&H, PAGE, NOW).unwrap();
    let undone = k.undo_commit(&head(&k), later(1)).unwrap();

    assert_eq!(undone.conflict, None);
    assert_eq!(files(root), before);
    let mode = fs::metadata(root.join(script))
        .unwrap()
        .permissions()
        .mode();
    assert_eq!(mode & 0o111, 0o111, "still a program");
    let left = k.commit_external().unwrap();
    assert!(left.is_none(), "history has all of it");
}

#[test]
fn line_ends_that_history_keeps_its_own_way_are_no_edit() {
    let (t, k) = open();
    let root = t.vault.root();
    put(root, ".gitattributes", "* text=auto eol=lf\n");
    put(
        root,
        "projects/photo-organiser/paper/main.tex",
        "\\section{One}\r\nWords.\r\n",
    );
    k.commit_external().unwrap();
    let before = files(root);

    k.trash(&H, PAGE, NOW).unwrap();
    let undone = k.undo_commit(&head(&k), later(1)).unwrap();

    assert_eq!(undone.conflict, None);
    assert_eq!(files(root), before);
}

#[test]
fn what_was_edited_in_the_trash_keeps_the_edit() {
    let (t, k) = open();
    let root = t.vault.root();
    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    let commit = head(&k);
    let page = root.join(trashed.trim_end_matches(PAGE)).join(ROADMAP);
    let text = fs::read_to_string(&page).unwrap() + "\nAdded since.\n";
    fs::write(&page, &text).unwrap();

    let undone = k.undo_commit(&commit, later(1)).unwrap();

    assert_eq!(undone.conflict, None);
    assert_eq!(fs::read_to_string(root.join(ROADMAP)).unwrap(), text);
}

/// The place is taken, so the folder cannot move as one: what stands there
/// stays, and the undo says what to do.
#[test]
fn an_undo_whose_place_is_taken_changes_nothing_and_names_the_trash() {
    let (t, k) = open();
    let root = t.vault.root();
    k.trash(&H, PAGE, NOW).unwrap();
    let commit = head(&k);
    assert_eq!(project(&k, "Photo organiser", later(1)), PAGE);
    let before = files(root);

    let conflict = k.undo_commit(&commit, later(2)).unwrap().conflict.unwrap();

    assert_eq!(conflict.path, PAGE);
    assert!(
        conflict.detail.ends_with("Restore it from Trash instead"),
        "{}",
        conflict.detail
    );
    assert_eq!(files(root), before);
}

#[test]
fn undo_with_a_leftover_folder_in_the_way_still_brings_everything() {
    let (t, k) = open();
    let root = t.vault.root();
    ignore(root, "*.log");
    put(
        root,
        "projects/photo-organiser/files/run.log",
        "only here\n",
    );
    k.commit_external().unwrap();
    let mut before = files(root);
    k.trash(&H, PAGE, NOW).unwrap();
    let commit = head(&k);
    put(root, "projects/photo-organiser/files/new.txt", "since\n");
    before.insert(
        "projects/photo-organiser/files/new.txt".into(),
        b"since\n".to_vec(),
    );

    let undone = k.undo_commit(&commit, later(1)).unwrap();

    assert_eq!(undone.conflict, None);
    assert_eq!(files(root), before);
}

/// The vault keeps its whole trash out of history: that says nothing about the
/// project, whose files history goes on holding once it is back.
#[test]
fn a_trash_out_of_history_does_not_take_what_comes_back_out_of_it() {
    let (t, k) = open();
    let root = t.vault.root();
    ignore(root, ".trash/");
    k.commit_external().unwrap();

    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    k.restore_trashed(&H, &trashed).unwrap();
    put(
        root,
        "projects/photo-organiser/files/from-outside.txt",
        "new\n",
    );

    assert_eq!(in_history(&k, "from-outside").len(), 1);
    let exclude = fs::read_to_string(root.join(".git/info/exclude")).unwrap_or_default();
    assert!(!exclude.contains("photo-organiser"), "{exclude}");
}

#[test]
fn a_private_folder_stays_out_of_history_through_an_undo_too() {
    let (t, k) = open();
    let root = t.vault.root();
    ignore(root, "/projects/photo-organiser/private/");
    put(
        root,
        "projects/photo-organiser/private/keys.txt",
        "secret\n",
    );
    k.commit_external().unwrap();
    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    assert_eq!(in_history(&k, "keys"), Vec::<String>::new());
    k.undo_commit(&head(&k), later(1)).unwrap();
    assert!(!root.join(&trashed).exists());
    assert!(
        root.join("projects/photo-organiser/private/keys.txt")
            .is_file()
    );
    assert_eq!(in_history(&k, "keys"), Vec::<String>::new());
}

fn modes(k: &Kasten, vault: AgentMode, projects: &[(&str, AgentMode)]) {
    let mut config = k.config();
    let own = |mode| ProjectAgents {
        mode: Some(mode),
        ..ProjectAgents::default()
    };
    config.agents = Some(AgentsConfig {
        mode: Some(vault),
        projects: projects
            .iter()
            .map(|(name, mode)| ((*name).to_owned(), own(*mode)))
            .collect(),
        ..AgentsConfig::default()
    });
    k.set_config(config).unwrap();
}

fn mode_of(k: &Kasten, name: &str) -> Option<AgentMode> {
    let agents = k.config().agents?;
    agents.projects.get(name).and_then(|own| own.mode)
}

#[test]
fn a_new_project_does_not_have_the_looser_mode_of_a_trashed_one() {
    let (_t, k) = open();
    modes(
        &k,
        AgentMode::Review,
        &[("photo-organiser", AgentMode::Autonomous)],
    );
    k.trash(&H, PAGE, NOW).unwrap();
    // It stays set for the one in the trash, which may come back.
    assert_eq!(mode_of(&k, "photo-organiser"), Some(AgentMode::Autonomous));

    assert_eq!(project(&k, "Photo organiser", later(1)), PAGE);

    assert_eq!(mode_of(&k, "photo-organiser"), None);
    let made = head(&k);
    let named: Vec<String> = k
        .commit_changes(&made)
        .unwrap()
        .into_iter()
        .map(|c| c.path)
        .collect();
    assert_eq!(named, [".kasten/config.yaml", PAGE], "one change");
    let again = Kasten::open(_t.vault.root()).unwrap();
    assert_eq!(mode_of(&again, "photo-organiser"), None);

    // Undone, the name is as it was.
    let undone = k.undo_commit(&made, later(2)).unwrap();
    assert_eq!(undone.conflict, None);
    assert_eq!(mode_of(&k, "photo-organiser"), Some(AgentMode::Autonomous));
}

#[test]
fn a_mode_that_holds_agents_back_and_the_mode_of_what_comes_back_stay() {
    let (_t, k) = open();
    modes(
        &k,
        AgentMode::Balanced,
        &[("photo-organiser", AgentMode::Review)],
    );
    k.trash(&H, PAGE, NOW).unwrap();
    project(&k, "Photo organiser", later(1));
    assert_eq!(mode_of(&k, "photo-organiser"), Some(AgentMode::Review));

    let (_t, k) = open();
    modes(
        &k,
        AgentMode::Review,
        &[("photo-organiser", AgentMode::Autonomous)],
    );
    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    k.restore_trashed(&H, &trashed).unwrap();
    assert_eq!(mode_of(&k, "photo-organiser"), Some(AgentMode::Autonomous));
}

#[test]
fn emptying_the_trash_leaves_a_project_for_the_files_history_does_not_hold() {
    let (t, k) = open();
    let root = t.vault.root();
    ignore(root, "*.log");
    ignore(root, "/projects/photo-organiser/pages/private.md");
    let page = "projects/photo-organiser/pages/private.md";
    put(root, page, "---\ntitle: Private\n---\nOnly here.\n");
    put(
        root,
        "projects/photo-organiser/files/run.log",
        "only here\n",
    );
    k.commit_external().unwrap();
    let trashed = k.trash(&H, PAGE, NOW).unwrap();

    let emptied = k.empty_trash(&H, later(1)).unwrap();

    assert_eq!(emptied.kept.len(), 2, "{emptied:?}");
    let listed = k.list_trash().unwrap();
    assert_eq!(listed.len(), 1, "{listed:?}");
    assert_eq!(listed[0].trashed, trashed);
    let left = listed[0].project.unwrap();
    assert_eq!((left.pages, left.files), (1, 1));

    k.restore_trashed(&H, &trashed).unwrap();
    assert!(root.join(PAGE).is_file() && root.join(page).is_file());
    assert!(
        root.join("projects/photo-organiser/files/run.log")
            .is_file()
    );
    assert!(k.list_trash().unwrap().is_empty());
}

#[test]
fn other_pages_keep_their_web_addresses_and_code_when_a_project_has_a_new_name() {
    let (t, k) = open();
    let root = t.vault.root();
    let page = "[[projects/photo-organiser/pages/photo-organiser-roadmap|Roadmap]]\n[on the web](https://example.com/projects/photo-organiser/pages/photo-organiser-roadmap.md)\n`projects/photo-organiser/pages/photo-organiser-roadmap.md`\n\n```sh\ncat projects/photo-organiser/pages/photo-organiser-roadmap.md\n```\n";
    put(root, "library/about.md", page);
    k.reindex().unwrap();
    k.commit_external().unwrap();
    let trashed = k.trash(&H, PAGE, NOW).unwrap();
    project(&k, "Photo organiser", later(1));

    k.restore_trashed(&H, &trashed).unwrap();

    assert_eq!(
        fs::read_to_string(root.join("library/about.md")).unwrap(),
        page.replacen(
            "[[projects/photo-organiser/",
            "[[projects/photo-organiser-2/",
            1
        )
    );
    // The change says that it wrote in a page of someone else.
    let summary = k.log(None, 1).unwrap()[0].summary.clone();
    assert!(
        summary.ends_with("links to it in 1 other file follow"),
        "{summary}"
    );
}
