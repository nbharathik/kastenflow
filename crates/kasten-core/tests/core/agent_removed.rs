//! The limit on how much of a file an agent takes out holds over the last ten
//! minutes, not for one call at a time: a page cannot be emptied a section
//! after another, through new sessions, a new name or a rename on the way. It
//! starts again where a person comes in, and an agent's own text is its own.

use std::fs;
use std::path::Path;

use crate::common::{TempVault, dev_vault};
use kasten_core::agent::{AgentOp, Session};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Outcome};

const PAGE: &str = "library/essay.md";

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

/// A page of ten sections that are as long as each other.
fn essay() -> String {
    let sections: String = (0..10)
        .map(|n| {
            format!("## Part {n}\n\nWords of part {n}, line one.\nWords of part {n}, line two.\n\n")
        })
        .collect();
    format!("---\ntitle: Essay\ntype: page\n---\n{sections}")
}

fn write(t: &TempVault, k: &Kasten, path: &str, text: &str) {
    let file = t.vault.root().join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
    k.reindex().unwrap();
    k.commit_external().unwrap();
}

fn with_essay() -> (TempVault, Kasten) {
    let (t, k) = open();
    write(&t, &k, PAGE, &essay());
    (t, k)
}

/// A new connection each time.
fn agent(name: &str) -> Session {
    Session::named(name, Instant::now())
}

fn empty(path: &str, part: usize) -> AgentOp {
    AgentOp::ReplaceSection {
        path: path.into(),
        heading: format!("Part {part}"),
        markdown: "-".into(),
    }
}

/// Why it waits, or None when it was made.
fn run(k: &Kasten, s: &Session, op: &AgentOp, now: Instant) -> Option<String> {
    match k.agent_run(s, op, now).unwrap() {
        Outcome::Done { .. } => None,
        Outcome::PendingReview { reason, .. } => Some(reason),
        other => panic!("{other:?}"),
    }
}

/// Empties the parts of the page at `path` from `from` on, one call each, each
/// through a new session of an agent `name` gives; which one had to wait, and why.
fn empties(
    k: &Kasten,
    path: &str,
    from: usize,
    name: impl Fn(usize) -> String,
) -> Option<(usize, String)> {
    (from..10)
        .find_map(|n| run(k, &agent(&name(n)), &empty(path, n), Instant::now()).map(|why| (n, why)))
}

fn same(_: usize) -> String {
    "claude-code".into()
}

#[test]
fn a_page_cannot_be_emptied_a_section_at_a_time() {
    let (t, k) = with_essay();
    let (n, why) = empties(&k, PAGE, 0, same).expect("one of them waits");
    // Each takes about a twelfth of the page out.
    assert!((3..=5).contains(&n), "{n}: {why}");
    assert!(
        why.contains("With what was taken out in the last 10 minutes")
            && why.contains("the limit is 40%"),
        "{why}"
    );
    let text = fs::read_to_string(t.vault.root().join(PAGE)).unwrap();
    assert!(text.contains("Words of part 9, line two."), "{text}");
    // What takes nothing out is still made.
    let more = AgentOp::Append {
        path: PAGE.into(),
        markdown: "A closing word.".into(),
        heading: None,
    };
    assert_eq!(run(&k, &agent("claude-code"), &more, Instant::now()), None);
    // So is another section ten minutes later.
    let later = Instant {
        millis: Instant::now().millis + 11 * 60_000,
    };
    assert_eq!(run(&k, &agent("claude-code"), &empty(PAGE, n), later), None);
}

#[test]
fn a_new_name_or_a_rename_on_the_way_does_not_start_it_again() {
    let (_t, k) = with_essay();
    let (n, _) = empties(&k, PAGE, 0, |n| format!("agent {n}")).expect("one of them waits");
    assert!(n <= 5, "{n}");

    let (_t, k) = with_essay();
    for part in 0..3 {
        assert_eq!(
            run(&k, &agent("codex"), &empty(PAGE, part), Instant::now()),
            None
        );
    }
    let rename = AgentOp::Rename {
        path: PAGE.into(),
        title: "Draft".into(),
    };
    assert_eq!(run(&k, &agent("codex"), &rename, Instant::now()), None);
    let (n, _) = empties(&k, "library/draft.md", 3, same).expect("one of them waits");
    assert!(n <= 5, "{n}");
}

#[test]
fn many_small_ones_in_a_batch_are_weighed_together() {
    let (_t, k) = with_essay();
    let batch = |parts: std::ops::Range<usize>| AgentOp::Batch {
        ops: parts.map(|n| empty(PAGE, n)).collect(),
        reason: None,
    };
    let why = run(&k, &agent("codex"), &batch(0..10), Instant::now()).expect("it waits");
    assert!(why.contains("Removes") && why.contains("“Essay”"), "{why}");
    // One that takes little out is made, and goes on counting after it.
    assert_eq!(run(&k, &agent("codex"), &batch(0..3), Instant::now()), None);
    let why = run(&k, &agent("codex"), &batch(3..6), Instant::now()).expect("it waits");
    assert!(why.contains("With what was taken out"), "{why}");
}

