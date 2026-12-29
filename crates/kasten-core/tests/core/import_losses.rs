//! What an import must not lose, or change without a word: each a small
//! made-up folder with one thing in it that an importer easily gets wrong.

use crate::common;

use std::fs;
use std::path::{Path, PathBuf};

use common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;
use kasten_core::import::{ImportKind, ImportOptions, Imported};

/// A vault and a folder of notes beside it.
struct There {
    t: common::TempVault,
    k: Kasten,
    source: PathBuf,
}

impl Drop for There {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.source);
    }
}

fn there(files: &[(&str, &str)]) -> There {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let id = kasten_core::ulid_at(NOW.millis);
    let parent = t.vault.root().parent().unwrap();
    let there = There {
        source: parent.join(format!("kasten-losses-{id}")),
        t,
        k,
    };
    for (rel, text) in files {
        there.put(rel, text);
    }
    there
}

impl There {
    fn put(&self, rel: &str, text: &str) {
        let file = self.source.join(rel);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    fn bring(&self, kind: ImportKind) -> Imported {
        let options = ImportOptions {
            kind: Some(kind),
            project: Some("In".into()),
            ..ImportOptions::default()
        };
        self.k
            .import(&Actor::Human, &self.source, &options, NOW)
            .unwrap()
    }

    fn page(&self, rel: &str) -> String {
        self.text(&format!("projects/in/pages/{rel}"))
    }

    fn text(&self, path: &str) -> String {
        fs::read_to_string(self.t.vault.root().join(path)).unwrap_or_else(|e| panic!("{path}: {e}"))
    }

    fn edit(&self, rel: &str) {
        let path = self.t.vault.root().join("projects/in/pages").join(rel);
        let text = fs::read_to_string(&path).unwrap();
        fs::write(&path, format!("{text}Mine.\n")).unwrap();
        self.k.commit_external().unwrap();
    }

    /// The text of every page of the project.
    fn all(&self) -> String {
        let notes = self.k.list().unwrap();
        notes
            .iter()
            .filter(|n| n.path.starts_with("projects/in/"))
            .map(|n| self.text(&n.path))
            .collect()
    }
}

fn told(done: &Imported) -> String {
    let s = &done.summary;
    format!("{}\n{}", s.warnings.join("\n"), s.changes.join("\n"))
}

#[test]
fn a_page_changed_in_roam_and_here_is_named() {
    let export = |more: &str| {
        format!(
            r#"[{{"title":"Plan","uid":"plan00001","children":[{{"string":"First words{more}","uid":"block0001"}}]}},
{{"title":"Other","children":[{{"string":"Stays","uid":"block0002"}}]}}]"#
        )
    };
    let there = there(&[("roam.json", &export(""))]);
    there.bring(ImportKind::Roam);
    there.edit("plan.md");
    there.put("roam.json", &export(" and more"));
    let again = there.bring(ImportKind::Roam);
    assert_eq!(again.summary.notes, 0);
    assert!(told(&again).contains("Plan"), "{}", told(&again));
    assert!(there.page("plan.md").ends_with("Mine.\n"));
}

fn enex(notes: &[(&str, &str, &str)]) -> String {
    let notes: String = notes
        .iter()
        .map(|(title, created, content)| {
            format!("<note><title>{title}</title><created>{created}</created><content><![CDATA[<en-note><div>{content}</div></en-note>]]></content></note>")
        })
        .collect();
    format!("<?xml version=\"1.0\"?><en-export>{notes}</en-export>")
}

#[test]
fn a_new_evernote_note_with_a_title_that_is_here_comes_in() {
    let (old, other) = (
        ("Untitled Note", "20260101T080000Z", "ALPHA words"),
        ("Untitled Note", "20260102T080000Z", "BETA words"),
    );
    let there = there(&[("Notes.enex", &enex(&[old, other]))]);
    there.bring(ImportKind::Evernote);
    there.edit("untitled-note.md");
    // The new note stands first, and the edited one changed there as well.
    let new = ("Untitled Note", "20260203T080000Z", "GAMMA words");
    let changed = (old.0, old.1, "ALPHA words, later");
    there.put("Notes.enex", &enex(&[new, changed, other]));
    let again = there.bring(ImportKind::Evernote);
    let all = there.all();
    assert_eq!(again.summary.notes, 1, "{}", told(&again));
    for (words, times) in [("ALPHA", 1), ("BETA", 1), ("GAMMA", 1), ("Mine.", 1)] {
        assert_eq!(all.matches(words).count(), times, "{words} in {all}");
    }
    assert!(told(&again).contains("Untitled Note"), "{}", told(&again));

    // One put in the trash here stays there, and that is said too.
    let path = "projects/in/pages/untitled-note.md";
    there.k.trash(&Actor::Human, path, NOW).unwrap();
    there.put(
        "Notes.enex",
        &enex(&[new, changed, other, ("Fresh", "20260204T080000Z", "x")]),
    );
    let third = there.bring(ImportKind::Evernote);
    assert_eq!(third.summary.notes, 1);
    assert!(told(&third).contains("Untitled Note"), "{}", told(&third));
}

