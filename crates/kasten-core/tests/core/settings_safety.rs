//! A vault's settings survive a file that does not read: the vault opens with
//! the ones from before, agents are never given more room by it, and what the
//! file held is kept when a new one is written.

use crate::common;

use std::fs;
use std::path::{Path, PathBuf};

use common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;

/// What a slip of the hand leaves.
const DAMAGED: &str = "name: Mine\nagents:\n  mode: [review\n";

fn file(t: &TempVault) -> PathBuf {
    t.vault.root().join(".kasten/config.yaml")
}

/// A vault whose settings were chosen, are in history, and are damaged now.
fn damaged_after_use() -> TempVault {
    let t = dev_vault();
    fs::write(
        file(&t),
        "name: Mine\nagents:\n  mode: review\nplugins:\n  latex: true\n",
    )
    .unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    fs::write(file(&t), DAMAGED).unwrap();
    t
}

fn chosen(k: &Kasten) -> (String, AgentMode, bool) {
    let config = k.config();
    let mode = config.agent_mode_for(None);
    let latex = config.plugin_enabled("latex");
    (config.name, mode, latex)
}

fn copies(root: &Path) -> Vec<String> {
    let mut found: Vec<String> = fs::read_dir(root.join(".kasten"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| name.contains("unreadable"))
        .collect();
    found.sort();
    found
}

#[test]
fn a_damaged_file_leaves_the_settings_from_before_and_is_kept_when_they_change() {
    let t = damaged_after_use();
    let k = Kasten::open(t.vault.root()).unwrap();
    let mine = ("Mine".to_owned(), AgentMode::Review, true);
    assert_eq!(chosen(&k), mine);
    let told = k.notices().pop().unwrap();
    assert!(
        told.contains("config.yaml") && told.contains("before"),
        "{told}"
    );
    // Opening wrote nothing over it.
    assert_eq!(fs::read_to_string(file(&t)).unwrap(), DAMAGED);

    k.update_config(|config| {
        config.journal_template = Some("daily".to_owned());
        Ok(())
    })
    .unwrap();
    assert_eq!(copies(t.vault.root()), ["config.unreadable.yaml"]);
    let kept = file(&t).with_file_name("config.unreadable.yaml");
    assert_eq!(fs::read_to_string(kept).unwrap(), DAMAGED);
    let told = k.notices().pop().unwrap();
    assert!(told.contains(".kasten/config.unreadable.yaml"), "{told}");

    let again = Kasten::open(t.vault.root()).unwrap();
    assert_eq!(chosen(&again), mine);
    assert_eq!(again.config().journal_template.as_deref(), Some("daily"));
    assert!(again.notices().is_empty());
}

#[test]
fn every_way_to_change_a_setting_keeps_what_a_damaged_file_held() {
    let t = damaged_after_use();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.set_config(k.config()).unwrap();
    for (number, turn) in [false, true].into_iter().enumerate() {
        // Another slip, with other words in it.
        let slip = format!("{DAMAGED}# {number}\n");
        fs::write(file(&t), &slip).unwrap();
        k.set_plugin_enabled(&Actor::Human, "latex", turn, NOW)
            .unwrap();
        let kept = format!("config.unreadable-{}.yaml", number + 2);
        assert_eq!(
            fs::read_to_string(file(&t).with_file_name(kept)).unwrap(),
            slip
        );
        assert_eq!(chosen(&k), ("Mine".to_owned(), AgentMode::Review, turn));
    }
}

/// A program that stopped while writing the file leaves it empty; a slip in a
/// file manager leaves none.
#[test]
fn an_empty_or_missing_file_leaves_the_settings_from_before_too() {
    let mine = ("Mine".to_owned(), AgentMode::Review, true);
    for left in [Some(""), Some("\u{feff}\r\n"), None] {
        let t = damaged_after_use();
        match left {
            Some(text) => fs::write(file(&t), text).unwrap(),
            None => fs::remove_file(file(&t)).unwrap(),
        }
        let k = Kasten::open(t.vault.root()).unwrap();
        assert_eq!(chosen(&k), mine, "{left:?}");
        let told = k.notices().pop().unwrap();
        assert!(told.contains("before"), "{told}");
        // That empty file goes into history, and says nothing there either.
        k.commit_external().unwrap();
        drop(k);
        let k = Kasten::open(t.vault.root()).unwrap();
        assert_eq!(chosen(&k), mine, "{left:?}, opened again");

        k.update_config(|config| {
            config.journal_template = Some("daily".to_owned());
            Ok(())
        })
        .unwrap();
        let again = Kasten::open(t.vault.root()).unwrap();
        assert_eq!(chosen(&again), mine);
        assert!(again.notices().is_empty());
    }
}

#[test]
fn an_undo_that_takes_the_settings_away_does() {
    let t = dev_vault();
    let _ = fs::remove_file(file(&t));
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    fs::write(file(&t), "agents:\n  mode: review\n").unwrap();
    k.commit_external().unwrap();
    let made = k.log(None, 1).unwrap()[0].id.clone();
    k.undo_commit(&made, NOW).unwrap();
    assert!(!file(&t).exists());
    let usual = kasten_core::Config::default().agent_mode_for(None);
    assert_eq!(k.config().agent_mode_for(None), usual);
    let k = Kasten::open(t.vault.root()).unwrap();
    assert_eq!(k.config().agent_mode_for(None), usual);
    assert!(k.notices().is_empty());
}

#[test]
fn a_file_that_cannot_be_changed_key_by_key_is_kept_beside_the_new_one() {
    let t = dev_vault();
    // All on one line, which is YAML too.
    let old = "{name: Mine, mine_alone: 1, agents: {mode: review}}\n";
    fs::write(file(&t), old).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.update_config(|config| {
        config.journal_template = Some("daily".to_owned());
        Ok(())
    })
    .unwrap();
    assert_eq!(copies(t.vault.root()), ["config.unreadable.yaml"]);
    let kept = file(&t).with_file_name("config.unreadable.yaml");
    assert_eq!(fs::read_to_string(kept).unwrap(), old);
    assert_eq!(k.config().name, "Mine");
}

#[test]
fn settings_that_turned_empty_come_back_from_the_cache() {
    // No history to look in: the vault never had one.
    for left in [Some(""), Some(" \n\n"), Some(DAMAGED), None] {
        let t = dev_vault();
        fs::write(file(&t), "name: Mine\nagents:\n  mode: review\n").unwrap();
        drop(Kasten::open(t.vault.root()).unwrap());
        match left {
            Some(text) => fs::write(file(&t), text).unwrap(),
            None => fs::remove_file(file(&t)).unwrap(),
        }
        let k = Kasten::open(t.vault.root()).unwrap();
        assert_eq!(chosen(&k).0, "Mine", "{left:?}");
        assert_eq!(chosen(&k).1, AgentMode::Review);
        assert!(k.notices()[0].contains("before"), "{:?}", k.notices());
        // A small change does not put the defaults in the file.
        k.update_config(|config| {
            config.journal_template = Some("daily".to_owned());
            Ok(())
        })
        .unwrap();
        let k = Kasten::open(t.vault.root()).unwrap();
        assert_eq!(chosen(&k).1, AgentMode::Review, "{left:?}");
        assert!(k.notices().is_empty());
    }
}

#[test]
fn settings_that_turned_empty_come_back_from_history_when_the_cache_is_gone() {
    // As at the first start after an update from a version that kept none.
    for left in [Some(""), Some(" \n\n"), None] {
        let t = dev_vault();
        fs::write(
            file(&t),
            "name: Mine\nagents:\n  mode: review\nguardrails:\n  max_trash_per_session: 2\n",
        )
        .unwrap();
        Kasten::open(t.vault.root())
            .unwrap()
            .start_history()
            .unwrap();
        fs::remove_dir_all(t.vault.root().join(".kasten/cache")).unwrap();
        match left {
            Some(text) => fs::write(file(&t), text).unwrap(),
            None => fs::remove_file(file(&t)).unwrap(),
        }
        for _ in 0..2 {
            let k = Kasten::open(t.vault.root()).unwrap();
            assert_eq!(chosen(&k).0, "Mine", "{left:?}");
            assert_eq!(chosen(&k).1, AgentMode::Review);
            assert_eq!(k.config().guardrails.max_trash_per_session, 2);
            assert!(k.notices()[0].contains("before"), "{:?}", k.notices());
            assert!(k.config_problem().is_some());
            // The emptied file goes into history as the next entry, and the
            // settings stay.
            k.commit_external().unwrap();
        }
        let k = Kasten::open(t.vault.root()).unwrap();
        k.write_settings_again().unwrap();
        let k = Kasten::open(t.vault.root()).unwrap();
        assert_eq!(chosen(&k).1, AgentMode::Review);
        assert!(k.notices().is_empty());
    }
}

#[test]
fn an_empty_settings_file_with_nothing_from_before_has_agents_ask_first() {
    let t = dev_vault();
    fs::write(file(&t), "").unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert_eq!(k.config().agent_mode_for(None), AgentMode::Review);
    assert!(k.notices()[0].contains("agents ask"), "{:?}", k.notices());
    // The status bar says so for as long as it lasts.
    let told = |k: &Kasten| k.activity(1).settings;
    assert!(told(&k).unwrap().contains("is empty"));
    fs::write(file(&t), "name: Mine\n").unwrap();
    assert_eq!(told(&Kasten::open(t.vault.root()).unwrap()), None);
    // A folder that never had settings is no vault gone wrong.
    let t = dev_vault();
    fs::remove_file(file(&t)).unwrap();
    for _ in 0..2 {
        let k = Kasten::open(t.vault.root()).unwrap();
        assert!(k.notices().is_empty(), "{:?}", k.notices());
        let _ = k.start_history();
    }
}

#[test]
fn without_settings_from_before_agents_ask_first() {
    let t = dev_vault();
    fs::write(file(&t), DAMAGED).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert_eq!(k.config().agent_mode_for(None), AgentMode::Review);
    let told = k.notices().pop().unwrap();
    assert!(told.contains("agents ask"), "{told}");
}

#[test]
fn settings_that_cannot_be_read_now_are_never_written_over() {
    let t = damaged_after_use();
    // A folder in its place cannot be read as a file, whoever asks.
    fs::remove_file(file(&t)).unwrap();
    fs::create_dir(file(&t)).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert_eq!(chosen(&k), ("Mine".to_owned(), AgentMode::Review, true));
    let refused = k.set_config(k.config()).unwrap_err().to_string();
    assert!(refused.contains("could not be read"), "{refused}");
    assert!(file(&t).is_dir() && copies(t.vault.root()).is_empty());
}

#[test]
fn a_newer_version_s_settings_are_left_alone_though_they_do_not_read_here() {
    let t = dev_vault();
    let newer = "name: Mine\nformat: 9 # from the future\nagents: [a, new, shape]\n";
    fs::write(file(&t), newer).unwrap();
    let refused = Kasten::open(t.vault.root()).err().unwrap().to_string();
    assert!(refused.contains("format 9"), "{refused}");
    assert_eq!(fs::read_to_string(file(&t)).unwrap(), newer);
}

#[test]
fn an_ignore_file_in_another_encoding_keeps_its_bytes() {
    let t = dev_vault();
    // "café/" as an old Windows tool writes it.
    let theirs = b"caf\xe9/\r\n*.log";
    fs::write(t.vault.root().join(".gitignore"), theirs).unwrap();
    Kasten::open(t.vault.root())
        .unwrap()
        .start_history()
        .unwrap();
    let now = fs::read(t.vault.root().join(".gitignore")).unwrap();
    assert!(now.starts_with(theirs));
    assert!(String::from_utf8_lossy(&now).contains("\n.kasten/cache/"));
}
