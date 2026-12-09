//! The app and an MCP server can hold the same vault's history open at once.
//! A commit made through one handle must not be reverted by the next commit
//! of the other: each commit starts from the index as the disk has it.

use crate::common;

use std::fs;

use common::dev_vault;
use kasten_core::history::{Actor, History};

#[test]
fn a_commit_by_another_handle_is_kept_by_the_next_commit() {
    let t = dev_vault();
    let root = t.vault.root();
    let app = History::init(root, "v").unwrap();
    let mcp = History::open(root).unwrap().unwrap();

    // The second handle has used its index before the first one commits.
    fs::write(root.join("inbox/z.md"), "z\n").unwrap();
    mcp.commit(&["inbox/z.md".to_owned()], "z", &Actor::Human, "test")
        .unwrap()
        .unwrap();

    fs::write(root.join("inbox/x.md"), "x\n").unwrap();
    app.commit(&["inbox/x.md".to_owned()], "x", &Actor::Human, "test")
        .unwrap()
        .unwrap();

    fs::write(root.join("inbox/y.md"), "y\n").unwrap();
    mcp.commit(&["inbox/y.md".to_owned()], "y", &Actor::Human, "test")
        .unwrap()
        .unwrap();

    let head = app.log(None, 1).unwrap().remove(0).id;
    for (path, text) in [
        ("inbox/x.md", "x\n"),
        ("inbox/y.md", "y\n"),
        ("inbox/z.md", "z\n"),
    ] {
        assert_eq!(
            app.file_at(&head, path).unwrap().as_deref(),
            Some(text),
            "{path} must be in the last commit"
        );
    }
    assert!(
        app.dirty().unwrap().is_empty(),
        "{:?}",
        app.dirty().unwrap()
    );
}
