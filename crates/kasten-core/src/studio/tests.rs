use super::*;

fn manifest(text: &str) -> StudioManifest {
    StudioManifest::parse(text).unwrap()
}

#[test]
fn only_the_three_folders_hold_files_and_the_rest_of_the_path_follows_the_smart_rules() {
    assert_eq!(check_rel("app/index.html").unwrap(), Place::App);
    assert_eq!(check_rel("app/css/site.css").unwrap(), Place::App);
    assert_eq!(check_rel("apps/reading/app.js").unwrap(), Place::MiniApp);
    assert_eq!(check_rel("data/todo.json").unwrap(), Place::Data);
    for bad in [
        "",
        "index.html",
        "app",
        "app/",
        "app/../_project.md",
        "app/.hidden.js",
        "app/x.exe",
        "app/x.wasm",
        "app/smart.yaml",
        "apps/index.html",
        "apps/Reading/index.html",
        "apps/-x/index.html",
        "data/a/b.json",
        "data/Todo.json",
        "data/todo.txt",
        "data/.json",
        "data/a b.json",
        "pages/x.md",
        "/app/index.html",
        "app\\index.html",
    ] {
        assert!(check_rel(bad).is_err(), "{bad:?}");
    }
}

#[test]
fn an_agent_writes_text_and_only_text() {
    for ok in [
        "app/index.html",
        "app/app.js",
        "app/style.css",
        "app/manifest.json",
        "app/logo.svg",
        "data/k.json",
    ] {
        assert!(check_text_file(ok).is_ok(), "{ok}");
    }
    for no in ["app/logo.png", "app/p.webp", "apps/a/p.jpg"] {
        assert!(check_text_file(no).is_err(), "{no}");
        // A person's picture is still a file a frame may be served.
        assert!(check_rel(no).is_ok(), "{no}");
    }
}

#[test]
fn a_frame_is_served_the_page_and_the_mini_apps_and_never_the_data() {
    assert_eq!(served_place("app/index.html"), Some(Place::App));
    assert_eq!(served_place("apps/a/index.html"), Some(Place::MiniApp));
    assert_eq!(served_place("data/todo.json"), None);
    assert_eq!(served_place("_project.md"), None);
    assert_eq!(served_place("app/../data/todo.json"), None);
}

#[test]
fn data_keys_are_short_lower_case_words() {
    assert_eq!(data_rel("todo-list_2").unwrap(), "data/todo-list_2.json");
    let long = "k".repeat(65);
    for bad in ["", "Todo", "a/b", "a.b", "a b", long.as_str()] {
        assert!(data_rel(bad).is_err(), "{bad:?}");
    }
}

#[test]
fn the_header_key_is_read_as_text_and_folders_come_from_the_page_path() {
    assert!(is_studio_text("---\ntype: project\nkind: studio\n---\n"));
    assert!(is_studio_text(
        "---\r\ntype: project\r\nkind: studio\r\n---\r\n"
    ));
    assert!(!is_studio_text("---\ntype: project\n---\n"));
    assert!(!is_studio_text("---\ntype: project\nkind: ordinary\n---\n"));
    assert!(!is_studio_text("no header at all"));
    assert_eq!(folder_of_page("projects/trip/_project.md"), Some("trip"));
    for no in [
        "projects/trip/pages/a.md",
        "projects//_project.md",
        "library/_project.md",
        "projects/a/b/_project.md",
    ] {
        assert_eq!(folder_of_page(no), None, "{no}");
    }
}

