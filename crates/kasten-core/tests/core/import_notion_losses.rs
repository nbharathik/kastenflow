//! What a database in a Notion export must not lose on its way in: each test
//! a small made-up export with something in it that is easily lost.

use crate::common;

use std::fs;
use std::path::PathBuf;

use common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;
use kasten_core::import::{ImportKind, ImportOptions, ImportSummary, Imported};
use serde_json::{Value, json};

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
    let source = t
        .vault
        .root()
        .parent()
        .unwrap()
        .join(format!("kasten-notion-{id}"));
    let there = There { t, k, source };
    for (rel, text) in files {
        there.put(rel, text);
    }
    there
}

fn options() -> ImportOptions {
    ImportOptions {
        kind: Some(ImportKind::Notion),
        project: Some("In".into()),
        ..ImportOptions::default()
    }
}

impl There {
    fn put(&self, rel: &str, text: &str) {
        let file = self.source.join(rel);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    fn bring(&self) -> Imported {
        self.k
            .import(&Actor::Human, &self.source, &options(), NOW)
            .unwrap()
    }

    fn plan(&self) -> ImportSummary {
        self.k.plan_import(&self.source, &options(), NOW).unwrap()
    }

    /// The body and the properties of the page with this title.
    fn page(&self, title: &str) -> (String, Value) {
        let notes = self.k.list().unwrap();
        let note = notes
            .iter()
            .find(|n| n.title == title && n.path.starts_with("projects/in/"))
            .unwrap_or_else(|| panic!("no page {title}"));
        let read = self.k.read(&note.path).unwrap();
        let body = kasten_core::frontmatter::split(&read.text).body.to_owned();
        (body, read.meta.props)
    }

    fn id(&self, title: &str) -> String {
        let notes = self.k.list().unwrap();
        let note = notes.iter().find(|n| n.title == title).unwrap();
        note.id.clone().unwrap()
    }

    fn tag(&self, name: &str) -> String {
        fs::read_to_string(self.t.vault.root().join(format!("tags/{name}.yaml"))).unwrap()
    }
}

const DB: &str = "Plans 1fe410296b72e809bbae877774ed4d1f";
const A: &str = "0a1b2c3d4e5f60718293a4b5c6d7e8f9";
const B: &str = "1a1b2c3d4e5f60718293a4b5c6d7e8f9";
const C: &str = "2a1b2c3d4e5f60718293a4b5c6d7e8f9";

#[test]
fn rows_with_one_title_keep_their_own_values_and_words() {
    let there = there(&[
        (
            &format!("{DB}_all.csv"),
            "\u{feff}Name,Status,When\r\nMeeting,Done,\"March 9, 2024\"\r\nMeeting,Not started,\"March 3, 2024\"\r\nMeeting,Doing,\r\n",
        ),
        (
            &format!("{DB}/Meeting {A}.md"),
            "\u{feff}# Meeting\r\n\r\nStatus: Not started\r\nWhen: March 3, 2024\r\n\r\nThe first one.\r\n",
        ),
        (
            &format!("{DB}/Meeting {B}.md"),
            "# Meeting\n\nStatus: Done\nWhen: March 9, 2024\n\nThe later one.\n",
        ),
    ]);
    there.bring();
    let mut found = Vec::new();
    for note in there.k.list().unwrap() {
        if note.title.starts_with("Meeting") && note.path.starts_with("projects/in/") {
            let read = there.k.read(&note.path).unwrap();
            let body = kasten_core::frontmatter::split(&read.text).body.to_owned();
            found.push((body, read.meta.props));
        }
    }
    found.sort_by(|a, b| a.0.cmp(&b.0));
    assert_eq!(
        found,
        [
            (String::new(), json!({"status": "Doing"})),
            (
                "The first one.\n".into(),
                json!({"status": "Not started", "when": "2024-03-03"})
            ),
            (
                "The later one.\n".into(),
                json!({"status": "Done", "when": "2024-03-09"})
            ),
        ]
    );
    let tag = there.tag("plans");
    assert!(
        tag.contains("options: [Not started, Doing, Done]")
            && tag.contains("{name: Board, type: kanban, group_by: status}"),
        "{tag}"
    );
}

#[test]
fn cells_with_commas_quotes_lines_and_other_scripts_come_whole() {
    let long = "A very long title that a file name has no room for, so that it is cut there";
    let there = there(&[
        (
            &format!("{DB}_all.csv"),
            &format!(
                "Name,Notes,Budget,Share\n\"{long}\",\"He said \"\"no\"\", then\n\nStatus: gone, and left\",\"$1,200.50\",45%\n🌱 東京の庭,\"  two spaces  \",$3.00,7.5%\n"
            ),
        ),
        (
            &format!("{DB}/A very long title that a file name has no room {A}.md"),
            &format!(
                "# {long}\n\nNotes: He said \"no\", then\n\nStatus: gone, and left\nBudget: $1,200.50\nShare: 45%\n\nNotes: these are the page's own.\n"
            ),
        ),
    ]);
    there.bring();
    assert_eq!(
        there.page(long),
        (
            "Notes: these are the page's own.\n".into(),
            json!({
                "notes": "He said \"no\", then\n\nStatus: gone, and left",
                "budget_usd": 1200.5,
                "share_percent": 45
            })
        )
    );
    assert_eq!(
        there.page("🌱 東京の庭").1,
        json!({"notes": "  two spaces  ", "budget_usd": 3, "share_percent": 7.5})
    );
}

#[test]
fn relations_lead_to_pages_of_other_databases() {
    let people = "People 3fe410296b72e809bbae877774ed4d1f";
    let there = there(&[
        (
            &format!("{DB}_all.csv"),
            &format!(
                "Name,Lead,Asked,Helpers\nGarden,\"Lee, Ann (People%203fe410296b72e809bbae877774ed4d1f/Lee,%20Ann%20{A}.md)\",\"Bo (https://www.notion.so/Bo-{B}?pvs=21), Cy (https://www.notion.so/Cy-{C})\",\"Lee, Ann, Bo\"\nShed,,,Bo\n"
            ),
        ),
        (
            &format!("{people}_all.csv"),
            "Name,Plans\n\"Lee, Ann\",\nBo,\n",
        ),
        (
            &format!("{people}/Lee, Ann {A}.md"),
            "# Lee, Ann\n\nHello.\n",
        ),
        (&format!("{DB}/Garden {C}.md"), "# Garden\n"),
    ]);
    let done = there.bring();
    let (ann, bo) = (there.id("Lee, Ann"), there.id("Bo"));
    // Bo has no page in the export, so no id: known by the name. The id of Cy
    // is another page's here, which is what an id says.
    let garden = there.id("Garden");
    assert_eq!(
        there.page("Garden").1,
        json!({"lead": [ann], "asked": [bo, garden], "helpers": [ann, bo]})
    );
    assert!(
        done.summary.warnings.is_empty(),
        "{:?}",
        done.summary.warnings
    );
}

#[test]
fn a_page_the_table_left_out_is_a_row_too_and_two_tables_of_one_name_stay_two() {
    let there = there(&[
        (&format!("{DB}.csv"), "Name,Stage\nOne,Idea\n"),
        (&format!("{DB}/One {A}.md"), "# One\n\nStage: Idea\n"),
        (
            &format!("{DB}/Two {B}.md"),
            "# Two\n\nStage: Done\nHidden: kept\n\nWords.\n",
        ),
        (
            &format!("Home {C}/Plans 4fe410296b72e809bbae877774ed4d1f.csv"),
            "Name,Stage\nOther,Later\n",
        ),
        (&format!("Home {C}.md"), "# Home\n"),
    ]);
    let done = there.bring();
    assert_eq!(done.summary.tags, 2);
    assert_eq!(
        there.page("Two"),
        ("Hidden: kept\n\nWords.\n".into(), json!({"stage": "Done"}))
    );
    assert!(there.tag("plans-home").contains("Later"));
}

#[test]
fn files_and_times_and_links_of_a_row() {
    let there = there(&[
        (
            &format!("{DB}_all.csv"),
            "Name,Pictures,Mail,Phone,Created time,Zone\n\
One,\"Plans%201fe410296b72e809bbae877774ed4d1f/a,%20b.png, https://pics.example/c.png\",a@b.example,+49 151 1,\"March 3, 2024 2:05 PM\",\"March 3, 2024 9:00 AM (EST)\"\n",
        ),
        (&format!("{DB}/a, b.png"), "not really a picture"),
        (
            &format!("{DB}/One {A}.md"),
            "# One\n\nPictures: a,%20b.png, https://pics.example/c.png\nMail: a@b.example\nPhone: +49 151 1\nCreated time: March 3, 2024 2:05 PM\nZone: March 3, 2024 9:00 AM (EST)\n",
        ),
    ]);
    let done = there.bring();
    let (body, props) = there.page("One");
    assert!(
        body.starts_with("**Pictures:** ![a, b.png](")
            && body.contains("<https://pics.example/c.png>"),
        "{body}"
    );
    assert_eq!(body.lines().count(), 2, "{body}");
    assert_eq!(
        props,
        json!({
            "mail": "mailto:a@b.example",
            "phone": "+49 151 1",
            "created_time": "2024-03-03T14:05",
            "zone": "2024-03-03T09:00"
        })
    );
    let told = done.summary.warnings.join("\n");
    assert!(told.contains("(EST)"), "{told}");
    let notes = there.k.list().unwrap();
    let one = notes.iter().find(|n| n.title == "One").unwrap();
    assert_eq!(one.created.as_deref(), Some("2024-03-03T14:05"));
}

#[test]
fn the_plan_says_which_kinds_and_views_it_chose_and_nothing_comes_twice() {
    let there = there(&[
        (&format!("{DB}.csv"), "Name,Cost\nB,€2.00\n"),
        (
            &format!("{DB}_all.csv"),
            "Name,Status,Cost,When,Mixed\nA,Done,€1.00,03/04/2024,1\nB,To do,€2.00,05/06/2024,two\n",
        ),
    ]);
    let said = there.plan().changes.join("\n");
    for words in [
        "Status: a choice of 2",
        "Cost: a number in EUR (`cost_eur`)",
        "When: text, as a date such as 03/04/2024 can be two days",
        "Mixed: text, as its values are of several kinds",
        "It holds no views",
        "a board by Status",
        "listed 1 of the 2 pages",
    ] {
        assert!(said.contains(words), "{words}: {said}");
    }
    let first = there.bring();
    let report = there
        .k
        .read(first.summary.report_path.as_deref().unwrap())
        .unwrap();
    assert!(report.text.contains("Cost: a number in EUR"));
    let tag = there.tag("plans");
    let (a, b) = (there.id("A"), there.id("B"));
    assert!(
        tag.contains(&format!(
            "- {{name: Table, type: table, columns: [cost_eur], order: [{b}, {a}]}}"
        )),
        "{tag}"
    );
    let again = there.bring();
    assert_eq!(
        (again.commit, again.summary.notes, again.summary.tags),
        (None, 0, 0)
    );

    // A later export with one row and one column more.
    there.put(
        &format!("{DB}_all.csv"),
        "Name,Status,Cost,When,Mixed,Place\nA,Done,€1.00,03/04/2024,1,\nB,To do,€2.00,05/06/2024,two,\nC,To do,€3.00,,,Here\n",
    );
    let later = there.bring();
    assert!(
        later.summary.warnings.join("\n").contains("place (plans)"),
        "{:?}",
        later.summary.warnings
    );
    assert_eq!(there.page("C").1["place"], json!("Here"));
    assert_eq!(there.tag("plans"), tag);

    there.k.undo_commit(&later.commit.unwrap(), NOW).unwrap();
    there.k.undo_commit(&first.commit.unwrap(), NOW).unwrap();
    assert!(!there.t.vault.root().join("tags/plans.yaml").exists());
    assert!(!there.t.vault.root().join("projects/in").exists());
}
