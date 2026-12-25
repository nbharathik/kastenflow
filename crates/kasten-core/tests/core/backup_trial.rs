//! Trying the backup: restored into a folder of its own, compared file by
//! file with the vault, and nothing of it left behind.

use std::fs;

use crate::backup_support::{commit_page, with_backup};
use crate::common::NOW;
use kasten_core::{Instant, Kasten, TriedFrom};

const DAY: u64 = 24 * 60 * 60 * 1000;

fn at(days: u64) -> Instant {
    Instant {
        millis: NOW.millis + days * DAY,
    }
}

fn work(k: &Kasten) -> std::path::PathBuf {
    k.root().with_extension("trial")
}

#[test]
fn every_file_comes_back_and_the_folder_is_gone() {
    let (_t, k, _remote) = with_backup();
    let work = work(&k);
    assert!(!k.backup_trial_due(NOW.millis), "nothing was sent yet");
    assert!(k.try_backup(&work, NOW).is_err());
    k.back_up_now(NOW.millis);
    assert!(k.backup_trial_due(at(2).millis));
    // One that was cut short left its folder.
    fs::create_dir_all(work.join("backup-trial-OLD/vault")).unwrap();

    let trial = k.try_backup(&work, at(2)).unwrap();
    assert_eq!(trial.problems, Vec::<String>::new());
    assert_eq!((trial.from, trial.changed), (TriedFrom::Backup, 0));
    assert!(trial.files > 10);
    assert_eq!(k.backup_trial(), Some(trial));
    assert_eq!(fs::read_dir(&work).unwrap().count(), 0, "nothing is left");
    assert!(!k.backup_trial_due(at(31).millis));
    assert!(k.backup_trial_due(at(32).millis));
    fs::remove_dir(&work).unwrap();
}

#[test]
fn what_changed_since_is_counted_and_is_no_problem() {
    let (_t, k, _remote) = with_backup();
    k.back_up_now(NOW.millis);
    commit_page(&k, "One more", 1);
    fs::write(k.root().join("library/zettelkasten-method.md"), "Other.\n").unwrap();
    let work = work(&k);
    let trial = k.try_backup(&work, at(1)).unwrap();
    assert_eq!(trial.problems, Vec::<String>::new());
    assert_eq!(trial.changed, 1);
    fs::remove_dir(&work).unwrap();
}

#[test]
fn a_backup_that_cannot_be_read_fails_and_waits_a_day() {
    let (_t, k, remote) = with_backup();
    k.back_up_now(NOW.millis);
    let aside = remote.0.with_extension("aside");
    fs::rename(&remote.0, &aside).unwrap();
    let work = work(&k);
    assert!(k.try_backup(&work, at(2)).is_err());
    assert_eq!(fs::read_dir(&work).unwrap().count(), 0);
    assert!(!k.backup_trial_due(at(2).millis + 1));
    assert!(k.backup_trial_due(at(3).millis));
    fs::rename(&aside, &remote.0).unwrap();
    fs::remove_dir(&work).unwrap();
}
