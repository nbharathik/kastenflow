//! What happened between two days: read commit by commit from the history,
//! with who did it, on the person's days, and only the net of it.

use crate::common;

use std::fs;
use std::path::Path;

use common::{TempVault, dev_vault};
use git2::{Repository, Signature, Time};

use kasten_core::{Happened, Kasten, in_zone, start_of_day};

const DAY: i64 = 86_400;
const PROJECT: &str = "photo-organiser";

/// The fixture vault with a history of its own making: each entry has the time it is given.
struct Week {
    t: TempVault,
    repo: Repository,
}

impl Week {
    /// What the fixture holds is there since long before.
    fn new() -> Week {
        let t = dev_vault();
        let repo = Repository::init(t.vault.root()).unwrap();
        let week = Week { t, repo };
        week.keep("init", "me", "2026-01-05", 0, "");
        week
    }

    fn root(&self) -> &Path {
        self.t.vault.root()
    }

    fn write(&self, path: &str, text: &str) {
        let file = self.root().join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    fn at(day: &str, hour: i64) -> i64 {
        (start_of_day(day).unwrap().millis / 1000) as i64 + hour * 3600
    }

    /// Commits everything as it is, `hour` hours into `day`; gives the entry's id.
    fn keep(&self, op: &str, author: &str, day: &str, hour: i64, more: &str) -> String {
        let mut index = self.repo.index().unwrap();
        index
            .add_all(["*"], git2::IndexAddOption::DEFAULT, None)
            .unwrap();
        index.update_all(["*"], None).unwrap();
        index.write().unwrap();
        let tree = self.repo.find_tree(index.write_tree().unwrap()).unwrap();
        let who = Signature::new(author, "a@example.com", &Time::new(Self::at(day, hour), 0));
        let who = who.unwrap();
        let parent = self.repo.head().ok().map(|h| h.peel_to_commit().unwrap());
        let message = format!("{op}: x\n\nKasten-Op: {op}\nKasten-Session: s1\n{more}");
        let parents: Vec<_> = parent.iter().collect();
        self.repo
            .commit(Some("HEAD"), &who, &who, &message, &tree, &parents)
            .unwrap()
            .to_string()
    }

    fn ask(&self, since: &str, to: &str, project: Option<&str>) -> Happened {
        let k = Kasten::open(self.root()).unwrap();
        k.reindex().unwrap();
        k.happened(since, Some(to), project).unwrap()
    }
}

fn page(id: &str, title: &str, body: &str) -> String {
    format!("---\nid: {id}\ntitle: {title}\ntype: page\ncreated: 2026-10-06T09:00:00Z\n---\n{body}")
}

fn old(title: &str, body: &str) -> String {
    page("01K8ZQ5T3V9W2X4Y6Z8A0B1C2D", title, body).replace("2026-10-06", "2026-01-02")
}

fn paths(pages: &[kasten_core::HappenedPage]) -> Vec<&str> {
    pages.iter().map(|p| p.path.as_str()).collect()
}

#[test]
fn a_week_is_told_line_by_line() {
    let w = Week::new();
    let filed = format!("projects/{PROJECT}/matcher.md");
    w.write(
        "library/harbour.md",
        &old("Harbour", "- [ ] Call the crane\n- [ ] Paint\n"),
    );
    w.write("library/same.md", &old("Same", "As it is.\n"));
    w.write(&filed, &old("Matcher", "How it matches.\n"));
    w.keep("edit", "me", "2026-09-01", 9, "");

    // The day before the week: not told.
    w.write(
        "library/early.md",
        &page(
            "01K8ZQ5T3V9W2X4Y6Z8A0B1C2E",
            "Early",
            "Before the week began.\n",
        ),
    );
    w.keep("create_note", "me", "2026-10-04", 23, "");
    // Its first minute and its last hour are.
    w.write(
        "library/first.md",
        &page(
            "01K8ZQ5T3V9W2X4Y6Z8A0B1C2F",
            "First",
            "In the first hour of it.\n",
        ),
    );
    w.keep("create_note", "me", "2026-10-05", 0, "");
    w.write(
        "library/harbour.md",
        &old("Harbour", "- [x] Call the crane\n- [ ] Paint\n"),
    );
    let ticked = w.keep("set_task", "me", "2026-10-07", 10, "");
    w.write(
        &filed,
        &old(
            "Matcher",
            "How it matches, said better.\n- [x] Compare hashes\n",
        ),
    );
    let by_agent = w.keep("edit_page", "agent:claude-code", "2026-10-08", 10, "");
    // One day is opened and written in, another only opened.
    let day = |day: &str, words: &str| {
        w.write(
            &format!("journal/2026/{day}.md"),
            &format!("---\ntitle: {day}\ntype: journal\n---\n## Notes\n{words}"),
        );
    };
    day("2026-10-08", "");
    day("2026-10-13", "");
    day("2026-10-09", "");
    w.keep("journal", "me", "2026-10-09", 8, "");
    day("2026-10-09", "The boats came in.\n");
    w.keep("edit", "me", "2026-10-09", 9, "");
    w.keep("nothing", "me", "2026-10-09", 9, "");
    // Changed and put back: nothing happened to it.
    w.write("library/same.md", &old("Same", "Something else.\n"));
    w.keep("edit", "me", "2026-10-10", 9, "");
    w.write("library/same.md", &old("Same", "As it is.\n"));
    w.keep("edit", "me", "2026-10-11", 23, "");
    // The day after.
    w.write(
        "library/late.md",
        &page(
            "01K8ZQ5T3V9W2X4Y6Z8A0B1C2G",
            "Late",
            "After the week was over.\n",
        ),
    );
    w.keep("create_note", "me", "2026-10-12", 0, "");

    let h = w.ask("week", "2026-10-11", None);
    assert_eq!(
        (h.from.as_str(), h.to.as_str()),
        ("2026-10-05", "2026-10-11")
    );
    assert_eq!(paths(&h.written), ["library/first.md"]);
    assert_eq!(paths(&h.changed), [filed.as_str(), "library/harbour.md"]);
    assert_eq!(paths(&h.journal), ["journal/2026/2026-10-09.md"]);
    let matcher = &h.changed[0];
    assert_eq!((matcher.by, matcher.what), ("agent", "text"));
    assert_eq!(matcher.agents, ["claude-code"]);
    assert_eq!(matcher.commit.as_deref(), Some(by_agent.as_str()));
    assert_eq!(
        (h.changed[1].by, h.changed[1].day.as_str()),
        ("you", "2026-10-07")
    );
    let done: Vec<_> = h
        .done
        .iter()
        .map(|t| (t.text.as_str(), t.day.as_str(), t.agent.as_deref()))
        .collect();
    assert_eq!(
        done,
        [
            ("Compare hashes", "2026-10-08", Some("claude-code")),
            ("Call the crane", "2026-10-07", None)
        ]
    );
    assert_eq!(h.done[1].commit.as_deref(), Some(ticked.as_str()));
    assert_eq!(h.projects.len(), 1);
    assert_eq!(
        (
            h.projects[0].folder.as_str(),
            h.projects[0].changed,
            h.projects[0].done
        ),
        (PROJECT, 1, 1)
    );
    assert_eq!(h.agents.len(), 1);
    assert_eq!(
        (h.agents[0].paths.clone(), h.agents[0].done),
        (vec![filed.clone()], 1)
    );

    // One project has its own share and nothing else.
    let one = w.ask("week", "2026-10-11", Some(PROJECT));
    assert_eq!(
        (one.written.len(), paths(&one.changed)),
        (0, vec![filed.as_str()])
    );
    assert_eq!((one.done.len(), one.journal.len()), (1, 0));
    // One day is that day.
    let day = w.ask("day", "2026-10-07", None);
    assert_eq!(paths(&day.changed), ["library/harbour.md"]);
}

#[test]
fn a_change_taken_back_did_not_happen_and_one_done_again_did() {
    let w = Week::new();
    let path = "library/harbour.md";
    let (was, now) = (
        old("Harbour", "- [ ] Call\n"),
        old("Harbour", "- [x] Call\n"),
    );
    w.write(path, &was);
    w.keep("edit", "me", "2026-09-01", 9, "");
    w.write(path, &now);
    let first = w.keep("edit_page", "agent:helper", "2026-10-06", 9, "");
    w.write(path, &was);
    let undo = w.keep(
        "undo",
        "me",
        "2026-10-06",
        10,
        &format!("Kasten-Undo: {first}\n"),
    );
    let h = w.ask("week", "2026-10-08", None);
    assert!(
        h.changed.is_empty() && h.done.is_empty() && h.agents.is_empty(),
        "{h:?}"
    );
    w.write(path, &now);
    w.keep(
        "undo",
        "me",
        "2026-10-06",
        11,
        &format!("Kasten-Undo: {undo}\n"),
    );
    let h = w.ask("week", "2026-10-08", None);
    assert_eq!((h.changed.len(), h.done.len()), (1, 1));
    assert_eq!(h.changed[0].by, "agent");
}

#[test]
fn moves_renames_and_the_trash_are_followed() {
    let w = Week::new();
    let body = "A long enough text about cranes, boats and the tide to be known again.\n";
    w.write(
        "library/links.md",
        &old("Links", "See [[Crane]] for more.\n"),
    );
    w.write("library/crane.md", &old("Crane", body));
    w.write(
        "library/gone.md",
        &old("Gone", "This one is thrown away in the week, whole.\n"),
    );
    w.keep("edit", "me", "2026-09-01", 9, "");
    // A rename rewrites the link in another page, which nobody worked on.
    fs::remove_file(w.root().join("library/crane.md")).unwrap();
    w.write("library/big-crane.md", &old("Big crane", body));
    w.write(
        "library/links.md",
        &old("Links", "See [[Big crane]] for more.\n"),
    );
    w.keep("rename_note", "me", "2026-10-06", 9, "");
    fs::create_dir_all(w.root().join(".trash/20261007T090000Z/library")).unwrap();
    fs::rename(
        w.root().join("library/gone.md"),
        w.root().join(".trash/20261007T090000Z/library/gone.md"),
    )
    .unwrap();
    w.keep("trash_note", "me", "2026-10-07", 9, "");
    let h = w.ask("week", "2026-10-08", None);
    assert_eq!(paths(&h.changed), ["library/big-crane.md"], "{h:?}");
    assert_eq!(h.changed[0].what, "moved");
    assert_eq!((h.trashed, h.written.len()), (1, 0));
}

#[test]
fn a_project_moves_on_in_words() {
    let w = Week::new();
    let path = format!("projects/{PROJECT}/_project.md");
    let text = fs::read_to_string(w.root().join(&path)).unwrap();
    let rest = kasten_core::frontmatter::split(&text).body.to_owned();
    let with = |props: &str| {
        format!("---\ntitle: Photo organiser\ntype: project\nprops:\n{props}---\n{rest}")
    };
    w.write(
        &path,
        &with("  status: Active\n  last_review: 2026-10-01\n"),
    );
    w.keep("set_project_state", "me", "2026-10-01", 9, "");
    w.write(
        &path,
        &with("  status: Paused\n  health: At risk\n  last_review: 2026-10-01\n"),
    );
    w.keep("set_project_state", "me", "2026-10-07", 9, "");
    let h = w.ask("review", "2026-10-09", Some(PROJECT));
    assert_eq!(h.from, "2026-10-01");
    let h2 = w.ask("2026-10-02", "2026-10-09", None);
    assert_eq!(h2.projects.len(), 1, "{h2:?}");
    assert_eq!(
        h2.projects[0].moves,
        ["Status: Active to Paused", "Health: At risk"]
    );
    assert!(
        h2.changed.is_empty(),
        "its properties are said with the project"
    );
}

#[test]
fn the_days_are_those_on_the_persons_clock() {
    let w = Week::new();
    w.write(
        "library/night.md",
        &page(
            "01K8ZQ5T3V9W2X4Y6Z8A0B1C2F",
            "Night",
            "Written late in the evening.\n",
        ),
    );
    // 22:30 in UTC is half past midnight of the next day two hours east.
    let at = Week::at("2026-10-06", 22) + 1800;
    assert!(at % DAY > 0);
    w.keep("create_note", "me", "2026-10-06", 22, "");
    let east = |_: i64| 7200;
    in_zone(east, || {
        let k = Kasten::open(w.root()).unwrap();
        let next = k.happened("day", Some("2026-10-07"), None).unwrap();
        assert_eq!(next.written.len(), 1);
        assert_eq!(next.written[0].day, "2026-10-07");
        assert!(
            k.happened("day", Some("2026-10-06"), None)
                .unwrap()
                .written
                .is_empty()
        );
    });
    assert_eq!(w.ask("day", "2026-10-06", None).written.len(), 1);
}

#[test]
fn a_history_begun_this_week_does_not_make_everything_new() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let h = k.happened("week", None, None).unwrap();
    assert!(h.history);
    assert!(h.written.is_empty(), "{:?}", paths(&h.written));
}