#[test]
fn evernotes_tasks_and_the_hour_of_a_reminder_come_along() {
    let text = enex(&[("Trip", "20260101T080000Z", "Packed")]).replace(
        "</note>",
        "<note-attributes><reminder-time>20261005T143000Z</reminder-time></note-attributes>\
<task><title>Buy the tickets</title><created>20260102T080000Z</created><taskStatus>open</taskStatus>\
<dueDate>20261004T090000Z</dueDate><taskGroupNoteLevelID>nowhere</taskGroupNoteLevelID></task></note>",
    );
    let there = there(&[("Trip.enex", &text)]);
    let done = there.bring(ImportKind::Evernote);
    let page = there.page("trip.md");
    assert!(
        page.contains("Packed\n\n- [ ] Buy the tickets @2026-10-04 09:00 UTC\n"),
        "{page}"
    );
    assert_eq!(done.summary.todos, 1);
    assert!(page.contains("created: 2026-01-01"), "{page}");
    assert!(page.contains("reminder: 2026-10-05"), "{page}");
    assert!(
        told(&done).contains("Trip: reminder 2026-10-05 14:30 UTC"),
        "{}",
        told(&done)
    );
}

const HOME: &str = "Home 106a6c241b8797f52e1e77317b96a201";

#[test]
fn a_notion_database_keeps_its_numbers_as_they_are_written() {
    let people = format!("{HOME}/People 1fe410296b72e809bbae877774ed4d1f.csv");
    let there = there(&[
        (
            &format!("{HOME}.md"),
            "# Home\n\nSee [data](Home%20106a6c241b8797f52e1e77317b96a201/data.csv).\n",
        ),
        (
            &people,
            "Name,Phone,Zip,Ref,Price,Age,Knows,When\n\
Anna,0301234567,01234,12345678901234567890,1.50,41,\"Bob, the elder (Bob%20c17be0fda5de4b1f9d0b4a2a6c1f2e3d.md)\",2026-09-20 or so\n\
Ben,+4915112345,99998,7,2.25,7,,2026-09-21\n",
        ),
        (&format!("{HOME}/data.csv"), "x,y\n1,2\n3,4\n5,6\n"),
    ]);
    let done = there.bring(ImportKind::Notion);
    let anna = there
        .k
        .read("projects/in/pages/home/people/anna.md")
        .unwrap();
    assert_eq!(
        anna.meta.props,
        serde_json::json!({
            "phone": "0301234567",
            "zip": "01234",
            "ref": "12345678901234567890",
            "price": "1.50",
            "age": 41,
            "when": "2026-09-20 or so",
        })
    );
    // The page a relation names did not come: its name stays, and is told.
    assert!(
        anna.text.contains("**Knows:** Bob, the elder"),
        "{}",
        anna.text
    );
    assert!(told(&done).contains("Bob, the elder"), "{}", told(&done));

    // A table attached to a page is a file.
    assert_eq!((done.summary.notes, done.summary.tags), (4, 1));
    assert_eq!(there.text("assets/in/data.csv"), "x,y\n1,2\n3,4\n5,6\n");
    let home = there.page("home.md");
    assert!(
        home.contains("[data](../../../assets/in/data.csv)"),
        "{home}"
    );
}

