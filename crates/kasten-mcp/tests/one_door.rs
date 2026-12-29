//! Every change a tool of this server makes goes through one door:
//! `Kasten::agent_run`, or `Kasten::stage` for a chat that shows its changes
//! first. That is where the mode, the limits, the review, the locks and the
//! base of an edit are asked. A few writes stand beside it: they add a new
//! picture or file to `assets/`, touch nothing that is there, and are held to
//! the limits on pictures. They are named here, so that another one is a
//! decision and never a slip.

use std::fs;
use std::path::{Path, PathBuf};

/// The files that write as an agent, or as a person, without asking at the door: how often each does, and what.
const BESIDE_THE_DOOR: [(&str, &str, usize); 4] = [
    // A picture for a slide, and a deck written out as a PowerPoint file.
    ("decks/store.rs", ".actor()", 2),
    // A diagram kept as a picture, as SVG and as PNG.
    ("tools/diagram_ai.rs", ".actor()", 1),
    ("tools/figure.rs", ".actor()", 1),
    // A person's own run of a deck's script, for the app's editor: no tool calls it.
    ("decks/scripts.rs", "Actor::", 1),
];

fn sources(folder: &Path, out: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            sources(&path, out);
        } else if path.extension().is_some_and(|e| e == "rs") {
            out.push(path);
        }
    }
}

#[test]
fn a_tool_writes_only_where_the_policy_is_asked() {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut files = Vec::new();
    sources(&src, &mut files);
    assert!(files.len() > 60, "the sources are where this test looks");
    let mut found = Vec::new();
    // A file of tests is no tool; those inside a file are cut off below.
    files.retain(|file| !file.ends_with("tests.rs"));
    for file in files {
        let text = fs::read_to_string(&file).unwrap();
        // Up to the tests in the file.
        let code = text.split("#[cfg(test)]\nmod ").next().unwrap_or_default();
        let name = file.strip_prefix(&src).unwrap().to_str().unwrap();
        let name = name.replace('\\', "/");
        for mark in [".actor()", "Actor::"] {
            let times = code.matches(mark).count();
            if times > 0 {
                found.push((name.clone(), mark, times));
            }
        }
    }
    found.sort();
    let mut named: Vec<(String, &str, usize)> = BESIDE_THE_DOOR
        .iter()
        .map(|(file, mark, times)| ((*file).to_owned(), *mark, *times))
        .collect();
    named.sort();
    assert_eq!(found, named);
    for (file, _, _) in &named {
        let text = fs::read_to_string(src.join(file)).unwrap();
        assert!(
            text.contains("add_asset(") || text.contains("apply_as_person"),
            "{file} adds a file to assets/, or is the person's own"
        );
    }
}
