//! A program ended in the middle of a change, played by a thread that stops:
//! the notes stay as the end left them, and the next to come puts the files
//! back. That real processes ended by force leave nothing half made is in
//! tests/core/cut_short.rs.

use super::*;
use crate::rollback::Rollback;
use crate::time::Instant;

struct Dir(PathBuf);

impl Dir {
    fn new(name: &str) -> Dir {
        let temp = crate::local_paths::resolve_root(&std::env::temp_dir()).unwrap();
        let id = crate::ulid_at(Instant::now().millis);
        let dir = temp.join(format!("kasten-underway-{name}-{id}"));
        fs::create_dir_all(&dir).unwrap();
        Dir(dir)
    }

    fn at(&self, path: &str) -> PathBuf {
        self.0.join(path)
    }

    fn write(&self, path: &str, text: &str) {
        fs::create_dir_all(self.at(path).parent().unwrap()).unwrap();
        fs::write(self.at(path), text).unwrap();
    }

    fn read(&self, path: &str) -> String {
        fs::read_to_string(self.at(path)).unwrap_or_else(|_| "(none)".to_owned())
    }

    /// Runs `change` as an agent's, and ends it there: nothing after it runs.
    fn cut_short(&self, change: impl FnOnce()) {
        let underway = Underway::start(&self.0, None).expect("no change is under way");
        change();
        CHANGE.with(|c| c.borrow_mut().take());
        std::mem::forget(underway);
    }

    fn left_over(&self) -> usize {
        fs::read_dir(self.at(FOLDER)).map_or(0, Iterator::count)
    }
}

impl Drop for Dir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_change_cut_short_is_put_back_step_by_step() {
    let t = Dir::new("steps");
    t.write("a.md", "before");
    t.write("moving.md", "moving");
    t.write("talk/pages/one.md", "one");
    t.write("gone.md", "gone");
    t.cut_short(|| {
        write_atomic(&t.at("a.md"), b"first").unwrap();
        write_atomic(&t.at("a.md"), b"second").unwrap();
        create_atomic(&t.at("new/deep/made.md"), b"made").unwrap();
        let mut done = Rollback::default();
        done.rename(&t.at("moving.md"), &t.at("away/moved.md"))
            .unwrap();
        write_atomic(&t.at("away/moved.md"), b"changed after the move").unwrap();
        done.rename(&t.at("talk"), &t.at("away/talk")).unwrap();
        removing(&t.at("gone.md")).unwrap();
        fs::remove_file(t.at("gone.md")).unwrap();
    });
    assert_eq!(t.read("a.md"), "second");
    assert!(is_noted(&t.0));

    let touched = put_back(&t.0);
    assert_eq!(t.read("a.md"), "before");
    assert_eq!(t.read("moving.md"), "moving");
    assert_eq!(t.read("talk/pages/one.md"), "one");
    assert_eq!(t.read("gone.md"), "gone");
    assert!(!t.at("new").exists() && !t.at("away").exists());
    for path in ["a.md", "gone.md", "moving.md", "away/talk/pages/one.md"] {
        assert!(touched.contains(&path.to_owned()), "{path}: {touched:?}");
    }
    assert!(!is_noted(&t.0) && t.left_over() == 0);
    assert!(put_back(&t.0).is_empty(), "and only once");
}

/// The end can also come while a failed change is being put back, or between
/// the note of a step and the step.
#[test]
fn putting_back_goes_on_from_wherever_the_end_came() {
    let t = Dir::new("anywhere");
    t.write("a.md", "before");
    t.write("b.md", "before");
    t.cut_short(|| {
        write_atomic(&t.at("a.md"), b"first").unwrap();
        write_atomic(&t.at("a.md"), b"second").unwrap();
        // Noted, and never written.
        writing(&t.at("b.md"), b"never written").unwrap();
        writing(&t.at("c.md"), b"never made").unwrap();
        // The change had begun to put itself back.
        CHANGE.with(|c| c.borrow_mut().take());
        write_atomic(&t.at("a.md"), b"before").unwrap();
    });
    // The note of the last step may be cut short too.
    let steps = t.at(FOLDER).join(STEPS);
    let mut text = fs::read_to_string(&steps).unwrap();
    text.push_str("{\"do\":\"write\",\"pa");
    fs::write(&steps, text).unwrap();

    put_back(&t.0);
    assert_eq!(
        (t.read("a.md"), t.read("b.md")),
        ("before".into(), "before".into())
    );
    assert!(!t.at("c.md").exists());
    assert_eq!(t.left_over(), 0);
}

