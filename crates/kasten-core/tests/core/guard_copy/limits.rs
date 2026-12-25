//! What safe mode never does: send the copy's notes anywhere, take over
//! settings or locked pages, follow a link, or touch a folder that is not its own.

use super::*;

#[test]
fn a_copy_is_whole_and_leads_nowhere() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    k.update_config(|c| {
        c.git.remote = Some("https://git.example.com/me/notes.git".into());
        Ok(())
    })
    .unwrap();
    k.commit_external().unwrap();
    let away = away();
    let copy = away.0.join("copy");
    let session = k.guard_start("codex", Some(&copy), NOW).unwrap();

    let (mut ours, mut theirs) = (all_of(k.root()), all_of(&copy));
    let settings = ".kasten/config.yaml";
    let (_, stripped) = (ours.remove(settings), theirs.remove(settings).unwrap());
    assert_eq!(ours, theirs);
    let stripped = String::from_utf8(stripped).unwrap();
    assert!(!stripped.contains("git.example.com"), "{stripped}");
    assert!(stripped.contains("name: Dev vault"), "{stripped}");
    assert!(!copy.join(".kasten/cache").exists());

    let repo = git2::Repository::open(&copy).unwrap();
    assert_eq!(repo.remotes().unwrap().len(), 0);
    assert!(repo.statuses(None).unwrap().is_empty());
    let mut walk = repo.revwalk().unwrap();
    walk.push_head().unwrap();
    assert!(walk.count() >= k.log(None, 100).unwrap().len());
    let hooks = fs::read_dir(copy.join(".git/hooks")).into_iter().flatten();
    assert!(hooks.flatten().all(|h| h.path().extension().is_some()));

    // The copy's own settings are no change of the agent's.
    assert_eq!(k.copy_report(&session.id).unwrap().changes, []);
    // It opens as a vault, and what the agent does in it stays there.
    let inside = Kasten::open(&copy).unwrap();
    assert!(inside.has_history());
    assert!(inside.config().git.remote.is_none());
}

#[test]
fn no_copy_is_made_while_something_is_hidden_from_ai() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let hide = |hidden| {
        k.set_hidden_from_ai(
            &kasten_core::history::Actor::Human,
            WELCOME,
            hidden,
            Instant::now(),
        )
    };
    hide(Some(true)).unwrap();
    let away = away();
    let copy = away.0.join("copy");
    let refused = k.guard_start("codex", Some(&copy), NOW).unwrap_err();
    assert!(refused.to_string().contains("hidden from AI"), "{refused}");
    assert!(!copy.exists());
    hide(None).unwrap();
    k.guard_start("codex", Some(&copy), NOW).unwrap();
}

#[test]
fn a_copy_goes_only_into_an_empty_folder_outside_the_vault() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let inside = k.root().join("library/copy");
    assert!(k.guard_start("codex", Some(&inside), NOW).is_err());
    assert!(!inside.exists());
    assert!(k.guard_start("codex", Some(k.root()), NOW).is_err());
    assert!(k.guard_start("codex", k.root().parent(), NOW).is_err());

    let away = away();
    put(&away.0, "mine.txt", "mine");
    assert!(k.guard_start("codex", Some(&away.0), NOW).is_err());
    assert_eq!(all_of(&away.0).len(), 1);
    fs::remove_file(away.0.join("mine.txt")).unwrap();
    k.guard_start("codex", Some(&away.0), NOW).unwrap();
    assert!(away.0.join(WELCOME).is_file());
}

#[test]
fn what_history_does_not_hold_is_never_replaced() {
    let ignore = b".kasten/cache/\n.kasten/write.lock\nprivate.txt\n";
    let s = safe_with(&[(".gitignore", ignore)]);
    s.mine("private.txt", "mine alone");
    // The vault's own rules keep it out, whatever the copy's say.
    s.agent("private.txt", "the agent's");
    s.agent(".gitignore", "");
    let paths: Vec<String> = s.changes().into_iter().map(|c| c.path).collect();
    assert_eq!(paths, [".gitignore"]);
    // A folder of the person's stands where the agent made a file.
    s.agent("inbox/late", "the agent's");
    s.mine("inbox/late/private.txt", "mine alone");
    assert!(s.change("inbox/late").conflict);
    s.refused(&[("inbox/late", CopyPick::Agent)]);
    assert_eq!(
        s.apply_with(&[("inbox/late", CopyPick::Mine)]).unwrap(),
        None
    );
    assert_eq!(s.vault("inbox/late/private.txt"), b"mine alone");
    assert_eq!(s.vault("private.txt"), b"mine alone");
}

#[test]
fn settings_files_for_agents_and_locked_pages_are_never_taken_over() {
    let locked = "---\ntitle: Kept\nlocked: true\n---\nmine\n";
    let s = safe_with(&[
        ("inbox/kept.md", locked.as_bytes()),
        ("inbox/kept2.md", locked.as_bytes()),
    ]);
    let never = [
        ".kasten/config.yaml",
        ".kasten/proposals/x.json",
        ".gitignore",
        "AGENTS.md",
        "claude.md",
        ".claude/settings.json",
        "inbox/kept.md",
    ];
    for path in never {
        s.agent(path, "the agent's: true\n");
    }
    fs::rename(s.copy.join("inbox/kept2.md"), s.copy.join("inbox/moved.md")).unwrap();
    s.agent("inbox/fine.md", "fine\n");
    // The copy's own cache and trash are no changes.
    s.agent(".kasten/cache/x", "x");
    s.agent(".trash/20260101/x.md", "x");
    for change in s.changes() {
        assert_eq!(change.refused, change.path != "inbox/fine.md", "{change:?}");
    }
    assert_eq!(s.changes().len(), never.len() + 2);

    let before = all_of(s.k.root());
    let picks = never.map(|path| (path, CopyPick::Agent));
    s.apply_with(&picks).unwrap();
    let mut after = all_of(s.k.root());
    assert_eq!(after.remove("inbox/fine.md").unwrap(), b"fine\n");
    assert_eq!(after, before);
}

