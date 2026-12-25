//! Files of `assets/` that nothing uses: put in the trash with their sidecar,
//! refused while something uses them, and back with the same bytes.

use crate::asset_support::fixture;
use crate::common::{NOW, TempVault, dev_vault};

use std::fs;

use kasten_core::history::Actor;
use kasten_core::{Error, Kasten};

const ME: &Actor = &Actor::Human;

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn keep(k: &Kasten, name: &str, from: &str) -> String {
    k.save_asset(ME, name, &fixture(from), NOW).unwrap()
}

fn write(t: &TempVault, rel: &str, bytes: &[u8]) {
    let file = t.vault.root().join(rel);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, bytes).unwrap();
}

fn read(t: &TempVault, rel: &str) -> Option<Vec<u8>> {
    fs::read(t.vault.root().join(rel)).ok()
}

fn undo_last(k: &Kasten) {
    let log = k.log(None, 1).unwrap();
    k.undo_commit(&log[0].id, NOW).unwrap();
}

#[test]
fn an_unused_picture_goes_with_its_sidecar_in_one_commit_and_comes_back() {
    let (t, k) = open();
    let path = keep(&k, "wide.png", "wide.png");
    let card = "assets/.meta/wide.png.json";
    let described = read(&t, card).unwrap();
    let before = k.log(None, 50).unwrap().len();

    let trashed = k.trash_asset(ME, &path, NOW).unwrap();
    assert_eq!(k.log(None, 50).unwrap().len(), before + 1);
    assert!(read(&t, &path).is_none() && read(&t, card).is_none());
    let listed = k.list_trash().unwrap();
    let row = listed.iter().find(|x| x.trashed == trashed).unwrap();
    assert_eq!((row.title.as_str(), &row.original), ("wide.png", &path));
    assert_eq!(listed.iter().filter(|x| x.when == row.when).count(), 1);

    // Undo brings both back, and restoring does too.
    undo_last(&k);
    assert_eq!(read(&t, &path).unwrap(), fixture("wide.png"));
    assert_eq!(read(&t, card).unwrap(), described);
    let again = k.trash_asset(ME, &path, NOW).unwrap();
    assert_eq!(k.restore_asset(ME, &again).unwrap(), path);
    assert_eq!(read(&t, &path).unwrap(), fixture("wide.png"));
    assert_eq!(read(&t, card).unwrap(), described);
    assert!(k.list_trash().unwrap().iter().all(|x| x.trashed != again));
    assert!(k.dirty().unwrap().is_empty());
}

#[test]
fn a_picture_in_use_stays_and_the_words_say_where() {
    let (t, k) = open();
    let shown = keep(&k, "wide.png", "wide.png");
    let linked = keep(&k, "photo.jpg", "photo.jpg");
    let unused = keep(&k, "unused.png", "pixel.png");
    write(&t, "inbox/a.md", b"---\ntitle: Plan\n---\n![[wide.png]]\n");
    write(&t, "inbox/b.md", b"[the figure](../assets/photo.jpg)\n");
    let head = k.log(None, 1).unwrap()[0].id.clone();
    let err = k.trash_asset(ME, &shown, NOW).unwrap_err().to_string();
    assert!(err.contains("wide.png") && err.contains("“Plan”"), "{err}");
    assert!(k.trash_asset(ME, &linked, NOW).is_err());
    assert!(read(&t, &shown).is_some() && read(&t, &linked).is_some());
    assert!(
        k.log(None, 5)
            .unwrap()
            .iter()
            .all(|c| !c.message.starts_with("trash:")),
        "nothing was trashed since {head}"
    );

    // Of several, those in use stay and the rest go.
    let asked = [shown.clone(), unused.clone(), linked.clone()];
    let done = k.trash_assets(ME, &asked, NOW).unwrap();
    assert_eq!(done.trashed.len(), 1);
    assert!(done.trashed[0].ends_with(&unused));
    let kept: Vec<&str> = done.kept.iter().map(|x| x.path.as_str()).collect();
    assert_eq!(kept, [shown.as_str(), linked.as_str()]);
}

#[test]
fn several_go_and_come_back_as_one_change_beside_what_took_a_name() {
    let (t, k) = open();
    // One of them came in outside the app, a moment ago.
    write(&t, "assets/trip/data.bin", b"\0\x01 any file");
    let asked = [
        keep(&k, "wide.png", "wide.png"),
        "assets/trip/data.bin".to_owned(),
    ];
    let done = k.trash_assets(ME, &asked, NOW).unwrap();
    undo_last(&k);
    assert_eq!(read(&t, &asked[1]).unwrap(), b"\0\x01 any file");

    let done_again = k.trash_assets(ME, &asked, NOW).unwrap();
    assert_eq!(done.trashed.len(), done_again.trashed.len());
    write(&t, "assets/wide.png", b"another picture");
    let back = k.restore_assets(ME, &done_again.trashed).unwrap();
    assert_ne!(back[0], asked[0]);
    assert_eq!(back[1], asked[1]);
    assert_eq!(read(&t, &back[0]).unwrap(), fixture("wide.png"));
    assert_eq!(read(&t, "assets/wide.png").unwrap(), b"another picture");
    undo_last(&k);
    assert_eq!(
        read(&t, &done_again.trashed[0]).unwrap(),
        fixture("wide.png")
    );
}

#[test]
fn a_file_history_leaves_out_moves_and_stays_out() {
    let (t, k) = open();
    write(&t, ".git/info/exclude", b"/assets/private/\n");
    write(&t, "assets/private/scan.png", &fixture("pixel.png"));
    let trashed = k.trash_asset(ME, "assets/private/scan.png", NOW).unwrap();
    assert!(k.dirty().unwrap().is_empty(), "{:?}", k.dirty().unwrap());
    let back = k.restore_asset(ME, &trashed).unwrap();
    assert_eq!(read(&t, &back).unwrap(), fixture("pixel.png"));
    assert!(k.dirty().unwrap().is_empty());
}

#[test]
fn only_files_of_assets_go_this_way() {
    let (t, k) = open();
    keep(&k, "wide.png", "wide.png");
    write(&t, "assets/page.md", b"a page\n");
    for path in [
        "inbox/x.md",
        "assets/page.md",
        "assets/.meta/wide.png.json",
        "assets/../inbox/x.md",
        "assets/",
        "assets/none.png",
        "",
    ] {
        assert!(k.trash_asset(ME, path, NOW).is_err(), "{path}");
    }
    for trashed in [
        ".trash/1/inbox/x.md",
        ".trash/../assets/wide.png",
        "assets/wide.png",
    ] {
        assert!(
            matches!(k.restore_asset(ME, trashed), Err(Error::InvalidPath(_))),
            "{trashed}"
        );
    }
}
