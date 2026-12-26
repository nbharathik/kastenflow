//! Agent settings from another computer that let agents do more wait for a
//! person's yes on this one.

use std::fs;
use std::sync::Barrier;

use kasten_core::config::Config;
use kasten_core::config_keys::AgentMode;
use kasten_core::{Kasten, history::Actor};

use crate::common::{NOW, dev_vault};
use crate::get_latest::{Two, at, page, two_computers};
use crate::git_folder_trust::kept_here;

fn with_mode(k: &Kasten, mode: AgentMode) {
    k.update_config(|c| {
        c.agents.get_or_insert_default().mode = Some(mode);
        Ok(())
    })
    .unwrap();
}

fn mode(k: &Kasten) -> AgentMode {
    k.config().agent_mode_for(None)
}

fn in_file(k: &Kasten) -> AgentMode {
    Config::load(k.root()).unwrap().agent_mode_for(None)
}

/// The first computer sets `mode`, and the second gets it.
fn sent(two: &Two, to: AgentMode, minute: u64) -> bool {
    with_mode(&two.a, to);
    two.a.commit_external().unwrap();
    two.a.push(at(minute).millis).unwrap();
    two.b.commit_external().unwrap();
    two.b.get_latest(at(minute)).unwrap().agents_freer
}

#[test]
fn freer_settings_wait_for_a_yes_here_and_stricter_ones_hold_at_once() {
    kept_here();
    let two = two_computers();
    assert!(sent(&two, AgentMode::Autonomous, 1));
    assert_eq!(mode(&two.b), AgentMode::Balanced);
    assert_eq!(in_file(&two.b), AgentMode::Autonomous);
    assert_eq!(
        two.b.agents_waiting(),
        ["Agents work in Autonomous instead of Balanced"]
    );
    // Another program on this computer, and the next start, say the same.
    let again = Kasten::open(two.b.root()).unwrap();
    assert_eq!(mode(&again), AgentMode::Balanced);

    // A change of something else, also through a copy of what is in force,
    // answers nothing and sends nothing back.
    let mut config = two.b.config();
    config.name = "Mine".into();
    two.b.set_config(config).unwrap();
    two.b
        .update_config(|c| {
            c.language = Some("de".into());
            Ok(())
        })
        .unwrap();
    assert_eq!(mode(&two.b), AgentMode::Balanced);
    assert_eq!(in_file(&two.b), AgentMode::Autonomous);

    // Allowed: here, and in a program that was open meanwhile.
    two.b.allow_agents_waiting().unwrap();
    assert_eq!(mode(&two.b), AgentMode::Autonomous);
    assert!(two.b.agents_waiting().is_empty());
    std::thread::sleep(std::time::Duration::from_millis(150));
    assert_eq!(mode(&again), AgentMode::Autonomous);
}

#[test]
fn a_stricter_setting_that_comes_later_leaves_nothing_waiting() {
    kept_here();
    let two = two_computers();
    assert!(sent(&two, AgentMode::Autonomous, 1));
    assert!(!sent(&two, AgentMode::Review, 2));
    assert_eq!(mode(&two.b), AgentMode::Review);
    assert!(two.b.agents_waiting().is_empty());
    // Set freer here afterwards, it is this computer's own word.
    with_mode(&two.b, AgentMode::Autonomous);
    assert_eq!(mode(&two.b), AgentMode::Autonomous);
}

#[test]
fn a_mode_set_here_is_an_answer_too() {
    kept_here();
    let two = two_computers();
    assert!(sent(&two, AgentMode::Autonomous, 1));
    with_mode(&two.b, AgentMode::Review);
    assert_eq!(in_file(&two.b), AgentMode::Review);
    with_mode(&two.b, AgentMode::Autonomous);
    assert_eq!(mode(&two.b), AgentMode::Autonomous);
}

#[test]
fn a_restored_vault_asks_as_well_and_what_it_hides_stays_hidden() {
    kept_here();
    let two = two_computers();
    fs::write(
        two.b.root().join(".kasten/config.yaml"),
        "name: Restored\nagents:\n  mode: autonomous\n  hidden:\n    library: true\n",
    )
    .unwrap();
    two.b.hold_restored_agents().unwrap();
    assert_eq!(mode(&two.b), AgentMode::Balanced);
    let hidden = two.b.config().agents.unwrap().hidden;
    assert_eq!(hidden.get("library").and_then(|v| v.as_bool()), Some(true));
    // It stays an ordinary vault meanwhile.
    two.b.create(&Actor::Human, &page("After"), NOW).unwrap();
}

#[test]
fn what_waits_in_one_vault_is_kept_when_others_change_at_the_same_moment() {
    kept_here();
    let copies: Vec<_> = (0..6).map(|_| dev_vault()).collect();
    let all: Vec<_> = copies
        .iter()
        .map(|t| Kasten::open(t.vault.root()).unwrap())
        .collect();
    for k in &all {
        with_mode(k, AgentMode::Autonomous);
    }
    for _ in 0..3 {
        let together = Barrier::new(all.len());
        std::thread::scope(|s| {
            for k in &all {
                s.spawn(|| {
                    together.wait();
                    k.hold_restored_agents().unwrap();
                });
            }
        });
        for k in &all {
            // As the next start has it: from what is kept, not from memory.
            let again = Kasten::open(k.root()).unwrap();
            assert_eq!(mode(&again), AgentMode::Balanced);
            k.allow_agents_waiting().unwrap();
        }
    }
}
