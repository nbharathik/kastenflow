//! A talk with the person's voice: a sound for each slide, and every take kept in the history.

use std::fs;

use crate::common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;

const DECK: &str = "d-talk1";

#[test]
fn a_new_take_replaces_the_one_before_and_nothing_else() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let me = Actor::Human;
    let say = |slide: &str, kind: &str, bytes: &[u8]| {
        k.save_voice(&me, (DECK, slide), kind, (1500, &[700]), bytes, NOW)
    };
    say("s-1", "webm", b"first").unwrap();
    say("s-2", "webm", b"other").unwrap();
    let folder = t.vault.root().join("assets/voice").join(DECK);
    // A key a newer version wrote stays.
    let list = folder.join("voice.json");
    let text = fs::read_to_string(&list).unwrap();
    fs::write(&list, text.replacen('{', "{\n  \"newer\": 1,", 1)).unwrap();

    let voice = say("s-1", "m4a", b"second").unwrap();
    assert_eq!(voice.slides["s-1"].file, "s-1.m4a");
    assert_eq!(voice.slides["s-1"].clicks, [700]);
    assert!(!folder.join("s-1.webm").exists());
    assert_eq!(k.voice_sound(DECK, "s-1").unwrap(), b"second");
    assert_eq!(k.voice_sound(DECK, "s-2").unwrap(), b"other");

    let left = k.remove_voice(&me, DECK, "s-1", NOW).unwrap();
    assert_eq!(left.slides.len(), 1);
    assert!(fs::read_to_string(&list).unwrap().contains("newer"));
    assert!(k.voice_sound(DECK, "s-1").is_err());
}

#[test]
fn a_take_history_does_not_hold_stays_on_the_disk() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let me = Actor::Human;
    let say = |kind: &str, bytes: &[u8]| {
        k.save_voice(&me, (DECK, "s-1"), kind, (1, &[]), bytes, NOW)
            .unwrap()
    };
    let folder = t.vault.root().join("assets/voice").join(DECK);
    // No history: nothing could bring a recording back.
    say("webm", b"first");
    say("m4a", b"second");
    k.remove_voice(&me, DECK, "s-1", NOW).unwrap();
    assert!(k.voice(DECK).unwrap().slides.is_empty());
    assert_eq!(fs::read(folder.join("s-1.webm")).unwrap(), b"first");
    assert_eq!(fs::read(folder.join("s-1.m4a")).unwrap(), b"second");
}

#[test]
fn a_name_that_is_a_path_a_program_or_a_broken_list_writes_nothing() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let say = |deck: &str, slide: &str, kind: &str| {
        k.save_voice(&Actor::Human, (deck, slide), kind, (1, &[]), b"x", NOW)
    };
    assert!(say("../../out", "s-1", "webm").is_err());
    assert!(say(DECK, "a/b", "webm").is_err());
    assert!(say(DECK, "s-1", "exe").is_err());
    let folder = t.vault.root().join("assets/voice").join(DECK);
    fs::create_dir_all(&folder).unwrap();
    fs::write(folder.join("voice.json"), "not a list").unwrap();
    assert!(say(DECK, "s-1", "webm").is_err());
    assert_eq!(
        fs::read_to_string(folder.join("voice.json")).unwrap(),
        "not a list"
    );
    assert!(!folder.join("s-1.webm").exists());
}
