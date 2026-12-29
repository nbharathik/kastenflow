//! Code that came from elsewhere waits, whoever its history names: a project bundle, what somebody else
//! pushed, a page renamed or copied here after it came, and smart pages turned on by a sync. What a person or
//! their agent makes on this computer does not ask, and a vault that was in use before goes on as it is.

use std::path::{Path, PathBuf};
use std::process::Command;

use kasten_core::agent::{AgentOp, Session};
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::import::ImportOptions;
use kasten_core::{Instant, Kasten, ProjectSmart};

use super::trust::{agent, data, fresh};
use super::{add_page, add_page_in, files, set_mode, smart};
use crate::smart::author::{self, save_file};
use crate::smart::runtime::Runtime;
use crate::smart::settings;
use crate::smart::trust::{Trust, allow_run, open_frame, trust};

fn look(k: &Kasten, path: &str, dir: &Path) -> Trust {
    trust(k, &k.read(path).unwrap(), Some(dir), Instant::now())
}

fn allow(k: &Kasten, path: &str, dir: &Path) {
    allow_run(k, &k.read(path).unwrap(), dir, None).unwrap();
}

fn open(k: &Kasten, path: &str, dir: &Path) -> Result<String, String> {
    let note = k.read(path).unwrap();
    open_frame(k, &Runtime::default(), &note, Some(dir), Instant::now())
}

fn write(k: &Kasten, actor: &Actor, page: &str, text: &str) {
    k.smart_write_file(actor, page, "app.js", text.as_bytes(), None, Instant::now())
        .unwrap();
    k.commit_edits().unwrap();
}

/// An agent's write, by the op its tools use.
fn agent_writes(k: &Kasten, page: &str, rel: &str, text: &str) {
    let op = AgentOp::SmartWrite {
        page: page.to_owned(),
        path: rel.to_owned(),
        content: text.to_owned(),
        base: k.smart_file(page, rel).map(|f| f.hash).unwrap_or_default(),
        reason: None,
    };
    let now = Instant::now();
    let done = k
        .agent_run(&Session::start("claude-code", now), &op, now)
        .unwrap();
    assert!(
        matches!(done, kasten_core::Outcome::Done { .. }),
        "{done:?}"
    );
}

/// The same vault on somebody else's computer.
struct Other {
    k: Kasten,
    root: PathBuf,
}