#[test]
fn it_starts_again_where_a_person_comes_in() {
    let (_t, k) = with_essay();
    let (n, _) = empties(&k, PAGE, 0, same).expect("one of them waits");
    // Accepted by the person: they looked at the page as it is now.
    let waiting = k.proposals().unwrap();
    k.accept_proposal(&waiting[0].id, "Owner", Instant::now())
        .unwrap();
    assert_eq!(
        run(
            &k,
            &agent("claude-code"),
            &empty(PAGE, n + 1),
            Instant::now()
        ),
        None
    );

    // Typed in, committed or not.
    let (_t, k) = with_essay();
    for part in 0..3 {
        assert_eq!(
            run(&k, &agent("codex"), &empty(PAGE, part), Instant::now()),
            None
        );
    }
    k.append(&Actor::Human, PAGE, "My own line.", None, Instant::now())
        .unwrap();
    for part in 3..6 {
        assert_eq!(
            run(&k, &agent("codex"), &empty(PAGE, part), Instant::now()),
            None
        );
    }
}

#[test]
fn an_agents_own_page_and_its_own_additions_are_its_to_change() {
    let (_t, k) = with_essay();
    let s = agent("codex");
    let own = AgentOp::CreateNote {
        note_type: "page".into(),
        title: "Own".into(),
        body: essay()
            .split_once("---\n## ")
            .map(|(_, b)| format!("## {b}"))
            .unwrap(),
        project: None,
        tags: vec![],
        props: Default::default(),
        parent: None,
        template: None,
    };
    assert_eq!(run(&k, &s, &own, Instant::now()), None);
    assert_eq!(empties(&k, "library/own.md", 0, same), None);
    // Text it added to a person's page, gone over several times.
    let draft = |n: usize| AgentOp::ReplaceSection {
        path: PAGE.into(),
        heading: "Draft".into(),
        markdown: format!(
            "A much longer draft, number {n}, that is longer than a part of the page.\n"
        ),
    };
    let add = AgentOp::Append {
        path: PAGE.into(),
        markdown: "## Draft\n\nFirst.".into(),
        heading: None,
    };
    assert_eq!(run(&k, &s, &add, Instant::now()), None);
    for n in 0..12 {
        assert_eq!(run(&k, &s, &draft(n), Instant::now()), None);
    }
}

#[test]
fn latex_sources_and_diagrams_are_held_the_same_way() {
    let (t, k) = open();
    let main = "projects/photo-organiser/latex/paper/main.tex";
    let line = |n: usize| format!("Sentence number {n} of the paper.\n");
    let paper = |gone: usize| {
        let lines: String = (gone..20).map(line).collect();
        format!("\\documentclass{{article}}\n\\begin{{document}}\n{lines}\\end{{document}}\n")
    };
    write(&t, &k, main, &paper(0));
    let save = |gone: usize| AgentOp::SaveSource {
        path: main.into(),
        text: paper(gone),
        base: fs::read_to_string(Path::new(t.vault.root()).join(main)).unwrap(),
        reason: None,
    };
    let held = (1..=10).find_map(|n| {
        run(&k, &agent("codex"), &save(n * 2), Instant::now()).map(|why| (n * 2, why))
    });
    let (gone, why) = held.expect("one of them waits");
    assert!((8..=12).contains(&gone), "{gone}: {why}");
    assert!(
        why.contains("With what was taken out") && why.contains("main.tex's text"),
        "{why}"
    );

    let drawing = |gone: usize| {
        let cells: String = (gone..18)
            .map(|n| format!("<mxCell id=\"c{n}\" value=\"{n}\" vertex=\"1\" parent=\"1\"/>"))
            .collect();
        format!(
            "<mxfile><diagram id=\"p\" name=\"P\"><mxGraphModel><root><mxCell id=\"0\"/><mxCell id=\"1\" parent=\"0\"/>{cells}</root></mxGraphModel></diagram></mxfile>\n"
        )
    };
    let path = "library/flow.drawio";
    write(&t, &k, path, &drawing(0));
    let update = |gone: usize| AgentOp::UpdateDiagram {
        path: path.into(),
        xml: drawing(gone),
        base: fs::read_to_string(Path::new(t.vault.root()).join(path)).unwrap(),
        reason: None,
    };
    let held = (1..=9).find_map(|n| {
        run(&k, &agent("codex"), &update(n * 2), Instant::now()).map(|why| (n * 2, why))
    });
    // More than eight of the twenty elements.
    let (gone, why) = held.expect("one of them waits");
    assert_eq!(gone, 10, "{why}");
    assert!(
        why.contains("With what was taken out") && why.contains("elements out"),
        "{why}"
    );
}