#[test]
fn a_manifest_that_is_fine_has_no_problems_and_each_fault_is_told() {
    let good = manifest(
        r##"{"name":"Open tasks","version":1,"bridge":1,
            "reads":[{"project":"trip"},{"folder":"inbox"},{"tag":"#task"}],
            "createNotesIn":["trip","inbox"],"data":true,
            "apps":[{"name":"reading","dir":"apps/reading"}]}"##,
    );
    assert_eq!(good.validate(), Vec::<String>::new());
    let cases = [
        (r#"{"version":1,"bridge":1}"#, "needs a name"),
        (r#"{"name":"A","version":2}"#, "version 2"),
        (r#"{"name":"A","bridge":2}"#, "bridge 1, not 2"),
        (r#"{"name":"A","reads":[{}]}"#, "exactly one"),
        (
            r#"{"name":"A","reads":[{"tag":"a","folder":"b"}]}"#,
            "exactly one",
        ),
        (
            r#"{"name":"A","reads":[{"folder":"../x"}]}"#,
            "no hidden part",
        ),
        (
            r#"{"name":"A","reads":[{"folder":".kasten"}]}"#,
            "no hidden part",
        ),
        (r#"{"name":"A","reads":[{"tag":"a b"}]}"#, "one word"),
        (
            r#"{"name":"A","reads":[{"project":"Not A Slug"}]}"#,
            "folder name",
        ),
        (
            r#"{"name":"A","createNotesIn":["Not A Slug"]}"#,
            "neither inbox",
        ),
        (
            r#"{"name":"A","apps":[{"name":"x","dir":"apps/y"}]}"#,
            "its dir is apps/x",
        ),
        (
            r#"{"name":"A","apps":[{"name":"x","dir":"apps/x"},{"name":"x","dir":"apps/x"}]}"#,
            "twice",
        ),
    ];
    for (text, says) in cases {
        let problems = manifest(text).validate().join(" ");
        assert!(problems.contains(says), "{text}: {problems}");
    }
    assert!(StudioManifest::parse("{ not json").is_err());
    assert!(StudioManifest::check(r#"{"name":"A","bridge":9}"#).is_err());
}

#[test]
fn a_page_reads_only_what_a_grant_covers_and_never_a_hidden_or_template_note() {
    let m = manifest(
        r#"{"name":"A","reads":[{"project":"trip"},{"folder":"library/papers"},{"tag":"Task"}]}"#,
    );
    let tags = |t: &[&str]| t.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    // By project, by folder (and the folders in it), by tag (any case).
    assert!(m.allows("projects/trip/pages/a.md", &tags(&[]), Some("trip")));
    assert!(m.allows("library/papers/a.md", &tags(&[]), None));
    assert!(m.allows("library/papers/deep/a.md", &tags(&[]), None));
    assert!(m.allows("inbox/a.md", &tags(&["task"]), None));
    // Not given: another project, a sibling folder that only shares a prefix, an untagged note.
    assert!(!m.allows("projects/other/pages/a.md", &tags(&[]), Some("other")));
    assert!(!m.allows("library/papers-old/a.md", &tags(&[]), None));
    assert!(!m.allows("library/a.md", &tags(&["notes"]), None));
    assert!(!m.allows("journal/2026-01-01.md", &tags(&[]), None));
    // Whatever is granted, a hidden part, a template or a non-note is never shown.
    assert!(!m.allows(".kasten/x.md", &tags(&["task"]), None));
    assert!(!m.allows("library/papers/.trash/a.md", &tags(&[]), None));
    assert!(!m.allows("templates/t.md", &tags(&["task"]), None));
    assert!(!m.allows("library/papers/board.canvas", &tags(&[]), None));
    assert!(!m.allows("library/papers/a.smart/x.md", &tags(&[]), None));
}

#[test]
fn a_manifest_with_no_reads_reads_nothing_and_a_grant_that_names_two_things_covers_nothing() {
    let none = manifest(r#"{"name":"A"}"#);
    assert!(!none.allows("inbox/a.md", &[], None));
    let both = manifest(r#"{"name":"A","reads":[{"folder":"inbox","tag":"x"}]}"#);
    assert!(!both.allows("inbox/a.md", &["x".to_owned()], None));
}

#[test]
fn a_page_makes_notes_only_where_the_manifest_says() {
    let m = manifest(r#"{"name":"A","createNotesIn":["trip","inbox"]}"#);
    assert!(m.may_create_in(Some("trip")));
    assert!(m.may_create_in(None));
    assert!(!m.may_create_in(Some("other")));
    assert!(!manifest(r#"{"name":"A"}"#).may_create_in(None));
}

#[test]
fn every_starter_is_a_whole_valid_studio() {
    for (id, _, _) in STARTERS {
        let files = starter_files(id, "trip", "Trip \"planner\"").unwrap();
        let pairs: Vec<(&str, &[u8])> = files
            .iter()
            .map(|(rel, text)| (rel.as_str(), text.as_bytes()))
            .collect();
        check_new(&pairs).unwrap_or_else(|err| panic!("{id}: {err}"));
        let (_, manifest) = files.iter().find(|(rel, _)| rel == MANIFEST_FILE).unwrap();
        let read = StudioManifest::check(manifest).unwrap();
        assert_eq!(read.name, "Trip \"planner\"");
        // It reads its own project and nothing else.
        assert_eq!(read.reads.len(), 1);
        assert_eq!(read.reads[0].project.as_deref(), Some("trip"));
        let index = &files.iter().find(|(rel, _)| rel == INDEX_FILE).unwrap().1;
        assert!(index.contains("smart://kit/1/kit.js"), "{id}");
        assert!(
            !index.contains("http://") && !index.contains("https://"),
            "{id}"
        );
    }
    assert!(starter_files("nope", "trip", "T").is_none());
}
