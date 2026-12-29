use super::scratch;
use crate::app_settings::AppSettings;
use crate::terminal::agree::{TERMS, agreed, mark, set};

#[test]
fn the_yes_is_kept_for_one_vault_and_can_be_taken_back() {
    let dir = scratch("agree");
    set(&dir, "/notes/a", Some("")).unwrap();
    let settings = AppSettings::load(&dir);
    assert!(agreed(&settings, "/notes/a", "") && !agreed(&settings, "/notes/b", ""));
    assert_eq!(settings.terminal_agreed["/notes/a"], TERMS);
    set(&dir, "/notes/a", None).unwrap();
    assert!(!agreed(&AppSettings::load(&dir), "/notes/a", ""));
}

#[test]
fn a_yes_to_earlier_terms_is_asked_for_again() {
    let mut settings = AppSettings::default();
    settings
        .terminal_agreed
        .insert("/notes/a".into(), TERMS - 1);
    assert!(!agreed(&settings, "/notes/a", ""));
}

#[test]
fn settings_from_before_the_terminal_read_and_it_is_on() {
    let dir = scratch("agree-old");
    let old = r#"{ "vault": "/notes/a", "recent": [], "browser": true }"#;
    std::fs::write(dir.join("settings.json"), old).unwrap();
    let settings = AppSettings::load(&dir);
    assert_eq!(settings.vault.as_deref(), Some("/notes/a"));
    assert!(settings.terminal_on() && settings.browser_on());
    assert!(!agreed(&settings, "/notes/a", ""));
}

#[test]
fn what_a_vault_starts_itself_is_asked_about_when_it_comes_or_changes() {
    let dir = scratch("agree-programs");
    set(&dir, "/notes/a", Some("")).unwrap();
    let came = mark("a hook");
    assert!(!agreed(&AppSettings::load(&dir), "/notes/a", &came));
    set(&dir, "/notes/a", Some(&came)).unwrap();
    let settings = AppSettings::load(&dir);
    assert!(agreed(&settings, "/notes/a", &came));
    assert!(agreed(&settings, "/notes/a", &mark("")));
    assert!(!agreed(&settings, "/notes/a", &mark("another hook")));
}
