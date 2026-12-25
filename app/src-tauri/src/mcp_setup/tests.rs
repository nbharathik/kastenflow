use std::path::PathBuf;

use serde_json::{Value, json};

use super::claude::{add_args, check_add, state_from};
use super::edit::{Found, Launch, codex_found, codex_merge, json_entry, json_found, json_merge};
use super::paths::{FileApp, Homes};
use super::{codex_without, connect_file, disconnect_file, file_info, write_whole};

fn launch() -> Launch {
    Launch {
        exe: r"C:\Program Files\KastenFlow\KastenFlow.exe".to_owned(),
        vault: r"C:\Users\me\Notes".to_owned(),
    }
}

/// A folder of its own for one test, under the system's temporary folder.
struct Scratch(PathBuf);

impl Scratch {
    fn new(name: &str) -> Scratch {
        let dir =
            std::env::temp_dir().join(format!("kasten-mcp-setup-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        Scratch(dir)
    }

    fn homes(&self) -> Homes {
        Homes {
            home: self.0.join("home"),
            roaming: Some(self.0.join("roaming")),
            codex_home: None,
        }
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn json_merge_adds_the_entry_and_keeps_everything_else_in_order() {
    let before = r#"{"theme":"dark","mcpServers":{"other":{"command":"x"}},"zoom":1}"#;
    let after = json_merge(Some(before), "mcpServers", &json_entry(&launch(), false)).unwrap();
    let value: Value = serde_json::from_str(&after).unwrap();
    let keys: Vec<&String> = value.as_object().unwrap().keys().collect();
    assert_eq!(keys, ["theme", "mcpServers", "zoom"]);
    assert_eq!(value["mcpServers"]["other"], json!({ "command": "x" }));
    assert_eq!(
        value["mcpServers"]["kasten"]["args"],
        json!(["--mcp", "--vault", r"C:\Users\me\Notes"])
    );
    assert_eq!(
        json_found(Some(&after), "mcpServers", &launch()),
        Found::Same
    );
}

#[test]
fn json_merge_makes_a_file_from_nothing_and_replaces_an_old_entry() {
    let fresh = json_merge(None, "servers", &json_entry(&launch(), true)).unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&fresh).unwrap()["servers"]["kasten"]["type"],
        "stdio"
    );
    let old = r#"{"mcpServers":{"kasten":{"command":"C:\\old\\KastenFlow.exe","args":["--mcp"]}}}"#;
    assert_eq!(json_found(Some(old), "mcpServers", &launch()), Found::Other);
    let next = json_merge(Some(old), "mcpServers", &json_entry(&launch(), false)).unwrap();
    assert_eq!(
        json_found(Some(&next), "mcpServers", &launch()),
        Found::Same
    );
    assert_eq!(json_found(Some("{}"), "mcpServers", &launch()), Found::None);
}

#[test]
fn json_merge_leaves_a_file_with_comments_alone() {
    let commented = "{\n  // my servers\n  \"servers\": {}\n}";
    assert!(json_merge(Some(commented), "servers", &json_entry(&launch(), true)).is_err());
    assert!(
        json_merge(
            Some(r#"{"servers": []}"#),
            "servers",
            &json_entry(&launch(), true)
        )
        .is_err()
    );
}

#[test]
fn codex_merge_replaces_only_kastenflows_tables() {
    let before = "model = \"o4\"\n\n[mcp_servers.kasten]\ncommand = \"old\"\n\n[mcp_servers.kasten.env]\nKASTEN_VAULT = \"x\"\n\n[mcp_servers.other]\ncommand = \"y\"\n";
    assert_eq!(codex_found(Some(before), &launch()), Found::Other);
    let after = codex_merge(Some(before), &launch()).unwrap();
    assert!(after.starts_with(
        "model = \"o4\"\n\n[mcp_servers.other]\ncommand = \"y\"\n\n[mcp_servers.kasten]\n"
    ));
    assert!(after.contains(r#"command = "C:\\Program Files\\KastenFlow\\KastenFlow.exe""#));
    assert!(after.contains(r#"KASTEN_VAULT = "C:\\Users\\me\\Notes""#));
    assert!(!after.contains("old"));
    assert_eq!(codex_found(Some(&after), &launch()), Found::Same);
    // Run again, nothing changes.
    assert_eq!(codex_merge(Some(&after), &launch()).unwrap(), after);
    assert_eq!(codex_found(None, &launch()), Found::None);
}

#[test]
fn connecting_writes_the_file_and_keeps_the_original_once() {
    let scratch = Scratch::new("write");
    let homes = scratch.homes();
    let file = FileApp::Cursor.file(&homes);
    // Not installed: nothing is made.
    assert_eq!(
        file_info(FileApp::Cursor, &homes, &launch()).state,
        "missing"
    );
    assert!(connect_file(FileApp::Cursor, &homes, &launch()).is_err());
    assert!(!file.parent().unwrap().exists());

    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(&file, r#"{"mcpServers":{"other":{"command":"x"}}}"#).unwrap();
    assert_eq!(file_info(FileApp::Cursor, &homes, &launch()).state, "ready");
    let said = connect_file(FileApp::Cursor, &homes, &launch()).unwrap();
    assert!(said.contains("before-kastenflow"), "{said}");
    assert_eq!(
        file_info(FileApp::Cursor, &homes, &launch()).state,
        "connected"
    );
    let kept = file.with_file_name("mcp.json.before-kastenflow");
    assert_eq!(
        std::fs::read_to_string(&kept).unwrap(),
        r#"{"mcpServers":{"other":{"command":"x"}}}"#
    );

    // Another vault later: the first copy stays as it was, and nothing is left over from the write.
    let other = Launch {
        vault: r"D:\Work".to_owned(),
        ..launch()
    };
    assert_eq!(file_info(FileApp::Cursor, &homes, &other).state, "other");
    connect_file(FileApp::Cursor, &homes, &other).unwrap();
    assert_eq!(
        std::fs::read_to_string(&kept).unwrap(),
        r#"{"mcpServers":{"other":{"command":"x"}}}"#
    );
    assert!(!file.with_file_name("mcp.json.kastenflow-new").exists());
    assert!(
        connect_file(FileApp::Cursor, &homes, &other)
            .unwrap()
            .contains("already")
    );
}

#[test]
fn a_file_with_comments_is_not_touched() {
    let scratch = Scratch::new("comments");
    let homes = scratch.homes();
    let file = FileApp::VsCode.file(&homes);
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    let text = "{\n  // mine\n  \"servers\": {}\n}\n";
    std::fs::write(&file, text).unwrap();
    assert!(connect_file(FileApp::VsCode, &homes, &launch()).is_err());
    assert_eq!(std::fs::read_to_string(&file).unwrap(), text);
    assert!(!file.with_file_name("mcp.json.before-kastenflow").exists());
}

#[test]
fn connecting_and_disconnecting_leaves_every_other_byte_as_it_was() {
    let scratch = Scratch::new("and-back");
    let homes = scratch.homes();
    for (app, text) in [
        (
            FileApp::Cursor,
            "{\n\t\"n\" : 1.50,\n\t\"mcpServers\": {\n\t\t\"other\": {\"command\": \"x\"}\n\t}\n}",
        ),
        (
            FileApp::Codex,
            "# mine\nmodel = \"o4\"   # the good one\n\n[mcp_servers.other]\ncommand = \"y\"\n",
        ),
        (
            FileApp::Codex,
            "model = \"o4\"\r\n\r\n[mcp_servers.other]\r\ncommand = \"y\"\r\n",
        ),
    ] {
        let file = app.file(&homes);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(&file, text).unwrap();
        connect_file(app, &homes, &launch()).unwrap();
        assert_eq!(file_info(app, &homes, &launch()).state, "connected");
        let said = disconnect_file(app, &homes).unwrap();
        assert!(said.starts_with("Disconnected"), "{said}");
        assert_eq!(std::fs::read_to_string(&file).unwrap(), text);
        assert_eq!(file_info(app, &homes, &launch()).state, "ready");
        assert!(
            disconnect_file(app, &homes)
                .unwrap()
                .contains("not connected")
        );
    }
}

/// Every way the entry is written, merged: one `kasten` server is left, the other servers and lines stay, and a second run changes nothing.
fn merged(before: &str) -> String {
    let after = codex_merge(Some(before), &launch()).unwrap();
    assert_eq!(codex_found(Some(&after), &launch()), Found::Same, "{after}");
    assert_eq!(codex_merge(Some(&after), &launch()).unwrap(), after);
    assert_eq!(after.matches("kasten]").count(), 1, "{after}");
    assert!(!after.contains("old"), "{after}");
    after
}

#[test]
fn codex_merge_handles_an_entry_written_inline_under_mcp_servers() {
    let before = "model = \"o4\"\n\n[mcp_servers]\nkasten = { command = \"old\", args = [\"--mcp\"] }\nother = { command = \"y\" }\n";
    assert_eq!(codex_found(Some(before), &launch()), Found::Other);
    let after = merged(before);
    assert!(
        after.starts_with(
            "model = \"o4\"\n\n[mcp_servers]\nother = { command = \"y\" }\n\n[mcp_servers.kasten]\n"
        ),
        "{after}"
    );
}

#[test]
fn codex_merge_handles_dotted_keys_even_over_several_lines() {
    let before = "mcp_servers.kasten.command = \"old\"\nmcp_servers.kasten.args = [\n  \"--mcp\",\n  [1, 2],\n]\nmodel = \"o4\"\n[mcp_servers.other]\ncommand = \"y\"\n";
    let after = merged(before);
    assert!(
        after.starts_with(
            "model = \"o4\"\n[mcp_servers.other]\ncommand = \"y\"\n\n[mcp_servers.kasten]\n"
        ),
        "{after}"
    );
    // The same under a [mcp_servers] header, and a quoted key.
    let under = "[mcp_servers]\nkasten.command = \"old\"\n\"kasten\".args = [\"old\"]\nother.command = \"y\"\n";
    assert!(merged(under).contains("other.command = \"y\""));
    merged("mcp_servers.\"kasten\" = { command = \"old\" }\n");
}

#[test]
fn codex_merge_keeps_the_comments_above_the_next_table_and_lines_in_arrays_of_arrays() {
    let before = "[mcp_servers.kasten]\ncommand = \"old\"\n\n# my other server\n# keep this\n[mcp_servers.other]\ncommand = \"y\"\nmatrix = [\n[1, 2],\n[3, 4],\n]\n";
    let after = merged(before);
    assert!(after.starts_with("# my other server\n# keep this\n[mcp_servers.other]\ncommand = \"y\"\nmatrix = [\n[1, 2],\n[3, 4],\n]\n\n[mcp_servers.kasten]\n"), "{after}");
}

#[test]
fn what_is_set_for_the_server_besides_stays_when_it_is_connected_again() {
    let set = "\n[mcp_servers.kasten.tools.\"add tags\"]\napproval_mode = \"approve\"\n";
    let first = codex_merge(None, &launch()).unwrap();
    let mine = first.replace("args =", "startup_timeout_sec = 20 # slow disk\nargs =");
    let mine = format!("{mine}MINE = \"1\"\n{set}");
    // Allowing a tool for good does not make it another vault's server.
    assert_eq!(codex_found(Some(&mine), &launch()), Found::Same);
    assert_eq!(codex_merge(Some(&mine), &launch()).unwrap(), mine);
    let other = Launch {
        vault: r"D:\Work".to_owned(),
        ..launch()
    };
    assert_eq!(codex_found(Some(&mine), &other), Found::Other);
    let moved = codex_merge(Some(&mine), &other).unwrap();
    assert_eq!(codex_found(Some(&moved), &other), Found::Same, "{moved}");
    for kept in [
        "startup_timeout_sec = 20 # slow disk\n",
        "tools.\"add tags\".approval_mode = \"approve\"\n",
        "KASTEN_VAULT = \"D:\\\\Work\"\nMINE = \"1\"\n",
    ] {
        assert!(moved.contains(kept), "{moved}");
    }
    assert!(codex_without(&moved).unwrap().is_empty());
}

#[test]
fn codex_settings_with_windows_line_endings_keep_them() {
    let before = "model = \"o4\"\r\n\r\n[mcp_servers.other]\r\ncommand = \"y\"\r\n";
    let after = codex_merge(Some(before), &launch()).unwrap();
    assert!(!after.replace("\r\n", "").contains('\n'), "{after:?}");
    assert_eq!(codex_found(Some(&after), &launch()), Found::Same);
    assert_eq!(codex_without(&after).unwrap(), before);
}

#[test]
fn codex_merge_refuses_what_it_cannot_change_safely_and_the_file_is_left_alone() {
    let before = "mcp_servers = { kasten = { command = \"old\" }, other = { command = \"y\" } }\n";
    let said = codex_merge(Some(before), &launch()).unwrap_err();
    assert!(said.contains("left the file as it is"), "{said}");
    assert_eq!(codex_found(Some(before), &launch()), Found::Other);

    let scratch = Scratch::new("codex-inline");
    let homes = scratch.homes();
    let file = FileApp::Codex.file(&homes);
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(&file, before).unwrap();
    let said = connect_file(FileApp::Codex, &homes, &launch()).unwrap_err();
    assert!(said.contains("left the file as it is"), "{said}");
    assert_eq!(std::fs::read_to_string(&file).unwrap(), before);
    assert!(
        !file
            .with_file_name("config.toml.before-kastenflow")
            .exists()
    );
}

#[test]
fn a_failed_write_leaves_no_temporary_file_and_a_link_is_not_replaced() {
    let scratch = Scratch::new("failed-write");
    // The target is a folder, so moving the new file onto it fails: the temporary file must not stay.
    let target = scratch.0.join("config.toml");
    std::fs::create_dir_all(&target).unwrap();
    assert!(write_whole(&target, "x").is_err());
    assert!(!scratch.0.join("config.toml.kastenflow-new").exists());

    // A link (where the platform lets a test make one) is refused and still a link to the same text.
    let real = scratch.0.join("real.json");
    std::fs::write(&real, "{}").unwrap();
    let link = scratch.0.join("link.json");
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(&real, &link).unwrap();
        let said = write_whole(&link, "{\"a\":1}").unwrap_err().to_string();
        assert!(said.contains("link"), "{said}");
        assert!(
            std::fs::symlink_metadata(&link)
                .unwrap()
                .file_type()
                .is_symlink()
        );
        assert_eq!(std::fs::read_to_string(&real).unwrap(), "{}");
        assert!(!scratch.0.join("link.json.kastenflow-new").exists());
    }
    #[cfg(not(unix))]
    let _ = link;
}

#[test]
fn claude_add_arguments_keep_paths_with_spaces_whole() {
    let spaced = Launch {
        exe: r"C:\Program Files\Kasten Flow\KastenFlow.exe".to_owned(),
        vault: r"C:\My Notes\it's mine".to_owned(),
    };
    let args = add_args(&spaced);
    assert_eq!(args[..6], ["mcp", "add", "--scope", "user", "kasten", "--"]);
    assert_eq!(args[6], spaced.exe);
    assert_eq!(args[7..], ["--mcp", "--vault", r"C:\My Notes\it's mine"]);
}

#[test]
fn a_batch_file_that_would_refuse_the_path_is_found_before_the_old_entry_is_removed() {
    let shim = std::path::Path::new(r"C:\Users\me\AppData\Roaming\npm\claude.cmd");
    let program = std::path::Path::new(r"C:\Users\me\.local\bin\claude.exe");
    assert!(check_add(shim, &add_args(&launch())).is_ok());
    for bad in [r"D:\R&D", "100%", "a^b", "wow!", "say \"hi\"", "a|b", "a<b"] {
        let vault = Launch {
            vault: bad.to_owned(),
            ..launch()
        };
        let said = check_add(shim, &add_args(&vault)).unwrap_err();
        assert!(said.contains("Nothing was changed"), "{bad}: {said}");
        assert!(
            check_add(program, &add_args(&vault)).is_ok(),
            "an .exe takes {bad}"
        );
    }
    let exe = Launch {
        exe: r"C:\A&B\KastenFlow.exe".to_owned(),
        ..launch()
    };
    assert!(check_add(shim, &add_args(&exe)).is_err());
}

#[test]
fn claude_mcp_get_is_read_for_this_program_and_vault() {
    let said = "kasten:\n  Scope: User config\n  Command: C:\\Program Files\\KastenFlow\\KastenFlow.exe\n  Args: --mcp --vault C:\\Users\\me\\Notes\n";
    assert_eq!(state_from(Some(0), said, &launch()), "connected");
    assert_eq!(
        state_from(
            Some(0),
            "Command: kasten-mcp\nArgs: --vault D:\\Work",
            &launch()
        ),
        "other"
    );
    assert_eq!(
        state_from(Some(1), "No MCP server found with name: kasten", &launch()),
        "ready"
    );
}

#[test]
fn codex_starts_the_program_and_no_longer_asks_an_address() {
    let old = "[mcp_servers.kasten]\nurl = \"http://127.0.0.1:1/mcp\"\nbearer_token_env_var = \"T\"\ntool_timeout_sec = 90\n";
    let new = codex_merge(Some(old), &launch()).unwrap();
    assert!(!new.contains("url") && !new.contains("bearer"), "{new}");
    assert!(new.contains("tool_timeout_sec = 90"), "{new}");
}