#[test]
fn a_locked_page_in_the_vault_now_is_what_counts() {
    let s = safe();
    s.agent(PAGE, LINES.replace("two", "TWO"));
    s.mine(
        PAGE,
        LINES.replace("title: Lines", "title: Lines\nlocked: true"),
    );
    assert!(s.change(PAGE).refused);
    assert_eq!(s.apply(), None);
}

#[cfg(unix)]
#[test]
fn links_in_the_copy_are_never_followed() {
    use std::os::unix::fs::symlink;
    let s = safe();
    let outside = away();
    put(&outside.0, "secret.md", "secret");
    symlink(outside.0.join("secret.md"), s.copy.join("inbox/link.md")).unwrap();
    symlink(&outside.0, s.copy.join("inbox/folder")).unwrap();
    fs::remove_file(s.copy.join(PAGE)).unwrap();
    symlink(outside.0.join("secret.md"), s.copy.join(PAGE)).unwrap();
    // A folder turned into a link does not read as all its files deleted.
    fs::rename(s.copy.join("projects"), s.copy.join("elsewhere")).unwrap();
    symlink(&outside.0, s.copy.join("projects")).unwrap();
    fs::remove_dir_all(s.copy.join("elsewhere")).unwrap();
    let changes = s.changes();
    let paths: Vec<&str> = changes.iter().map(|c| c.path.as_str()).collect();
    assert_eq!(paths, ["inbox/folder", "inbox/link.md", PAGE, "projects"]);
    assert!(changes.iter().all(|c| c.refused && c.after.is_none()));
    let before = all_of(s.k.root());
    assert_eq!(s.apply(), None);
    assert_eq!(all_of(s.k.root()), before);
    assert_eq!(fs::read(outside.0.join("secret.md")).unwrap(), b"secret");
}

#[cfg(unix)]
#[test]
fn a_link_in_the_vault_does_not_lead_an_agent_out_of_the_copy() {
    let t = dev_vault();
    let target = t.vault.root().join(WELCOME);
    std::os::unix::fs::symlink(&target, t.vault.root().join("library/link.md")).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let away = away();
    let session = k.guard_start("codex", Some(&away.0), NOW).unwrap();
    let there = away.0.join("library/link.md");
    assert!(!there.symlink_metadata().unwrap().is_symlink());
    let before = fs::read(&target).unwrap();
    fs::write(&there, "written").unwrap();
    assert_eq!(fs::read(&target).unwrap(), before);
    assert!(k.copy_report(&session.id).unwrap().changes[0].refused);
}

#[test]
fn a_copy_that_is_gone_deletes_nothing() {
    let s = safe();
    let before = all_of(s.k.root());
    fs::remove_dir_all(&s.copy).unwrap();
    assert!(s.k.copy_report(&s.session.id).is_err());
    assert!(s.apply_with(&[]).is_err());
    assert_eq!(all_of(s.k.root()), before);
    assert!(s.k.discard_copy(&s.session.id, NOW).unwrap().copy_settled);
}

#[test]
fn letting_go_removes_only_a_copy_the_app_made() {
    let s = safe();
    let before = all_of(s.k.root());
    s.agent(PAGE, "changed");
    assert!(s.k.discard_copy(&s.session.id, NOW).unwrap().copy_settled);
    assert!(!s.copy.exists());
    assert_eq!(all_of(s.k.root()), before);

    // Another folder stands in its place: it is somebody's.
    let s = safe();
    fs::remove_dir_all(&s.copy).unwrap();
    put(&s.copy, "mine.txt", "mine");
    assert!(s.apply_with(&[]).is_err());
    assert!(s.k.discard_copy(&s.session.id, NOW).unwrap().copy_settled);
    assert_eq!(fs::read(s.copy.join("mine.txt")).unwrap(), b"mine");

    let plain = s.k.guard_start("codex", None, NOW).unwrap();
    assert!(s.k.discard_copy(&plain.id, NOW).is_err());
}

#[test]
fn what_a_locked_card_shows_is_not_taken_from_under_it() {
    let board = "library/map.canvas";
    let text = |shown: &str| {
        format!(
            r#"{{"nodes": [{{"id": "a", "type": "file", "file": "{shown}", "x": 0, "y": 0, "width": 9, "height": 9}}], "edges": [], "x-kasten": {{"title": "Map", "locked": ["a"]}}}}"#
        )
    };
    let start = || {
        let map = text("inbox/one.md");
        safe_with(&[
            (board, map.as_bytes()),
            ("inbox/one.md", b"One.\n"),
            ("inbox/two.md", b"Two.\n"),
        ])
    };

    // The card is made to show another page.
    let s = start();
    s.agent(board, text("inbox/two.md"));
    assert!(s.change(board).refused);

    // Its page is deleted.
    let s = start();
    fs::remove_file(s.copy.join("inbox/one.md")).unwrap();
    assert!(s.change("inbox/one.md").refused);

    // Its page has a new name, and the card follows.
    let s = start();
    fs::rename(s.copy.join("inbox/one.md"), s.copy.join("inbox/uno.md")).unwrap();
    s.agent(board, text("inbox/uno.md"));
    let changes = s.changes();
    assert!(changes.iter().all(|c| !c.refused), "{changes:?}");
}