#[test]
fn what_was_typed_and_not_kept_yet_counts() {
    let w = Week::new();
    let k = Kasten::open(w.root()).unwrap();
    let now = kasten_core::Instant::now();
    let path = "library/welcome-to-kasten.md";
    let note = k.read(path).unwrap();
    let body = "- [x] Typed a moment ago\n";
    k.save_body(
        &kasten_core::history::Actor::Human,
        path,
        body,
        &note.hash,
        now,
    )
    .unwrap();
    let head = w.repo.head().unwrap().target();
    let h = k.happened("day", None, None).unwrap();
    assert_eq!(paths(&h.changed), [path]);
    assert_eq!((h.changed[0].commit.clone(), h.done.len()), (None, 1));
    assert_eq!(
        w.repo.head().unwrap().target(),
        head,
        "asking keeps nothing"
    );
}

#[test]
fn a_page_begun_and_left_is_an_open_end() {
    let w = Week::new();
    w.write(
        "library/idea.md",
        &page("01K8ZQ5T3V9W2X4Y6Z8A0B1C2F", "An idea", "About tides\n"),
    );
    w.write(
        "library/drawn.md",
        &page("01K8ZQ5T3V9W2X4Y6Z8A0B1C2G", "Drawn", "![[plan.canvas]]\n"),
    );
    let long = "word ".repeat(40);
    w.write(
        "library/whole.md",
        &page("01K8ZQ5T3V9W2X4Y6Z8A0B1C2H", "Whole", &long),
    );
    for file in ["idea", "drawn", "whole"] {
        let path = w.root().join(format!("library/{file}.md"));
        let text = fs::read_to_string(&path).unwrap();
        fs::write(
            &path,
            text.replace(
                "type: page\n",
                "type: page\nupdated: 2026-10-06T10:00:00Z\n",
            ),
        )
        .unwrap();
    }
    w.keep("create_note", "me", "2026-10-06", 10, "");
    let begun = |day: &str| -> Vec<String> {
        w.ask("day", day, None)
            .begun
            .into_iter()
            .map(|p| p.path)
            .filter(|p| p.starts_with("library/"))
            .collect()
    };
    assert_eq!(begun("2026-10-08"), ["library/idea.md"]);
    assert!(begun("2026-10-06").is_empty(), "not on the day itself");
}

