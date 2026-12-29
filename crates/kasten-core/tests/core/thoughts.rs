//! A thought is kept as what it means, in the vault it is typed for.

use kasten_core::history::Actor;
use kasten_core::{Kasten, KeptThought};

use crate::common::{NOW, dev_vault};

const PAGE: &str = "projects/photo-organiser/_project.md";

fn keep(k: &Kasten, text: &str, tags: &[&str], project: Option<&str>) -> KeptThought {
    let tags: Vec<String> = tags.iter().map(|t| (*t).to_owned()).collect();
    k.keep_thought(&Actor::Human, text, &tags, project, NOW)
        .unwrap()
}

#[test]
fn a_thought_is_a_card_with_its_day_and_tags() {
    // It is Thursday 24 September 2026, 08:00.
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let kept = keep(
        &k,
        "Call Ana tomorrow 14:00 #work",
        &["Work", "phone"],
        None,
    );
    assert_eq!(kept.note.meta.path, "inbox/call-ana.md");
    assert_eq!(kept.note.meta.title, "Call Ana");
    assert_eq!(kept.note.meta.tags, ["Work", "phone"]);
    assert!(
        kept.note
            .text
            .ends_with("---\n- [ ] Call Ana @2026-09-25 14:00 #work\n"),
        "{}",
        kept.note.text
    );
    let kept = keep(&k, "A lamp of ice >Photo organiser #idea", &[], None);
    assert_eq!(
        kept.note.meta.path,
        "projects/photo-organiser/cards/a-lamp-of-ice.md"
    );
    assert_eq!(kept.note.meta.tags, ["idea"]);
}

#[test]
fn a_project_that_is_not_there_stays_words() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let kept = keep(&k, "Sow the peas >nowhere", &[], None);
    assert_eq!(kept.note.meta.title, "Sow the peas >nowhere");
    assert!(kept.note.meta.path.starts_with("inbox/"));
    assert!(
        k.keep_thought(&Actor::Human, " \n", &[], None, NOW)
            .is_err()
    );
}

#[test]
fn a_to_do_for_a_project_goes_on_its_page_and_one_undo_takes_it_back() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let read = || std::fs::read_to_string(t.vault.root().join(PAGE)).unwrap();
    let body = |text: &str| text.split_once("\n---\n").unwrap().1.to_owned();
    let commits = || k.log(None, 1000).unwrap().len();
    let (before, count) = (read(), commits());

    let kept = keep(
        &k,
        "[] Sort the album friday >photo-organiser",
        &["home"],
        None,
    );
    assert_eq!(kept.note.meta.path, PAGE);
    let first = read();
    assert_eq!(
        body(&first),
        format!(
            "{}\n## To-dos\n\n- [ ] Sort the album @2026-09-25 #home\n",
            body(&before)
        )
    );
    assert_eq!(commits(), count + 1);

    // The next one goes under the same heading, also when the project was only chosen.
    keep(&k, "[] Print two", &[], Some("photo-organiser"));
    assert_eq!(body(&read()), format!("{}- [ ] Print two\n", body(&first)));
    let last = k.log(None, 1).unwrap()[0].id.clone();
    k.undo_commit(&last, NOW).unwrap();
    assert_eq!(read(), first);
}
