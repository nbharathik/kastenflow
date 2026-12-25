//! A vault that comes from someone else (a zip, a clone, a synced folder) arrives
//! with its smart pages switched on, because the switch is vault data. Its pages
//! still wait until a person has allowed them on this computer, once for the
//! vault; the choice is kept in the app's data folder, by vault, like the rest.

use std::fs;

use kasten_core::Instant;

use super::smart;
use super::trust::fresh;
use crate::smart::settings;
use crate::smart::trust::{allow_run, may_open, trust};

const WORDS: &str = "This vault has pages that run code. Allow them on this computer?";

#[test]
fn a_vault_with_the_switch_on_and_no_say_from_this_computer_runs_no_page_until_allowed() {
    // The fixture turned the plugin on in the vault, as a copied vault arrives.
    let s = smart();
    let k = s.k();
    let dir = fresh("vault-gate");
    let now = Instant::now();
    let note = k.read(&s.path).unwrap();
    assert!(k.config().plugin_enabled("smart"));

    // A page a person made, the empty permission folder: it waits, and says why.
    let t = trust(k, &note, Some(&dir), now);
    assert!(t.vault_blocked && t.needs_allow && !t.allowed, "{t:?}");
    assert_eq!(t.made_by, None);
    assert_eq!(may_open(k, &note, Some(&dir), now).unwrap_err(), WORDS);
    // No folder to keep a choice in (no vault open) is no permission either.
    assert!(trust(k, &note, None, now).vault_blocked);
    assert_eq!(may_open(k, &note, None, now).unwrap_err(), WORDS);

    // One person's click allows the vault here; the pages then open.
    allow_run(k, &note, &dir, None).unwrap();
    let t = trust(k, &note, Some(&dir), now);
    assert!(!t.vault_blocked && !t.needs_allow, "{t:?}");
    assert!(may_open(k, &note, Some(&dir), now).is_ok());
    assert!(settings::vault_allowed(Some(&dir)));
    // It was kept: a fresh read of the folder says the same.
    assert!(!trust(k, &k.read(&s.path).unwrap(), Some(&dir), now).vault_blocked);
}

#[test]
fn allowing_the_vault_says_nothing_of_the_page_an_agent_made_in_it() {
    let s = smart();
    let k = s.k();
    let now = Instant::now();
    super::set_mode(k, kasten_core::config_keys::AgentMode::Review, &[]);
    let (path, _) = super::trust::made_by(k, &super::trust::agent("claude-code"), "Agent tracker");
    let dir = fresh("vault-then-page");
    let note = k.read(&path).unwrap();
    // The vault alone: the page still waits, for its own reason.
    settings::set_vault_allowed(&dir).unwrap();
    let t = trust(k, &note, Some(&dir), now);
    assert!(!t.vault_blocked && t.needs_allow && !t.allowed, "{t:?}");
    assert_eq!(t.made_by.as_deref(), Some("claude-code"));
    // Its own click covers the page and (the person has said yes to running code here) the vault.
    let other = fresh("page-first");
    allow_run(k, &note, &other, None).unwrap();
    let t = trust(k, &note, Some(&other), now);
    assert!(!t.vault_blocked && !t.needs_allow && t.allowed, "{t:?}");
}

#[test]
fn allowing_one_vault_does_not_allow_another() {
    let base = fresh("two-vaults");
    let (a, b) = (base.join("vault-a"), base.join("vault-b"));
    fs::create_dir_all(&a).unwrap();
    fs::create_dir_all(&b).unwrap();
    let (in_a, in_b) = (settings::scope(&base, &a), settings::scope(&base, &b));
    assert!(!settings::vault_allowed(Some(&in_a)) && !settings::vault_allowed(Some(&in_b)));
    settings::set_vault_allowed(&in_a).unwrap();
    assert!(settings::vault_allowed(Some(&in_a)));
    assert!(!settings::vault_allowed(Some(&in_b)));
    // A page's own allow and the vault's are separate things.
    settings::set_allowed(&in_b, "01PAGE").unwrap();
    assert!(!settings::vault_allowed(Some(&in_b)));
    assert!(!settings::allowed(Some(&in_a), "01PAGE"));
    // A file that does not read, or says nothing, is no permission.
    for junk in [
        "",
        "{ not json",
        "null",
        "{\"vaultAllowed\": 5}",
        "{\"vaultAllowed\": \"yes\"}",
    ] {
        let dir = fresh("junk");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("smart-pages.json"), junk).unwrap();
        assert!(!settings::vault_allowed(Some(&dir)), "{junk:?}");
    }
    assert!(!settings::vault_allowed(None));
}

#[test]
fn the_vault_open_when_this_began_is_counted_once_and_no_other() {
    let base = fresh("migrate");
    let (open, later, third) = (base.join("open"), base.join("later"), base.join("third"));
    for vault in [&open, &later, &third] {
        fs::create_dir_all(vault).unwrap();
    }
    let allowed =
        |vault: &std::path::Path| settings::vault_allowed(Some(&settings::scope(&base, vault)));

    // First start with this rule: the open vault, with its switch on, is allowed here.
    assert!(settings::migrate_open_vault(&base, &open, true).unwrap());
    assert!(allowed(&open));
    // Every vault after it, switch on or not, arrives unallowed.
    assert!(!settings::migrate_open_vault(&base, &later, true).unwrap());
    assert!(!settings::migrate_open_vault(&base, &third, false).unwrap());
    assert!(!allowed(&later) && !allowed(&third));
    assert!(allowed(&open));
}

#[test]
fn a_first_start_with_the_switch_off_or_with_no_vault_counts_nothing_afterwards() {
    // The vault open at first start has the switch off: nothing is allowed, and turning it on later is the person's own act.
    let base = fresh("switch-off");
    let vault = base.join("v");
    fs::create_dir_all(&vault).unwrap();
    assert!(!settings::migrate_open_vault(&base, &vault, false).unwrap());
    assert!(!settings::migrate_open_vault(&base, &vault, true).unwrap());
    assert!(!settings::vault_allowed(Some(&settings::scope(
        &base, &vault
    ))));

    // A new install starts with no vault; the counting ends there, so a vault someone sent, opened next, waits.
    let fresh_install = fresh("new-install");
    let sent = fresh_install.join("sent");
    fs::create_dir_all(&sent).unwrap();
    settings::close_migration(&fresh_install).unwrap();
    assert!(!settings::migrate_open_vault(&fresh_install, &sent, true).unwrap());
    assert!(!settings::vault_allowed(Some(&settings::scope(
        &fresh_install,
        &sent
    ))));
}