#[test]
fn a_wrong_time_or_project_is_refused() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let say = |r: kasten_core::Result<Happened>| r.unwrap_err().to_string();
    assert!(say(k.happened("lately", None, None)).contains("day, week, review"));
    assert!(say(k.happened("2026-10-09", Some("2026-10-01"), None)).contains("is after"));
    assert!(k.happened("week", None, Some("no-such")).is_err());
}

/// Only the week is walked, however long the history before it is.
#[test]
fn a_long_history_costs_nothing() {
    let w = Week::new();
    let head = w.repo.head().unwrap().peel_to_commit().unwrap();
    let base = head.tree().unwrap();
    let mut parent = head.id();
    let many: i64 = std::env::var("KASTEN_MANY_COMMITS")
        .ok()
        .and_then(|n| n.parse().ok())
        .unwrap_or(3000);
    let start = Week::at("2026-02-01", 0);
    for i in 0..many {
        let blob = w.repo.blob(format!("Entry {i}\n").as_bytes()).unwrap();
        let mut root = w.repo.treebuilder(Some(&base)).unwrap();
        root.insert("a.md", blob, 0o100644).unwrap();
        let tree = w.repo.find_tree(root.write().unwrap()).unwrap();
        let who = Signature::new("me", "a@example.com", &Time::new(start + i * 60, 0)).unwrap();
        let before = w.repo.find_commit(parent).unwrap();
        parent = w
            .repo
            .commit(Some("HEAD"), &who, &who, "edit: a", &tree, &[&before])
            .unwrap();
    }
    w.write(
        "library/new.md",
        &page(
            "01K8ZQ5T3V9W2X4Y6Z8A0B1C2F",
            "New",
            "Made in the week itself.\n",
        ),
    );
    w.keep("create_note", "me", "2026-10-06", 10, "");
    let k = Kasten::open(w.root()).unwrap();
    let began = std::time::Instant::now();
    let h = k.happened("week", Some("2026-10-08"), None).unwrap();
    let took = began.elapsed();
    eprintln!("{many} entries before the week: {took:?}");
    assert_eq!(paths(&h.written), ["library/new.md"]);
    assert!(took.as_secs() < 2, "{took:?}");
}
