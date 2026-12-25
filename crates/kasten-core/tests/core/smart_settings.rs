//! A smart page's settings: what `smart.yaml` may declare, and a person's
//! change of a value, which is one commit and one Undo in `data/settings.json`
//! and never loses anything that file held.

use crate::common::NOW;
use crate::smart_support::{
    DIR, PAGE, open, session, set_mode, smart, snapshot, there, undo_last, write,
};

use kasten_core::Kasten;
use kasten_core::agent::AgentOp;
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::smart::{SettingType, parse_manifest};
use serde_json::{Value, json};

const FILE: &str = "library/tracker.smart/data/settings.json";
const YAML: &str = "\
version: 1
title: Tracker   # kept as written
settings:
  - { key: heading, label: Title, type: text, default: My books }
  - { key: tag, label: Notes tagged, type: tag, default: book }
  - { key: goal, label: Goal, type: number, default: 12, min: 1, max: 100 }
  - { key: colour, label: Colour, type: color, default: green }
  - { key: show, label: Show, type: choice, options: [all, open] }
  - { key: done, label: Show done, type: toggle }
  - { key: until, label: Until, type: date }
  - { key: later, label: Later, type: gradient }
";

/// A vault with the standard smart page, which declares `YAML`'s settings.
fn page() -> (crate::common::TempVault, Kasten) {
    let (t, k) = open();
    smart(&t, &k);
    k.smart_write_file(
        &Actor::Human,
        PAGE,
        "smart.yaml",
        YAML.as_bytes(),
        None,
        NOW,
    )
    .unwrap();
    k.commit_edits().unwrap();
    (t, k)
}

fn set(k: &Kasten, key: &str, value: Value) -> Result<bool, String> {
    k.smart_set_setting(&Actor::Human, PAGE, key, Some(&value), NOW)
        .map(|written| written.changed)
        .map_err(|err| err.to_string())
}

fn value(k: &Kasten, key: &str) -> Value {
    let manifest = k.smart_manifest(PAGE).unwrap().unwrap();
    k.smart_settings(PAGE, &manifest)
        .into_iter()
        .find(|s| s.setting.key == key)
        .unwrap()
        .value
}

fn commits(k: &Kasten) -> usize {
    k.log(None, 1000).unwrap().len()
}

#[test]
fn a_value_is_kept_as_one_change_that_undo_takes_back() {
    let (t, k) = page();
    assert_eq!(value(&k, "tag"), json!("book"));
    let before = commits(&k);

    assert_eq!(set(&k, "tag", json!("#paper")), Ok(true));
    assert_eq!(commits(&k), before + 1);
    assert_eq!(value(&k, "tag"), json!("paper"));
    assert_eq!(set(&k, "tag", json!("novel")), Ok(true));
    // The same value again writes nothing and makes no commit.
    assert_eq!(set(&k, "tag", json!("novel")), Ok(false));
    assert_eq!(commits(&k), before + 2);

    undo_last(&k);
    assert_eq!(value(&k, "tag"), json!("paper"));
    // The manifest is as the page's maker wrote it.
    assert_eq!(snapshot(&t, DIR)["smart.yaml"], YAML.as_bytes());
}

#[test]
fn the_first_value_undone_takes_the_file_away_again() {
    let (t, k) = page();
    set(&k, "goal", json!(20)).unwrap();
    assert!(there(&t, FILE));
    undo_last(&k);
    assert!(!there(&t, FILE));
    assert_eq!(value(&k, "goal"), json!(12));
}

#[test]
fn nothing_goes_back_to_the_default() {
    let (_t, k) = page();
    // Nothing kept yet: nothing to write.
    let none = k.smart_set_setting(&Actor::Human, PAGE, "goal", None, NOW);
    assert!(!none.unwrap().changed);
    set(&k, "goal", json!(20)).unwrap();
    assert_eq!(value(&k, "goal"), json!(20));
    assert_eq!(set(&k, "goal", Value::Null), Ok(true));
    assert_eq!(value(&k, "goal"), json!(12));
}

#[test]
fn a_value_its_type_does_not_take_is_refused_and_nothing_is_written() {
    let (t, k) = page();
    let before = commits(&k);
    for (key, bad) in [
        ("heading", json!(3)),
        ("heading", json!("x".repeat(1001))),
        ("tag", json!("two words")),
        ("goal", json!(0)),
        ("goal", json!(101)),
        ("goal", json!("12")),
        ("colour", json!("#ff0000")),
        ("show", json!("some")),
        ("done", json!("yes")),
        ("until", json!("2026-02-31")),
        ("until", json!({"day": 1})),
        // Not declared, or of a type this version does not know.
        ("other", json!("x")),
        ("later", json!("x")),
        ("__proto__", json!("x")),
    ] {
        assert!(set(&k, key, bad.clone()).is_err(), "{key} took {bad}");
    }
    assert!(!there(&t, FILE));
    assert_eq!(commits(&k), before);
}

#[test]
fn every_other_key_of_the_file_stays() {
    let (t, k) = page();
    let held = json!({"zebra": {"deep": [1, 2.5]}, "tag": "novel", "removed": "x", "goal": 7});
    k.smart_write_file(
        &Actor::Human,
        PAGE,
        "data/settings.json",
        held.to_string().as_bytes(),
        Some(""),
        NOW,
    )
    .unwrap();
    set(&k, "tag", json!("paper")).unwrap();
    k.smart_set_setting(&Actor::Human, PAGE, "goal", None, NOW)
        .unwrap();
    let text = String::from_utf8(snapshot(&t, DIR)["data/settings.json"].clone()).unwrap();
    let now: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(
        now,
        json!({"zebra": {"deep": [1, 2.5]}, "tag": "paper", "removed": "x"})
    );
    let order: Vec<&String> = now.as_object().unwrap().keys().collect();
    assert_eq!(order, ["zebra", "tag", "removed"]);
}