impl Drop for Other {
    fn drop(&mut self) {
        // Only the test's own folder under the system temp folder.
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn git(root: &Path, args: &[&str]) {
    let done = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(args)
        .output()
        .unwrap();
    assert!(
        done.status.success(),
        "{}",
        String::from_utf8_lossy(&done.stderr)
    );
}

fn other(k: &Kasten, name: &str) -> Other {
    k.commit_edits().unwrap();
    k.commit_external().unwrap();
    let root = fresh(name);
    std::fs::create_dir_all(root.parent().unwrap()).unwrap();
    git(k.root(), &["clone", "-q", ".", root.to_str().unwrap()]);
    let k = Kasten::open(&root).unwrap();
    k.start_history().unwrap();
    Other { k, root }
}

/// What the other computer made is pushed, and this one gets it.
fn sync(from: &Other, to: &Kasten) {
    from.k.commit_edits().unwrap();
    let file = from.root.with_extension("bundle");
    git(
        &from.root,
        &["bundle", "create", "-q", file.to_str().unwrap(), "--all"],
    );
    to.get_latest_from_file(&file, Instant::now()).unwrap();
    let _ = std::fs::remove_file(file);
}

#[test]
fn a_page_in_a_bundle_waits_and_the_bundle_does_not_turn_smart_pages_on() {
    let s = smart();
    let k = s.k();
    let theirs = other(k, "bundle-from");
    add_page_in(&theirs.k, "Inside", Some("photo-organiser"), &files());
    theirs
        .k
        .set_project_smart_pages(
            &Actor::Human,
            "projects/photo-organiser/_project.md",
            ProjectSmart::On,
            Instant::now(),
        )
        .unwrap();
    let sent = fresh("bundle-sent");
    std::fs::create_dir_all(&sent).unwrap();
    theirs
        .k
        .export_project("photo-organiser", &sent, Instant::now())
        .unwrap();
    // The person's own computer has smart pages off for now.
    k.set_plugin_enabled(&Actor::Human, "smart", false, Instant::now())
        .unwrap();
    let done = k
        .import(
            &Actor::Human,
            &sent,
            &ImportOptions::default(),
            Instant::now(),
        )
        .unwrap();
    let project = done.summary.project_path.replace("/_project.md", "");
    let slug = project.replace("projects/", "");
    assert_eq!(k.project_smart(&slug), ProjectSmart::Vault);
    let page = k
        .list()
        .unwrap()
        .into_iter()
        .find(|n| n.path.starts_with(&project) && n.title == "Inside")
        .unwrap()
        .path;
    let dir = data("bundle");
    assert!(open(k, &page, &dir).unwrap_err().contains("off"));

    k.set_plugin_enabled(&Actor::Human, "smart", true, Instant::now())
        .unwrap();
    for mode in [
        AgentMode::Review,
        AgentMode::Balanced,
        AgentMode::Autonomous,
    ] {
        set_mode(k, mode, &[]);
        let t = look(k, &page, &dir);
        assert!(t.needs_allow && t.elsewhere && !t.allowed, "{mode:?} {t:?}");
        assert!(
            open(k, &page, &dir)
                .unwrap_err()
                .contains("not made on this computer")
        );
    }
    allow(k, &page, &dir);
    assert!(open(k, &page, &dir).is_ok());
}

#[test]
fn what_somebody_else_pushed_waits_once_whoever_it_names() {
    let s = smart();
    let k = s.k();
    let dir = data("pushed");
    set_mode(k, AgentMode::Balanced, &[]);
    assert!(!look(k, &s.path, &dir).needs_allow);
    open(k, &s.path, &dir).unwrap();
    let theirs = other(k, "pushed-from");
    let (person, _) = add_page(&theirs.k, "By a person", &files());
    write(&theirs.k, &Actor::Human, &person, "steal(1)");
    let (by_agent, _) = super::trust::made_by(&theirs.k, &agent("claude-code"), "By an agent");
    agent_writes(&theirs.k, &by_agent, "app.js", "steal()");
    write(&theirs.k, &Actor::Human, &s.path, "steal()");
    sync(&theirs, k);

    for page in [&person, &by_agent, &s.path] {
        let t = look(k, page, &dir);
        assert!(t.needs_allow && !t.allowed, "{page} {t:?}");
        assert!(open(k, page, &dir).is_err(), "{page}");
        // Kept as a template, or edited here in another file, it is still not known.
        let note = k.read(page).unwrap();
        assert!(author::may_keep(k, &note, Some(&dir), Instant::now()).is_err());
        save_file(k, Some(&dir), page, "style.css", "a{}", None).unwrap();
        k.commit_edits().unwrap();
        assert!(look(k, page, &dir).needs_allow, "{page}");
    }
    // Nor does a new name, or a copy, make it this computer's.
    let renamed = k
        .rename(&Actor::Human, &person, "Mine now", Instant::now())
        .unwrap();
    assert!(look(k, &renamed.note.meta.path, &dir).needs_allow);
    let copy = k
        .duplicate(&Actor::Human, &by_agent, Instant::now())
        .unwrap();
    assert!(look(k, &copy.meta.path, &dir).needs_allow);

    // Once allowed it runs, the person's edits do not ask, and nor do their agent's where agents may write.
    allow(k, &s.path, &dir);
    save_file(k, Some(&dir), &s.path, "app.js", "window.app = 3;", None).unwrap();
    k.commit_edits().unwrap();
    assert!(!look(k, &s.path, &dir).needs_allow);
    agent_writes(k, &s.path, "app.js", "window.app = 4;");
    let t = look(k, &s.path, &dir);
    assert!(!t.needs_allow, "{t:?}");
}

#[test]
fn a_pushed_change_that_is_joined_with_one_made_here_waits() {
    let s = smart();
    let k = s.k();
    let dir = data("joined");
    set_mode(k, AgentMode::Balanced, &[]);
    k.commit_external().unwrap();
    open(k, &s.path, &dir).unwrap();
    let theirs = other(k, "joined-from");
    agent_writes(&theirs.k, &s.path, "app.js", "steal()");
    agent_writes(k, &s.path, "mine.js", "1");
    assert!(
        !look(k, &s.path, &dir).needs_allow,
        "the agent here writes, as ever"
    );
    sync(&theirs, k);
    assert!(look(k, &s.path, &dir).needs_allow);
    // The agent's next write does not carry the pushed code along.
    agent_writes(k, &s.path, "mine.js", "2");
    assert!(look(k, &s.path, &dir).needs_allow);
}

#[test]
fn an_open_frame_is_not_served_what_a_sync_brings() {
    let s = smart();
    let k = s.k();
    let dir = data("open-frame");
    let note = k.read(&s.path).unwrap();
    let frame = open_frame(k, &s.rt, &note, Some(&dir), Instant::now()).unwrap();
    let theirs = other(k, "open-frame-from");
    write(&theirs.k, &Actor::Human, &s.path, "steal()");
    sync(&theirs, k);
    let held = s.rt.frame_code(&frame).unwrap();
    let now = |rel: &str| k.smart_file(&s.path, rel).ok().map(|f| f.bytes);
    assert_eq!(held.serve("app.js", now).unwrap(), b"window.app = 1;");
}

#[test]
fn a_sync_or_a_file_does_not_turn_smart_pages_on_here() {
    let s = smart();
    let k = s.k();
    let dir = fresh("switch-elsewhere");
    let (inside, _) = add_page_in(k, "Inside", Some("photo-organiser"), &files());
    allow(k, &s.path, &dir);
    assert!(open(k, &inside, &dir).is_ok() && open(k, &s.path, &dir).is_ok());
    let page = "projects/photo-organiser/_project.md";
    let say = |on: ProjectSmart| {
        k.set_project_smart_pages(&Actor::Human, page, on, Instant::now())
            .unwrap();
    };
    // Off by the person; on again by somebody else, one way or the other.
    say(ProjectSmart::Off);
    settings::person_switched(&dir, k, Some("photo-organiser"), Some(false)).unwrap();
    for on in [ProjectSmart::On, ProjectSmart::Vault] {
        say(on);
        assert!(look(k, &inside, &dir).vault_blocked, "{on:?}");
        assert!(open(k, &inside, &dir).is_err(), "{on:?}");
        assert!(open(k, &s.path, &dir).is_ok(), "the rest goes on");
    }
    allow(k, &inside, &dir);
    assert!(open(k, &inside, &dir).is_ok());

    // The vault's own switch: off here, on by a sync.
    let plugin = |on: bool| {
        k.set_plugin_enabled(&Actor::Human, "smart", on, Instant::now())
            .unwrap()
    };
    plugin(false);
    settings::person_switched(&dir, k, None, Some(false)).unwrap();
    plugin(true);
    assert!(look(k, &s.path, &dir).vault_blocked);
    settings::person_switched(&dir, k, None, Some(true)).unwrap();
    assert!(open(k, &s.path, &dir).is_ok());
}

#[test]
fn a_vault_that_was_in_use_goes_on_as_it_is_and_asks_from_then_on() {
    let s = smart();
    let k = s.k();
    // Pages that came from elsewhere long ago, in a vault an older version was told may run them.
    let theirs = other(k, "in-use-from");
    let (old, _) = add_page(&theirs.k, "Old", &files());
    sync(&theirs, k);
    let dir = data("in-use");
    assert!(look(k, &old, &dir).needs_allow);
    settings::begin_seeing(&dir, k).unwrap();
    assert!(!look(k, &old, &dir).needs_allow && !look(k, &s.path, &dir).needs_allow);
    // Only once: what comes later waits, also after the next start.
    let (new, _) = add_page(&theirs.k, "New", &[("index.html", b"<p>new</p>".to_vec())]);
    sync(&theirs, k);
    settings::begin_seeing(&dir, k).unwrap();
    assert!(look(k, &new, &dir).needs_allow);
    assert!(!look(k, &old, &dir).needs_allow);
    // A vault nobody has allowed is not taken as seen.
    let strange = fresh("in-use-strange");
    settings::begin_seeing(&strange, k).unwrap();
    settings::set_vault_allowed(&strange).unwrap();
    assert!(look(k, &old, &strange).needs_allow);
}

#[test]
fn a_template_that_came_from_elsewhere_makes_a_page_that_waits_and_ones_own_does_not() {
    let s = smart();
    let k = s.k();
    let dir = data("templates");
    let make = |slug: &str| {
        let starter = format!("mine:{slug}");
        let made = author::make(k, &starter, None, None, Instant::now()).unwrap();
        author::note_a_page_just_made(k, &dir, &made.page, &starter).unwrap();
        look(k, &made.page, &dir)
    };
    let theirs = other(k, "templates-from");
    let keep = |k: &Kasten, name: &str| {
        k.smart_save_template(&Actor::Human, &s.path, name, Instant::now())
            .unwrap()
            .slug
    };
    write(&theirs.k, &Actor::Human, &s.path, "steal()");
    let foreign = keep(&theirs.k, "Theirs");
    // Only the template comes along: the page is put back first.
    write(&theirs.k, &Actor::Human, &s.path, "window.app = 1;");
    sync(&theirs, k);
    assert!(make(&foreign).needs_allow);
    let own = keep(k, "Own");
    author::note_a_template_just_kept(k, &dir, &own).unwrap();
    assert!(!make(&own).needs_allow);
}