#[test]
fn html_and_text_files_keep_what_they_hold_and_the_links_to_them() {
    let saved = "<h1>Order</h1><form><input value=\"42\"></form><svg><text>drawn</text></svg>";
    let tool = "<canvas></canvas><script>run()</script>";
    let there = there(&[
        (
            "Start.md",
            "[data](data.txt) [page](saved.html) [note](other.markdown) [raw](pics/tool.html) [both](both.txt) [[both]]\n",
        ),
        ("data.txt", "1 2 3\n"),
        ("saved.html", saved),
        ("other.markdown", "Other words\n"),
        ("pics/tool.html", tool),
        ("both.md", "The note\n"),
        ("both.txt", "The text\n"),
        (
            "plain.html",
            "<p>Only text</p><input type=\"checkbox\" checked> Done",
        ),
    ]);
    fs::write(there.source.join("old.txt"), b"caf\xe9").unwrap();
    let done = there.bring(ImportKind::Markdown);
    let start = there.page("start.md");
    assert!(
        start.contains(
            "[[data]] [[saved|page]] [[other|note]] [raw](../../../assets/in/tool.html) [[both (2)|both]]"
        ) || start.contains("[[data]] [[saved|page]] [[other|note]] [raw](../../../assets/in/tool.html)"),
        "{start}"
    );
    let original = there.page("saved.md");
    assert!(
        original.contains("Order")
            && original.contains("[saved (original).html](../../../assets/in/saved-original.html)"),
        "{original}"
    );
    assert_eq!(there.text("assets/in/saved-original.html"), saved);
    assert_eq!(there.text("assets/in/tool.html"), tool);
    assert!(told(&done).contains("saved.html"), "{}", told(&done));
    assert!(!told(&done).contains("plain.html"), "{}", told(&done));
    let old = there.t.vault.root().join("assets/in/old.txt");
    assert_eq!(fs::read(old).unwrap(), b"caf\xe9");
    // Each link leads to its own of two notes with one name.
    let titles: Vec<&str> = start.split("[[").skip(4).collect();
    assert_ne!(
        titles[0].split(['|', ']']).next(),
        titles[1].split(['|', ']']).next(),
        "{start}"
    );
}

#[test]
fn addresses_and_maths_stay_as_they_were() {
    let line =
        "[site](https://example.com/?a==b&c==d) https://example.com/x?a==1&b==2 $a ==b== c$\n";
    let there = there(&[("A.md", line)]);
    there.bring(ImportKind::Obsidian);
    assert!(there.page("a.md").ends_with(line), "{}", there.page("a.md"));
}

#[test]
fn what_is_not_read_is_named() {
    let there = there(&[
        (".obsidian/app.json", "{}"),
        ("Home.md", "Here\n"),
        (".hidden/secret note.md", "Hidden\n"),
        ("node_modules/readme.md", "Theirs\n"),
    ]);
    #[cfg(unix)]
    {
        let elsewhere = there.t.vault.root().join("journal");
        std::os::unix::fs::symlink(elsewhere, there.source.join("Linked")).unwrap();
    }
    let done = there.bring(ImportKind::Obsidian);
    let told = told(&done);
    assert!(
        told.contains(".hidden") && told.contains("node_modules"),
        "{told}"
    );
    assert!(!told.contains(".obsidian"), "{told}");
    if cfg!(unix) {
        assert!(told.contains("Linked"), "{told}");
    }
    assert_eq!(done.summary.notes, 1);
}

#[test]
fn a_file_that_cannot_be_read_as_notes_is_kept() {
    let there = there(&[
        ("Home.md", "See [[Old note]] and [[Plan.canvas]]\n"),
        ("Plan.canvas", "{\"nodes\": [broken"),
    ]);
    let old = b"Caf\xe9 in an older encoding\n";
    fs::write(there.source.join("Old note.md"), old).unwrap();
    let done = there.bring(ImportKind::Obsidian);
    let told = told(&done);
    assert!(
        told.contains("Old note.md") && told.contains("Plan.canvas"),
        "{told}"
    );
    let root = there.t.vault.root();
    assert_eq!(fs::read(root.join("assets/in/old-note.txt")).unwrap(), old);
    assert!(root.join("assets/in/plan.canvas").exists());
    let home = there.page("home.md");
    assert!(
        home.contains("old-note.txt") && home.contains("plan.canvas"),
        "{home}"
    );
    assert_eq!(done.summary.notes, 1);
    assert_eq!(there.bring(ImportKind::Obsidian).commit, None, "all here");
}