#[test]
fn a_file_that_does_not_read_is_never_written_over() {
    for broken in ["{\"tag\": \"novel\",", "[1, 2]", "\"text\"", "\u{0}\u{1}"] {
        let (t, k) = page();
        k.smart_write_file(
            &Actor::Human,
            PAGE,
            "data/settings.json",
            broken.as_bytes(),
            Some(""),
            NOW,
        )
        .unwrap();
        let why = set(&k, "tag", json!("paper")).unwrap_err();
        assert!(why.contains("can't be read"), "{why}");
        assert!(set(&k, "tag", Value::Null).is_err());
        assert_eq!(
            snapshot(&t, DIR)["data/settings.json"],
            broken.as_bytes(),
            "the file was touched"
        );
        // The page still opens, with its defaults, and says what is wrong.
        assert_eq!(value(&k, "tag"), json!("book"));
        let problems = k.smart_read(PAGE).unwrap().problems;
        assert!(
            problems.iter().any(|p| p.contains("can't be read")),
            "{problems:?}"
        );
    }
}

#[test]
fn a_kept_value_the_type_no_longer_takes_gives_the_default_and_stays_in_the_file() {
    let (t, k) = page();
    k.smart_write_file(
        &Actor::Human,
        PAGE,
        "data/settings.json",
        b"{\"goal\": 5000, \"colour\": \"pink\"}",
        Some(""),
        NOW,
    )
    .unwrap();
    assert_eq!(value(&k, "goal"), json!(12));
    assert_eq!(value(&k, "colour"), json!("green"));
    set(&k, "done", json!(true)).unwrap();
    let text = String::from_utf8(snapshot(&t, DIR)["data/settings.json"].clone()).unwrap();
    assert!(text.contains("5000") && text.contains("pink"), "{text}");
}

#[test]
fn an_agent_cannot_use_the_persons_change_and_the_lock_holds_the_file() {
    let (t, k) = page();
    let agent = Actor::Agent {
        client: "claude-code".into(),
        session: "s1".into(),
    };
    assert!(
        k.smart_set_setting(&agent, PAGE, "tag", Some(&json!("x")), NOW)
            .is_err()
    );
    assert!(!there(&t, FILE));

    // Its own way, a write of the file, stops at the page's lock in every mode.
    k.set_meta(&Actor::Human, PAGE, "locked", Some("true"), NOW)
        .unwrap();
    for mode in [AgentMode::Balanced, AgentMode::Autonomous] {
        set_mode(&k, mode, &[]);
        let op: AgentOp = write(PAGE, "data/settings.json", "{\"tag\": \"x\"}", "");
        assert!(k.agent_run(&session(), &op, NOW).is_err());
    }
    assert!(!there(&t, FILE));
    // The lock is against agents: the person still sets their own page.
    assert_eq!(set(&k, "tag", json!("paper")), Ok(true));
}

#[test]
fn the_list_keeps_its_order_and_leaves_out_unknown_types() {
    let manifest = parse_manifest(YAML).unwrap();
    assert_eq!(manifest.validate(), Vec::<String>::new());
    let list = manifest.settings_list();
    let keys: Vec<&str> = list.iter().map(|s| s.key.as_str()).collect();
    assert_eq!(
        keys,
        ["heading", "tag", "goal", "colour", "show", "done", "until"]
    );
    assert_eq!(list[2].kind, SettingType::Number);
    assert_eq!(
        serde_json::to_value(&list[4]).unwrap(),
        json!({"key": "show", "label": "Show", "type": "choice", "options": ["all", "open"], "min": null, "max": null, "default": "all"})
    );
    // The type this version does not know is still in the manifest when it is written.
    let text = kasten_core::smart::manifest_text(&manifest).unwrap();
    assert!(text.contains("gradient"), "{text}");
}

#[test]
fn a_wrong_list_is_named_and_never_keeps_the_page_from_reading() {
    let problems = |yaml: &str| {
        parse_manifest(&format!("title: A\nsettings:\n{yaml}"))
            .unwrap()
            .validate()
    };
    for (yaml, words) in [
        ("  a: map\n", "must be a list"),
        ("  - text\n", "needs a key"),
        ("  - { key: 'a b', label: A, type: text }\n", "may only use"),
        (
            "  - { key: __proto__, label: A, type: text }\n",
            "may only use",
        ),
        ("  - { key: a, label: A }\n", "needs a type"),
        ("  - { key: a, type: text }\n", "needs a label"),
        ("  - { key: a, label: A, type: choice }\n", "options"),
        (
            "  - { key: a, label: A, type: number, min: 5, max: 2 }\n",
            "above its most",
        ),
        (
            "  - { key: a, label: A, type: color, default: pink }\n",
            "default",
        ),
        (
            "  - { key: a, label: A, type: text }\n  - { key: a, label: B, type: text }\n",
            "twice",
        ),
    ] {
        let found = problems(yaml);
        assert!(found.iter().any(|p| p.contains(words)), "{yaml}: {found:?}");
    }
    let many: String = (0..13)
        .map(|n| format!("  - {{ key: k{n}, label: K, type: text }}\n"))
        .collect();
    assert!(problems(&many).iter().any(|p| p.contains("at most 12")));
}
