//! Notes from other programs: another ending, another encoding, too big or no
//! text at all. Each one shows, or is named.

use crate::common;

use std::fs;

use common::{NOW, TempVault, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{Encoding, Kasten, Saved};

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    (t, k)
}

fn put(k: &Kasten, path: &str, bytes: &[u8]) {
    fs::write(k.root().join(path), bytes).unwrap();
    k.outside_changes(&[path.to_owned()], NOW.millis);
}

fn utf16(text: &str) -> Vec<u8> {
    std::iter::once(0xfeff)
        .chain(text.encode_utf16())
        .flat_map(u16::to_le_bytes)
        .collect()
}

#[test]
fn other_endings_are_pages_that_are_found_linked_saved_and_trashed() {
    let (t, k) = open();
    put(&k, "library/Old.MD", b"Old wombat words\n");
    put(&k, "library/older.markdown", b"See [[Old]], a wombat too\n");
    drop(k);
    // Also when the vault is opened with them in it.
    let k = Kasten::open(t.vault.root()).unwrap();
    let hits: Vec<String> = k
        .search("wombat", 10)
        .unwrap()
        .into_iter()
        .map(|h| h.path)
        .collect();
    assert_eq!(hits.len(), 2, "{hits:?}");
    let old = k.read("library/Old.MD").unwrap();
    assert_eq!(old.meta.title, "Old");
    assert_eq!(k.backlinks("library/Old.MD").unwrap().len(), 1);
    assert!(k.health(NOW.millis).unlisted.is_empty());

    let saved = k
        .save_body(
            &Actor::Human,
            "library/Old.MD",
            "New words\n",
            &old.hash,
            NOW,
        )
        .unwrap();
    assert!(matches!(saved, Saved::Written { .. }));
    assert_eq!(
        fs::read_to_string(k.root().join("library/Old.MD")).unwrap(),
        "New words\n"
    );
    let trashed = k
        .trash(&Actor::Human, "library/older.markdown", NOW)
        .unwrap();
    assert_eq!(k.list_trash().unwrap()[0].title, "older");
    let back = k.restore_trashed(&Actor::Human, &trashed).unwrap();
    assert_eq!(back.meta.path, "library/older.markdown");
    // A new title gives it the name every page here has.
    let renamed = k
        .rename(&Actor::Human, "library/older.markdown", "Younger", NOW)
        .unwrap();
    assert_eq!(renamed.note.meta.path, "library/younger.md");
}

#[test]
fn other_endings_are_found_by_a_path_without_them_and_followed_by_links() {
    let (_t, k) = open();
    put(&k, "library/Old.MD", b"Old words\n");
    put(&k, "library/older.markdown", b"Older words\n");
    let links = "[[library/older|One]] and [[library/older.markdown|two]]\n";
    put(&k, "library/links.md", links.as_bytes());
    assert_eq!(k.resolve("library/Old").unwrap(), "library/Old.MD");
    assert_eq!(
        k.resolve("library/older").unwrap(),
        "library/older.markdown"
    );
    assert!(k.resolve("library/OLDER/../Old").is_err());

    k.rename(&Actor::Human, "library/older.markdown", "Younger", NOW)
        .unwrap();
    let text = fs::read_to_string(k.root().join("library/links.md")).unwrap();
    assert!(!text.contains("older"), "{text}");
}

#[test]
fn a_page_in_another_encoding_stays_as_it_is_until_it_is_changed() {
    let (_t, k) = open();
    for (path, bytes, encoding) in [
        (
            "library/wide.md",
            utf16("Größe wombat\r\n"),
            Encoding::Utf16,
        ),
        (
            "library/west.md",
            b"Gr\xf6\xdfe wombat\r\n".to_vec(),
            Encoding::Windows1252,
        ),
    ] {
        put(&k, path, &bytes);
        let note = k.read(path).unwrap();
        assert_eq!(note.text, "Größe wombat\r\n");
        assert_eq!(note.encoding, Some(encoding));
        // The same words saved again change nothing.
        let same = k
            .save_body(&Actor::Human, path, &note.text, &note.hash, NOW)
            .unwrap();
        assert!(matches!(same, Saved::Unchanged { .. }));
        assert_eq!(fs::read(k.root().join(path)).unwrap(), bytes);

        let saved = k
            .save_body(&Actor::Human, path, "Größer\r\n", &note.hash, NOW)
            .unwrap();
        let Saved::Written { note } = saved else {
            panic!("{saved:?}");
        };
        assert_eq!(note.encoding, None);
        assert_eq!(
            fs::read_to_string(k.root().join(path)).unwrap(),
            "Größer\r\n"
        );
    }
    assert_eq!(k.search("wombat", 5).unwrap().len(), 0);
    assert!(k.health(NOW.millis).unlisted.is_empty());
}

#[test]
fn a_page_no_list_can_hold_is_named_with_the_reason() {
    let (_t, k) = open();
    let big = vec![b'a'; 16 * 1024 * 1024 + 1];
    put(&k, "library/big.md", &big);
    put(&k, "library/picture.md", b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR");
    let unlisted = k.health(NOW.millis).unlisted;
    let paths: Vec<&str> = unlisted.iter().map(|u| u.path.as_str()).collect();
    assert_eq!(paths, ["library/big.md", "library/picture.md"]);
    assert!(unlisted[0].why.contains("16 MB"));
    assert!(unlisted[1].why.contains("not text"));
    let report = k.verify().unwrap();
    for path in paths {
        assert!(
            report
                .problems
                .iter()
                .any(|p| p.kind == "unreadable" && p.path.as_deref() == Some(path)),
            "{path}"
        );
    }
}
