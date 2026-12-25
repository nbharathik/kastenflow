//! A vault can come from anybody, and its files name other files. Such a name
//! is held to the vault before the disk is asked about it: elsewhere it could
//! be another computer's share, or a pipe that never answers.

use std::fs;

use kasten_core::Kasten;
use slides_assets::sha256_hex;

use crate::common::dev_vault;

fn hash(text: &str) -> String {
    sha256_hex(text.as_bytes())
}

#[test]
fn a_note_of_an_import_never_reads_outside_the_vault() {
    let t = dev_vault();
    let root = t.vault.root().to_owned();
    let elsewhere = dev_vault();
    let outside = elsewhere.vault.root().join("private.md");
    fs::write(&outside, "Mine\n").unwrap();
    fs::write(root.join("inbox/half.md"), "Half\n").unwrap();
    fs::create_dir_all(root.join(".kasten/cache")).unwrap();
    // Read, the file outside would make the import look finished.
    let note = serde_json::json!({
        "format": 1, "project": "Trip", "folders": [],
        "files": [
            {"path": "inbox/half.md", "mark": {"hash": hash("Half\n")}},
            {"path": outside.to_str().unwrap(), "mark": {"hash": hash("Mine\n")}},
        ],
    });
    fs::write(root.join(".kasten/cache/import.json"), note.to_string()).unwrap();
    Kasten::open(&root).unwrap();
    assert!(
        !root.join("inbox/half.md").exists(),
        "the file outside was read"
    );
    assert_eq!(fs::read_to_string(&outside).unwrap(), "Mine\n");
}

#[test]
fn a_card_that_names_a_file_outside_the_vault_is_missing_its_file() {
    let t = dev_vault();
    let root = t.vault.root().to_owned();
    let elsewhere = dev_vault();
    let outside = elsewhere.vault.root().join("private.md");
    fs::write(&outside, "Mine\n").unwrap();
    let up = format!("../{}", root.file_name().unwrap().to_str().unwrap());
    let card = |id: &str, file: &str| serde_json::json!({"id": id, "type": "file", "file": file, "x": 0, "y": 0, "width": 9, "height": 9});
    let board = serde_json::json!({"nodes": [card("a", outside.to_str().unwrap()), card("b", &up), card("c", "library/there.md")], "edges": []});
    fs::write(root.join("library/there.md"), "Here\n").unwrap();
    fs::write(root.join("library/given.canvas"), board.to_string()).unwrap();
    let report = Kasten::open(&root).unwrap().verify().unwrap();
    let missing: Vec<&str> = report
        .problems
        .iter()
        .filter(|p| p.kind == "board-node" && p.path.as_deref() == Some("library/given.canvas"))
        .map(|p| p.detail.as_str())
        .collect();
    assert_eq!(missing.len(), 2, "{missing:?}");
    assert!(!missing.iter().any(|m| m.contains("there.md")));
}
