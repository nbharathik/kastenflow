//! The right day on both sides of the date line: a note made at 23:30 stands
//! on that day in what the vault writes, finds and lists, notes stamped in UTC
//! by an older version are read as the person's day, and opening a vault
//! changes no file for it.

use std::fs;

use crate::common::{NOW, dev_vault};
use crate::structure::{commits, page};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, in_zone};

/// Fourteen hours ahead of UTC, and eight behind it.
const KIRITIMATI: fn(i64) -> i32 = |_| 14 * 3600;
const LOS_ANGELES: fn(i64) -> i32 = |_| -8 * 3600;

/// 23:30 on 24 December 2026 in the zone.
fn late(zone: fn(i64) -> i32) -> Instant {
    let utc = 1_798_155_000_000_i64;
    Instant {
        millis: (utc - i64::from(zone(0)) * 1000) as u64,
    }
}

fn found(k: &Kasten, query: &str) -> Vec<String> {
    let mut paths: Vec<_> = k
        .search(query, 50)
        .unwrap()
        .into_iter()
        .map(|hit| hit.path)
        .collect();
    paths.sort();
    paths
}

#[test]
fn a_note_made_at_half_past_eleven_stands_on_that_day() {
    for zone in [KIRITIMATI, LOS_ANGELES] {
        in_zone(zone, || {
            let temp = dev_vault();
            let k = Kasten::open(temp.vault.root()).unwrap();
            let now = late(zone);
            assert_eq!(now.day(), "2026-12-24");
            let made = page(&k, "Late", None, None);
            let base = &made.hash;
            let saved = k
                .save_body(&Actor::Human, &made.meta.path, "At night.\n", base, now)
                .unwrap();
            let updated = saved.note().meta.updated.clone().unwrap();
            assert!(updated.starts_with("2026-12-24T23:30:00"), "{updated}");
            assert!(!updated.ends_with('Z'), "{updated}");
            let path = vec![made.meta.path.clone()];
            assert_eq!(found(&k, "updated:2026-12-24"), path);
            assert!(found(&k, "updated:2026-12-25").is_empty());
            assert!(found(&k, "updated:2026-12-23").is_empty());
        });
    }
}

#[test]
fn a_note_stamped_in_utc_is_read_as_the_day_it_was_here_and_stays_as_it_is() {
    let temp = dev_vault();
    let file = temp.vault.root().join("library/old-stamp.md");
    // 23:30 in Los Angeles on the 24th, as an older version wrote it.
    let text = "---\ntitle: Old stamp\ncreated: 2026-12-25T07:30:00Z\nupdated: 2026-12-25T07:30:00Z\n---\nKept.\n";
    fs::write(&file, text).unwrap();
    let day_in = |zone| {
        in_zone(zone, || {
            let k = Kasten::open(temp.vault.root()).unwrap();
            let on = |day: &str| {
                found(&k, &format!("created:{day}")).contains(&"library/old-stamp.md".to_owned())
            };
            ["2026-12-24", "2026-12-25"].map(on)
        })
    };
    assert_eq!(day_in(LOS_ANGELES), [true, false]);
    // The same index, opened again after the computer moved to another zone.
    assert_eq!(day_in(KIRITIMATI), [false, true]);
    assert_eq!(fs::read_to_string(&file).unwrap(), text);
}

#[test]
fn ticking_a_to_do_that_repeats_writes_the_next_one_in_the_same_change() {
    in_zone(LOS_ANGELES, || {
        let temp = dev_vault();
        let k = Kasten::open(temp.vault.root()).unwrap();
        k.start_history().unwrap();
        let made = page(&k, "Chores", None, None);
        let path = &made.meta.path;
        let body = "- [ ] Water the plants every monday @2026-12-21\n- [ ] Call\n";
        let note = k
            .save_body(&Actor::Human, path, body, &made.hash, NOW)
            .unwrap()
            .note()
            .clone();
        k.commit_edits().unwrap();
        let before = commits(&k);

        let now = late(LOS_ANGELES);
        let ticked = k
            .set_task(&Actor::Human, path, 0, true, &note.hash, now)
            .unwrap();
        assert_eq!(ticked.next.unwrap().due, "2026-12-28");
        assert_eq!(commits(&k), before + 1);
        let open: Vec<_> = k
            .tasks()
            .unwrap()
            .into_iter()
            .filter(|t| t.path == *path && !t.done)
            .map(|t| t.due)
            .collect();
        assert_eq!(open, [Some("2026-12-28".to_owned()), None]);

        // Unticked, the next one is gone again and the page is as it was.
        let back = k
            .set_task(&Actor::Human, path, 0, false, &ticked.note.hash, now)
            .unwrap();
        assert!(back.taken_back);
        assert!(back.note.text.ends_with(body), "{}", back.note.text);

        // Written in between, the next one is the person's: it stays.
        let again = k
            .set_task(&Actor::Human, path, 0, true, &back.note.hash, now)
            .unwrap();
        let changed = again.note.text.replace("2026-12-28", "2026-12-28 with Ann");
        let body = kasten_core::frontmatter::split(&changed).body.to_owned();
        let saved = k
            .save_body(&Actor::Human, path, &body, &again.note.hash, now)
            .unwrap()
            .note()
            .clone();
        let kept = k
            .set_task(&Actor::Human, path, 0, false, &saved.hash, now)
            .unwrap();
        assert!(!kept.taken_back);
        assert!(kept.note.text.contains("with Ann"));
    });
}