#[test]
fn links_in_obsidian_properties_lead_where_things_went() {
    let there = there(&[
        (
            "Home.md",
            "---\nrelated: \"[[Notes/Ideas]]\"\ncover: \"[[Files/my plan.png]]\"\n---\nHome\n",
        ),
        ("Ideas.md", "One\n"),
        ("Notes/Ideas.md", "Two\n"),
        ("Files/my plan.png", "png"),
        (
            "2026-10-09.md",
            "---\nabout: \"[[Notes/Ideas]]\"\n---\nA day\n",
        ),
    ]);
    there.bring(ImportKind::Obsidian);
    let home = there.page("home.md");
    assert!(
        home.contains(
            "related: \"[[Ideas (Notes)]]\"\ncover: \"../../../assets/in/my-plan.png\"\n"
        ),
        "{home}"
    );
    let day = there.text("journal/2026/2026-10-09.md");
    assert!(day.contains("about: \"[[Ideas (Notes)]]\""), "{day}");
}

#[test]
fn logseqs_properties_keep_every_value() {
    let there = there(&[
        ("logseq/config.edn", "{}"),
        (
            "pages/Books.md",
            "rating:: 4\nrating:: 5\n\n- Dune\n  title:: Dune (1965 edition)\n  author:: Frank Herbert\n",
        ),
    ]);
    there.bring(ImportKind::Logseq);
    let page = there.k.read("projects/in/pages/books.md").unwrap();
    assert_eq!(page.meta.props, serde_json::json!({"rating": [4, 5]}));
    assert!(
        page.text.contains("title: Dune (1965 edition)"),
        "{}",
        page.text
    );
}

/// An import the app stopped in: the closure that hears of its progress ends
/// it the hard way, so nothing is put back.
fn cut_short(k: &Kasten, source: &Path, after: usize) {
    let options = ImportOptions {
        project: Some("In".into()),
        ..ImportOptions::default()
    };
    let stop = std::panic::AssertUnwindSafe(|| {
        k.import_watched(&Actor::Human, source, &options, NOW, &|p| {
            assert!(
                p.stage != kasten_core::import::ImportStage::Writing || p.done < after,
                "stopped on purpose"
            );
            true
        })
    });
    assert!(std::panic::catch_unwind(stop).is_err());
}

#[test]
fn an_import_that_was_cut_short_is_taken_back_and_said() {
    let there = there(&[
        ("2026-09-23.md", "A day that is here already\n"),
        ("Map.png", "png"),
    ]);
    for n in 0..12 {
        there.put(&format!("Deep/Page {n}.md"), "Words\n");
    }
    let root = there.t.vault.root().to_path_buf();
    let day = there.text("journal/2026/2026-09-23.md");
    let mine = root.join("projects/in/pages/deep/page-3.md");
    for after in [3, 9, 17] {
        cut_short(&there.k, &there.source, after);
        assert!(root.join("projects/in").exists());
        if after == 9 {
            fs::write(&mine, "Changed since\n").unwrap();
        }
        let k = Kasten::open(&root).unwrap();
        let told = k.notices().join("\n");
        assert!(told.contains("“In” was cut short"), "{told}");
        assert_eq!(there.text("journal/2026/2026-09-23.md"), day);
        assert!(!root.join("assets/in").exists());
        if after == 9 {
            // What somebody wrote into since is not taken.
            assert!(told.contains("1 file was changed"), "{told}");
            assert_eq!(fs::read_to_string(&mine).unwrap(), "Changed since\n");
            fs::remove_dir_all(root.join("projects/in")).unwrap();
        }
        assert!(!root.join("projects/in").exists(), "after {after}");
        let k = Kasten::open(&root).unwrap();
        assert!(k.notices().is_empty(), "said once");
        let left: Vec<_> = k.list().unwrap().into_iter().map(|n| n.path).collect();
        assert!(
            left.iter().all(|path| !path.starts_with("projects/in/")),
            "after {after}: {left:?}"
        );
    }

    // Tried again at once, in the same program: one project, one commit.
    cut_short(&there.k, &there.source, 9);
    let done = there.bring(ImportKind::Markdown);
    assert_eq!(done.summary.project_path, "projects/in/_project.md");
    assert!(!root.join("projects/in-2").exists());
    // Done, it is not taken back.
    let k = Kasten::open(&root).unwrap();
    assert!(k.notices().is_empty() && root.join("projects/in").exists());
    let undone = k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert!(undone.conflict.is_none());
    assert!(!root.join("projects/in").exists());
}
