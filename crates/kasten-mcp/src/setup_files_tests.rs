use super::*;

fn server() -> Server {
    Server::of("/usr/bin/kasten-app", true)
}

fn json_change(text: &str, doing: Doing) -> Option<String> {
    changed(Target::Cursor, doing, text, &server(), "/v").unwrap()
}

#[test]
fn a_json_file_gets_the_entry_and_loses_it_again_with_every_other_byte_as_it_was() {
    let cases = [
        // Tabs, an odd order, a server of another maker, spaces nobody would write.
        "{\n\t\"theme\" : \"dark\",\n\t\"mcpServers\": {\n\t\t\"files\": {\"command\": \"fs\", \"args\": [\"}\", \"\\\"{\"]}\n\t},\n\t\"n\": 1.50\n}\n",
        "{\r\n    \"mcpServers\": {\r\n        \"a\": { \"command\": \"a\" }\r\n    }\r\n}\r\n",
        "{\"mcpServers\":{\"a\":{\"command\":\"a\"}},\"z\":[1,2]}",
        "{\n  \"other\": true\n}",
    ];
    for text in cases {
        let with = json_change(text, Doing::Write).expect("it is written");
        let read: Value = serde_json::from_str(&with).unwrap();
        assert_eq!(
            read[LIST][NAME],
            json!({"command": "/usr/bin/kasten-app", "args": ["--mcp", "--vault", "/v"]}),
            "{with}"
        );
        assert!(json_change(&with, Doing::Write).is_none(), "written once");
        let without = json_change(&with, Doing::Remove).expect("it is removed");
        if text.contains(LIST) {
            assert_eq!(without, text);
        } else {
            let left: Value = serde_json::from_str(&without).unwrap();
            assert_eq!(left, json!({"other": true, "mcpServers": {}}));
        }
        assert!(json_change(&without, Doing::Remove).is_none());
    }
}

#[test]
fn an_empty_file_gets_a_whole_one_and_an_entry_keeps_what_the_person_added_to_it() {
    let fresh = json_change("", Doing::Write).unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&fresh).unwrap(),
        crate::setup::mcp_config(&server(), "/v")
    );
    for empty in [
        "{}",
        "{\n}\n",
        "{\"mcpServers\": {}}",
        "{\n  \"mcpServers\": {\n  }\n}\n",
    ] {
        let text = json_change(empty, Doing::Write).unwrap();
        let read: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(read[LIST][NAME]["args"][2], "/v", "{text}");
    }
    let old = "{\n  \"mcpServers\": {\n    \"kasten\": {\n      \"command\": \"kasten-mcp\",\n      \"args\": [\"--vault\", \"/old\"],\n      \"timeout\": 60\n    }\n  }\n}\n";
    let new = json_change(old, Doing::Write).unwrap();
    let read: Value = serde_json::from_str(&new).unwrap();
    assert_eq!(read[LIST][NAME]["timeout"], 60);
    assert_eq!(read[LIST][NAME]["args"][2], "/v");
}

#[test]
fn codex_settings_keep_their_comments_and_order() {
    let text = "# mine\nmodel = \"o3\"   # the good one\n\n[mcp_servers.files]\ncommand = \"fs\"\n\n[profiles.fast]\nmodel = \"mini\"\n";
    let write = |text: &str, doing| changed(Target::Codex, doing, text, &server(), r"C:\Notes");
    let with = write(text, Doing::Write).unwrap().unwrap();
    for line in text.lines() {
        assert!(with.contains(line), "{line} in {with}");
    }
    let doc: DocumentMut = with.parse().unwrap();
    let ours = &doc[CODEX_LIST][NAME];
    assert_eq!(ours["command"].as_str(), Some("/usr/bin/kasten-app"));
    assert_eq!(ours["env"]["KASTEN_VAULT"].as_str(), Some(r"C:\Notes"));
    assert!(with.contains("[mcp_servers.kasten]") && !with.contains("[mcp_servers]"));
    assert!(
        write(&with, Doing::Write).unwrap().is_none(),
        "written once"
    );
    assert_eq!(write(&with, Doing::Remove).unwrap().unwrap(), text);
    assert!(write(text, Doing::Remove).unwrap().is_none());
    // Windows line ends stay, there and back.
    let windows = text.replace('\n', "\r\n");
    let with = write(&windows, Doing::Write).unwrap().unwrap();
    assert_eq!(with.matches('\n').count(), with.matches("\r\n").count());
    assert!(write(&with, Doing::Write).unwrap().is_none());
    assert_eq!(write(&with, Doing::Remove).unwrap().unwrap(), windows);
    // A file that says it in one line keeps doing so.
    let inline = "mcp_servers = { files = { command = \"fs\" } }\n";
    let with = write(inline, Doing::Write).unwrap().unwrap();
    assert!(with.parse::<DocumentMut>().is_ok(), "{with}");
    assert!(write("model = ", Doing::Write).is_err());
}

#[test]
fn an_entry_that_was_reached_over_http_becomes_one_that_starts_the_program() {
    let old = "{\n  \"mcpServers\": {\n    \"kasten\": {\n      \"type\": \"http\",\n      \"url\": \"http://127.0.0.1:4180/mcp\",\n      \"headers\": {\"Authorization\": \"Bearer x\"},\n      \"timeout\": 60\n    }\n  }\n}\n";
    let new: Value = serde_json::from_str(&json_change(old, Doing::Write).unwrap()).unwrap();
    assert_eq!(
        new[LIST][NAME],
        json!({"command": "/usr/bin/kasten-app", "args": ["--mcp", "--vault", "/v"], "timeout": 60})
    );
    let old = "[mcp_servers.kasten]\nurl = \"http://127.0.0.1:4180/mcp\"\nbearer_token_env_var = \"T\"\ntool_timeout_sec = 90\n";
    let new = changed(Target::Codex, Doing::Write, old, &server(), "/v")
        .unwrap()
        .unwrap();
    assert!(!new.contains("url") && !new.contains("bearer"), "{new}");
    assert!(new.contains("tool_timeout_sec = 90") && new.contains("command = "));
    assert!(new.contains("KASTEN_VAULT"));
}

#[test]
fn the_files_are_the_apps_own_and_one_that_cannot_be_read_is_left_alone() {
    let home = std::env::temp_dir().join(format!(
        "kasten-mcp-setup-{}",
        kasten_core::ulid_at(kasten_core::Instant::now().millis)
    ));
    let places = Places {
        home: home.clone(),
        settings: home.join("settings"),
        codex: None,
    };
    let go = |target, doing| run(&places, target, doing, &server(), "/v");
    for target in [Target::ClaudeDesktop, Target::Cursor, Target::Codex] {
        let said = go(target, Doing::Write).unwrap();
        let file = places.file(target).unwrap();
        assert!(said.contains(&file.display().to_string()), "{said}");
        assert!(go(target, Doing::Write).unwrap().contains("already"));
        go(target, Doing::Remove).unwrap();
        let left = std::fs::read_to_string(&file).unwrap();
        assert!(!left.contains(NAME), "{left}");
    }
    let file = places.file(Target::Cursor).unwrap();
    std::fs::write(&file, "{ // a comment\n}").unwrap();
    let said = go(Target::Cursor, Doing::Write).unwrap_err();
    assert!(said.contains("Nothing was changed"), "{said}");
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "{ // a comment\n}");
    // Claude Code keeps its list itself.
    let said = go(Target::ClaudeCode, Doing::Write).unwrap_err();
    assert!(
        said.contains("claude mcp add --scope user kasten"),
        "{said}"
    );
    let _ = std::fs::remove_dir_all(&home);
}
