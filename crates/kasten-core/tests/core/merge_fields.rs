//! Two computers that meet: properties of one note changed on both, and a
//! journal day both wrote in. `history::twice` and `merge_note` have the
//! small cases; here the vaults themselves are joined.

use crate::common;

use std::fs;
use std::path::PathBuf;

use common::{NOW, dev_vault};
use kasten_core::history::{self, Actor};
use kasten_core::{Instant, Kasten, frontmatter};

const NOTE: &str = "library/zettelkasten-method.md";
const DAY: &str = "journal/2026/2026-12-24.md";

struct Two {
    a: Kasten,
    b: Kasten,
    beside: Vec<PathBuf>,
    _t: common::TempVault,
}

impl Drop for Two {
    fn drop(&mut self) {
        for dir in &self.beside {
            // Only the test's own folders under the system temp folder.
            let _ = fs::remove_dir_all(dir);
        }
    }
}

fn two_computers() -> Two {
    let t = dev_vault();
    let a = Kasten::open(t.vault.root()).unwrap();
    a.start_history().unwrap();
    let remote = t.vault.root().with_extension("remote.git");
    git2::Repository::init_bare(&remote).unwrap();
    let url = remote.to_string_lossy().into_owned();
    let confirm = |k: &Kasten| {
        let mut config = k.config();
        config.git.remote = Some(url.clone());
        config.git.push_delay_seconds = 0;
        k.set_config(config).unwrap();
        k.confirm_remote(Some(&url));
    };
    confirm(&a);
    a.commit_external().unwrap();
    a.push(NOW.millis).unwrap();
    let b_root = t.vault.root().with_extension("second-computer");
    history::clone_backup(&url, None, &b_root).unwrap();
    let b = Kasten::open(&b_root).unwrap();
    confirm(&b);
    Two {
        a,
        b,
        beside: vec![remote, b_root],
        _t: t,
    }
}

fn read(k: &Kasten, path: &str) -> String {
    fs::read_to_string(k.root().join(path)).unwrap()
}

fn write(k: &Kasten, path: &str, text: &str) {
    let file = k.root().join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
    k.commit_external().unwrap();
}

/// Both sides meet on `a`, and `b` takes the joined vault as it is.
fn meet(two: &Two) -> Vec<String> {
    let later = |minutes: u64| Instant {
        millis: NOW.millis + minutes * 60_000,
    };
    two.b.push(NOW.millis).unwrap();
    let latest = two.a.get_latest(later(1)).unwrap();
    two.a.push(later(2).millis).unwrap();
    two.b.get_latest(later(3)).unwrap();
    latest.copies
}

#[test]
fn neighbouring_properties_and_tags_changed_on_two_computers_merge() {
    let two = two_computers();
    let text = read(&two.a, NOTE);
    let with = |keys: &[(&str, &str)]| {
        let parts = frontmatter::split(&text);
        let prefix = keys.iter().fold(parts.prefix.to_owned(), |p, (key, v)| {
            frontmatter::set_key_raw(&p, key, Some(v), "\n")
        });
        format!("{prefix}{}", parts.body)
    };
    write(
        &two.a,
        NOTE,
        &with(&[("tags", "[desk]"), ("status", "Doing")]),
    );
    write(
        &two.b,
        NOTE,
        &with(&[("tags", "[laptop]"), ("place", "Train")]),
    );
    assert!(meet(&two).is_empty());
    let joined = read(&two.a, NOTE);
    let keys = frontmatter::read_map(frontmatter::split(&joined).prefix).unwrap();
    assert_eq!(keys["status"], "Doing");
    assert_eq!(keys["place"], "Train");
    assert_eq!(keys["tags"], serde_json::json!(["desk", "laptop"]));
    assert_eq!(read(&two.b, NOTE), joined);
}

#[test]
fn a_day_each_computer_made_becomes_one_day_with_all_lines() {
    let two = two_computers();
    for (k, line) in [(&two.a, "- From the desk"), (&two.b, "- From the laptop")] {
        assert!(!k.root().join(DAY).exists());
        let day = k.journal(&Actor::Human, None, "2026-12-24", NOW).unwrap();
        assert_eq!(day.meta.path, DAY);
        write(k, DAY, &format!("{}\n{line}\n", day.text.trim_end()));
    }
    assert!(meet(&two).is_empty());
    let day = read(&two.a, DAY);
    let at = |line: &str| day.find(line).unwrap_or_else(|| panic!("{line}: {day}"));
    assert!(at("- From the desk") < at("- From the laptop"));
    assert_eq!(day.matches("\nid:").count(), 1);
    assert_eq!(read(&two.b, DAY), day);

    // The next lines each of them adds at its end are both kept as well.
    write(&two.a, DAY, &format!("{day}\nMore here.\n"));
    write(&two.b, DAY, &format!("{day}\nMore there.\n"));
    assert!(meet(&two).is_empty());
    assert!(read(&two.a, DAY).ends_with("\nMore here.\n\nMore there.\n"));
}

#[test]
fn a_pdf_marked_on_two_computers_has_the_marks_of_both() {
    const MARKS: &str = "sources/paper.highlights.json";
    let mark = |id: &str, group: Option<&str>| {
        let mut one = serde_json::json!({ "id": id, "page": 1, "text": id, "color": "yellow" });
        if let Some(group) = group {
            one["group"] = group.into();
        }
        one
    };
    let file = |marks: Vec<serde_json::Value>| {
        let doc = serde_json::json!({ "title": "Paper", "highlights": marks });
        serde_json::to_string_pretty(&doc).unwrap()
    };
    let two = two_computers();
    let passage = || [mark("p1", Some("p1")), mark("p2", Some("p1"))];
    let start = [vec![mark("one", None)], passage().to_vec()].concat();
    write(&two.a, MARKS, &file(start.clone()));
    meet(&two);

    // One computer marks a sentence; the other marks another, and removes the
    // passage over two pages.
    write(
        &two.a,
        MARKS,
        &file([start, vec![mark("from a", None)]].concat()),
    );
    write(
        &two.b,
        MARKS,
        &file(vec![mark("one", None), mark("from b", None)]),
    );
    let copies = meet(&two);

    assert_eq!(copies, Vec::<String>::new(), "no copy beside the file");
    let doc: serde_json::Value = serde_json::from_str(&read(&two.a, MARKS)).unwrap();
    let mut ids: Vec<&str> = doc["highlights"]
        .as_array()
        .unwrap()
        .iter()
        .map(|one| one["id"].as_str().unwrap())
        .collect();
    ids.sort_unstable();
    assert_eq!(ids, ["from a", "from b", "one"]);
    assert_eq!(read(&two.a, MARKS), read(&two.b, MARKS));
}
