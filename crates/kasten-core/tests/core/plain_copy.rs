//! The ZIP of the plain files beside a backup file: only on wish, every file
//! as it is, the newest few kept, and nobody else's files touched.

use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

use crate::common::{NOW, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};

const HOUR: u64 = 60 * 60 * 1000;
const NOTE: &str = "library/zettelkasten-method.md";

fn at(hours: u64) -> Instant {
    Instant {
        millis: NOW.millis + hours * HOUR,
    }
}

fn zips(folder: &Path) -> Vec<PathBuf> {
    let vault = fs::read_dir(folder)
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let mut found: Vec<PathBuf> = fs::read_dir(vault)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|e| e == "zip"))
        .collect();
    found.sort();
    found
}

fn wish(k: &Kasten, on: bool) {
    let mut config = k.config();
    config.backup.get_or_insert_default().plain_zip = Some(on);
    k.set_config(config).unwrap();
}

#[test]
fn the_zip_opens_without_the_app_and_the_newest_few_are_kept() {
    let t = dev_vault();
    let root = t.vault.root();
    let folder = root.with_extension("backups");
    fs::create_dir_all(&folder).unwrap();
    let k = Kasten::open(root).unwrap();
    k.start_history().unwrap();
    k.write_backup_file(&folder, "desk", at(0)).unwrap();
    assert!(zips(&folder).is_empty(), "only on wish");

    wish(&k, true);
    for hour in 1..=5 {
        let note = k.read(NOTE).unwrap();
        let body = format!("Körper {hour}.\n");
        k.save_body(&Actor::Human, NOTE, &body, &note.hash, NOW)
            .unwrap();
        k.write_backup_file(&folder, "desk", at(hour)).unwrap();
        // Nothing new: no second one of the same.
        k.write_backup_file(&folder, "desk", at(hour)).unwrap();
    }
    let kept = zips(&folder);
    assert_eq!(kept.len(), 3, "{kept:?}");

    let mut zip = zip::ZipArchive::new(File::open(&kept[2]).unwrap()).unwrap();
    let names: Vec<String> = zip.file_names().map(str::to_owned).collect();
    let top = names[0].split('/').next().unwrap().to_owned();
    assert!(
        !names
            .iter()
            .any(|n| n.contains("/.trash/") || n.contains("/.git/"))
    );
    for name in names {
        let mut held = Vec::new();
        zip.by_name(&name).unwrap().read_to_end(&mut held).unwrap();
        let path = name.strip_prefix(&format!("{top}/")).unwrap();
        assert_eq!(held, fs::read(root.join(path)).unwrap(), "{path}");
    }

    wish(&k, false);
    k.write_backup_file(&folder, "desk", at(6)).unwrap();
    assert_eq!(zips(&folder), kept, "what is there stays");
    fs::remove_dir_all(&folder).unwrap();
}

#[test]
fn a_wish_made_later_is_met_with_the_next_quiet_moment() {
    let t = dev_vault();
    let folder = t.vault.root().with_extension("backups");
    fs::create_dir_all(&folder).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    wish(&k, false);
    k.write_backup_file(&folder, "desk", at(0)).unwrap();
    let later = Instant::now().millis + HOUR;
    assert!(!k.backup_file_due(later));
    wish(&k, true);
    assert!(k.backup_file_due(later));
    fs::remove_dir_all(&folder).unwrap();
}