/// An op that failed put its own steps back, whole or in part, before the end
/// came: those steps are not taken back a second time.
#[test]
fn what_an_op_put_back_by_itself_stays_put_back() {
    let t = Dir::new("rolled");
    t.write("a.md", "a");
    t.write("b.md", "b");
    t.cut_short(|| {
        write_atomic(&t.at("a.md"), b"an earlier change").unwrap();
        let mut done = Rollback::default();
        done.rename(&t.at("b.md"), &t.at("new/c.md")).unwrap();
        done.write(&t.at("new/c.md"), b"renamed", Some(b"b".to_vec()))
            .unwrap();
        done.write(
            &t.at("a.md"),
            b"linked",
            Some(b"an earlier change".to_vec()),
        )
        .unwrap();
        done.put_back();
        assert_eq!(t.read("a.md"), "an earlier change");
    });
    put_back(&t.0);
    assert_eq!((t.read("a.md"), t.read("b.md")), ("a".into(), "b".into()));
    assert!(!t.at("new").exists());
}

#[test]
fn what_somebody_wrote_since_stays() {
    let t = Dir::new("since");
    t.write("a.md", "before");
    t.cut_short(|| {
        write_atomic(&t.at("a.md"), b"the agent's").unwrap();
        create_atomic(&t.at("new/b.md"), b"the agent's").unwrap();
    });
    t.write("a.md", "typed in another editor");
    t.write("new/b.md", "typed in another editor");
    assert!(put_back(&t.0).is_empty());
    assert_eq!(t.read("a.md"), "typed in another editor");
    assert_eq!(t.read("new/b.md"), "typed in another editor");
    assert_eq!(t.left_over(), 0);
}

#[test]
fn a_change_that_is_done_leaves_nothing_and_a_persons_is_not_noted() {
    let t = Dir::new("done");
    t.write("a.md", "before");
    write_atomic(&t.at("a.md"), b"a person's").unwrap();
    assert!(!t.at(FOLDER).exists());
    let underway = Underway::start(&t.0, None).unwrap();
    assert!(Underway::start(&t.0, None).is_none(), "one at a time");
    write_atomic(&t.at("a.md"), b"the agent's").unwrap();
    // Kasten's own cache is not part of the change.
    write_atomic(&t.at(".kasten/cache/x.json"), b"{}").unwrap();
    assert!(is_noted(&t.0));
    drop(underway);
    assert_eq!(
        (t.read("a.md"), t.left_over()),
        ("the agent's".to_owned(), 0)
    );
}

/// The end can come after the commit too, before the notes are gone: the change
/// is made then, and stays.
#[test]
fn a_change_that_is_committed_stays_when_the_end_comes_right_after() {
    let t = Dir::new("committed");
    let k = crate::Kasten::init(&t.0, "Committed").unwrap();
    let history = History::open(&t.0).unwrap().unwrap();
    let underway = Underway::start(&t.0, history.head()).unwrap();
    create_atomic(&t.at("inbox/a.md"), b"the agent's\n").unwrap();
    let actor = crate::history::Actor::Agent {
        client: "codex".into(),
        session: "S".into(),
    };
    let paths = ["inbox/a.md".to_owned()];
    history
        .commit(&paths, "capture: a", &actor, "capture")
        .unwrap();
    CHANGE.with(|c| c.borrow_mut().take());
    std::mem::forget(underway);

    k.commit_external().unwrap();
    assert_eq!(t.read("inbox/a.md"), "the agent's\n");
    assert!(!is_noted(&t.0));
    assert_eq!(
        history.commit_info("HEAD").unwrap().session.as_deref(),
        Some("S")
    );
}

/// A vault can come from anywhere, with notes in its cache: they reach nothing
/// outside it, nor git's own folder, nor anything through a link.
#[test]
fn notes_that_name_a_place_outside_the_vault_do_nothing() {
    let t = Dir::new("outside");
    let other = Dir::new("outside-target");
    other.write("mine.md", "x");
    let hash = hash_bytes(b"x");
    let name = other.0.file_name().unwrap().to_str().unwrap().to_owned();
    t.write(".git/hooks/post-commit", "x");
    let mut text = String::from("{\"head\":null}\n");
    for path in [
        format!("../{name}/mine.md"),
        ".git/hooks/post-commit".into(),
    ] {
        for step in [
            format!(
                r#"{{"do":"write","path":"{path}","had":"nothing","now":"{hash}","folders":[]}}"#
            ),
            format!(r#"{{"do":"move","from":"stolen.md","to":"{path}","folders":[]}}"#),
        ] {
            text.push_str(&step);
            text.push('\n');
        }
    }
    t.write(&format!("{FOLDER}/{STEPS}"), &text);
    assert!(put_back(&t.0).is_empty());
    assert_eq!(other.read("mine.md"), "x");
    assert_eq!(t.read(".git/hooks/post-commit"), "x");
    assert!(!t.at("stolen.md").exists());
}
