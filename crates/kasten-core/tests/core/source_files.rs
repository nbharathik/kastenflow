//! A PDF fetched, renamed, trashed and restored: its highlights file goes
//! with it, what names it follows, and a step that fails or an undo leaves the
//! vault as it was.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use crate::common::{NOW, TempVault};
use crate::highlights::{PDF, SIDECAR, SOURCE, import, open, quote};
use kasten_core::Kasten;
use kasten_core::history::Actor;

const NEW: &str = "sources/transformers.pdf";
const NEW_SIDECAR: &str = "sources/transformers.highlights.json";
const BOARD: &str = "boards/papers.canvas";
const FIGURE_CARD: &str = "assets/.meta/figure.png.json";

fn snapshot(t: &TempVault) -> BTreeMap<String, Vec<u8>> {
    fn walk(dir: &Path, rel: &str, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let entry = entry.unwrap();
            let name = entry.file_name().to_string_lossy().into_owned();
            if rel.is_empty() && name.starts_with('.') {
                continue;
            }
            let path = format!("{rel}{name}");
            if entry.file_type().unwrap().is_dir() {
                walk(&entry.path(), &format!("{path}/"), out);
            } else {
                out.insert(path, fs::read(entry.path()).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(t.vault.root(), "", &mut out);
    out
}

/// Which files differ, not their bytes: a failure would print the vault.
fn assert_same(now: &BTreeMap<String, Vec<u8>>, was: &BTreeMap<String, Vec<u8>>) {
    let differ: Vec<&String> = now
        .keys()
        .chain(was.keys())
        .filter(|path| now.get(*path) != was.get(*path))
        .collect();
    assert!(differ.is_empty(), "{differ:?}");
}

fn put(t: &TempVault, path: &str, text: &str) {
    let file = t.vault.root().join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

fn text(t: &TempVault, path: &str) -> String {
    fs::read_to_string(t.vault.root().join(path)).unwrap()
}

/// A PDF with a highlight and its card, and all that can name it.
fn used() -> (TempVault, Kasten, String) {
    let (t, k) = open();
    import(&k);
    let h = k
        .add_highlight(&Actor::Human, SOURCE, &quote("All you need."), NOW)
        .unwrap();
    let card = k
        .highlight_card(&Actor::Human, SOURCE, &h.id, "2026-09-24", NOW)
        .unwrap();
    put(
        &t,
        "library/reading.md",
        &format!(
            "---\ntitle: Reading\nhighlights_of: {SOURCE}\nmine: kept\n---\n\nSee [it](../{SOURCE}#page=3) and [there](kasten:pdf/{SOURCE}?page=2&highlight={}).\n\n```\n../{SOURCE}\n```\n",
            h.id
        ),
    );
    put(
        &t,
        BOARD,
        &format!(
            "{{\"nodes\": [{{\"id\": \"a\", \"type\": \"file\", \"file\": \"{SOURCE}\", \"x\": 0, \"y\": 0, \"width\": 200, \"height\": 100}}, {{\"id\": \"b\", \"type\": \"text\", \"text\": \"[p](../{SOURCE}#page=1)\", \"x\": 0, \"y\": 200, \"width\": 200, \"height\": 100}}], \"edges\": []}}\n"
        ),
    );
    fs::create_dir_all(t.vault.root().join("assets")).unwrap();
    fs::write(
        t.vault.root().join("assets/figure.png"),
        b"\x89PNG\r\n\x1a\n",
    )
    .unwrap();
    put(
        &t,
        FIGURE_CARD,
        &format!(
            "{{\"id\": \"F1\", \"clip\": {{\"pdf\": \"{SOURCE}\", \"page\": 3, \"rect\": [1, 2, 3, 4], \"mine\": true}}}}\n"
        ),
    );
    let bib = fs::read_to_string(t.vault.root().join("sources/references.bib")).unwrap_or_default();
    put(
        &t,
        "sources/references.bib",
        &format!(
            "{bib}\n@article{{mykey,\n  title = {{A}},\n  file = {{{SOURCE}}},\n}}\n\n@misc{{attention-is-all-you-need,\n  title = {{B}},\n}}\n"
        ),
    );
    k.commit_external().unwrap();
    (t, k, card.meta.path)
}

#[test]
fn a_fetched_pdf_keeps_its_address() {
    let (t, k) = open();
    let url = "https://example.org/a.pdf";
    let get = |url| k.import_source_from(&Actor::Human, "a.pdf", PDF, url, NOW);
    assert_eq!(get(None).unwrap(), ("sources/a.pdf".to_owned(), false));
    assert_eq!(get(Some(url)).unwrap(), ("sources/a.pdf".to_owned(), true));
    let known = || k.sources().unwrap().into_iter().find(|s| s.title == "a");
    assert_eq!(known().unwrap().url.as_deref(), Some(url));
    // The first address stays.
    get(Some("https://example.org/b.pdf")).unwrap();
    assert_eq!(known().unwrap().url.as_deref(), Some(url));
    assert!(text(&t, "sources/a.highlights.json").contains("\"url\""));
}

#[test]
fn a_rename_takes_everything_along_and_undo_takes_it_back() {
    let (t, k, card) = used();
    let mut car = text(&t, SIDECAR);
    car = car.replacen("{\n", "{\n  \"mine\": [1],\n", 1);
    put(&t, SIDECAR, &car);
    k.commit_external().unwrap();
    let before = snapshot(&t);
    let commits = k.log(None, 500).unwrap().len();

    let done = k
        .rename_source(&Actor::Human, SOURCE, " Transformers ", NOW)
        .unwrap();
    assert_eq!(
        (done.path.as_str(), done.title.as_str()),
        (NEW, "Transformers")
    );
    assert_eq!(k.log(None, 500).unwrap().len(), commits + 1);
    assert!(!t.vault.root().join(SOURCE).exists());
    assert!(!t.vault.root().join(SIDECAR).exists());
    assert_eq!(fs::read(t.vault.root().join(NEW)).unwrap(), PDF);
    let marks = text(&t, NEW_SIDECAR);
    assert!(marks.contains("\"title\": \"Transformers\""), "{marks}");
    assert!(marks.contains("\"mine\""), "{marks}");
    let listed = k.highlights(NEW).unwrap();
    assert_eq!(listed[0].card.as_deref(), Some(card.as_str()));

    let mut relinked = done.relinked.clone();
    relinked.sort();
    let mut expected = vec![card.clone(), "library/reading.md".to_owned()];
    expected.sort();
    assert_eq!(relinked, expected);
    let note = text(&t, &card);
    assert!(
        note.contains(&format!("source: {{file: {NEW}, page: 3")),
        "{note}"
    );
    assert!(
        note.contains(&format!("](../{NEW}#page=3&highlight=")),
        "{note}"
    );
    let page = text(&t, "library/reading.md");
    assert!(
        page.contains(&format!("highlights_of: {NEW}\nmine: kept\n")),
        "{page}"
    );
    assert!(
        page.contains(&format!("(kasten:pdf/{NEW}?page=2&")),
        "{page}"
    );
    assert!(
        page.contains(&format!("```\n../{SOURCE}\n```")),
        "code stays: {page}"
    );
    let board = text(&t, BOARD);
    assert!(!board.contains(SOURCE), "{board}");
    assert_eq!(board.matches(NEW).count(), 2);
    let figure = text(&t, FIGURE_CARD);
    assert!(
        figure.contains(NEW) && figure.contains("\"mine\""),
        "{figure}"
    );
    let bib = text(&t, "sources/references.bib");
    // The second went with the PDF by its key only, and now by the path.
    assert_eq!(
        bib.matches(&format!("file = {{{NEW}}}")).count(),
        2,
        "{bib}"
    );

    k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert_same(&snapshot(&t), &before);
}

#[test]
fn a_rename_that_fails_half_way_changes_nothing() {
    let (t, k, _) = used();
    // A field whose end cannot be read, as its macro is too long: the last
    // step is refused, after the files moved and every link was changed.
    let bib = text(&t, "sources/references.bib");
    let long = format!(
        "@string{{pdfs = {{{SOURCE};{}}}}}\n",
        "x".repeat(2 * 1024 * 1024)
    );
    put(
        &t,
        "sources/references.bib",
        &(long + &bib.replace(&format!("file = {{{SOURCE}}}"), "file = pdfs")),
    );
    k.commit_external().unwrap();
    let before = snapshot(&t);
    let commits = k.log(None, 500).unwrap().len();
    assert!(
        k.rename_source(&Actor::Human, SOURCE, "Transformers", NOW)
            .is_err()
    );
    assert_same(&snapshot(&t), &before);
    assert_eq!(k.log(None, 500).unwrap().len(), commits);
}

/// A reference that lists very many files: only the PDF's own name in it
/// changes, wherever it stands, and one that names others stops nothing.
#[test]
fn a_very_long_list_of_files_keeps_every_one() {
    let (t, k, _) = used();
    let others = "C:/papers/é one.pdf;".repeat(2_000);
    let bib = text(&t, "sources/references.bib");
    let with = |file: &str| {
        bib.replace(
            &format!("file = {{{SOURCE}}}"),
            &format!("file = {{{others}{file}{others}}}"),
        ) + &format!("\n@misc{{other,\n  file = {{{others}}},\n}}\n")
    };
    put(&t, "sources/references.bib", &with(&format!("{SOURCE};")));
    k.commit_external().unwrap();
    let before = snapshot(&t);
    let done = k
        .rename_source(&Actor::Human, SOURCE, "Transformers", NOW)
        .unwrap();
    let now = text(&t, "sources/references.bib");
    let wanted = with(&format!("{NEW};")).replace(
        "  title = {B},\n",
        &format!("  title = {{B}},\n  file = {{{NEW}}},\n"),
    );
    assert!(now == wanted, "the bibliography differs");
    k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert_same(&snapshot(&t), &before);
}

#[test]
fn a_new_name_never_takes_anothers_files() {
    let (t, k) = open();
    import(&k);
    // A note's own highlights file, and a note that may get one.
    put(
        &t,
        "sources/taken.highlights.json",
        "{\"highlights\": []}\n",
    );
    put(&t, "sources/taken-2.md", "# A note\n");
    let done = k
        .rename_source(&Actor::Human, SOURCE, "Taken", NOW)
        .unwrap();
    assert_eq!(done.path, "sources/taken-3.pdf");
    assert_eq!(
        text(&t, "sources/taken.highlights.json"),
        "{\"highlights\": []}\n"
    );
    // The same title again is no change, and signs alone name no file.
    let again = k
        .rename_source(&Actor::Human, &done.path, "Taken", NOW)
        .unwrap();
    assert_eq!(
        (again.path.as_str(), again.commit),
        ("sources/taken-3.pdf", None)
    );
    let signs = k
        .rename_source(&Actor::Human, &done.path, "???", NOW)
        .unwrap();
    assert_eq!(signs.path, "sources/taken-3.pdf");
    assert!(
        k.rename_source(&Actor::Human, &done.path, " ", NOW)
            .is_err()
    );
}

#[test]
fn a_trashed_pdf_comes_back_with_its_highlights() {
    let (t, k, card) = used();
    let before = snapshot(&t);
    let trashed = k.trash_source(&Actor::Human, SOURCE, NOW).unwrap();
    assert!(!t.vault.root().join(SOURCE).exists());
    assert!(!t.vault.root().join(SIDECAR).exists());
    assert!(t.vault.root().join(&card).exists());
    let listed = k.list_trash().unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].trashed, trashed);
    assert_eq!(listed[0].title, "Attention Is All You Need");
    assert_eq!(k.read_trashed(&trashed).unwrap(), "> All you need.\n");
    assert_eq!(k.restore_source(&Actor::Human, &trashed).unwrap(), SOURCE);
    assert_same(&snapshot(&t), &before);
    assert!(k.list_trash().unwrap().is_empty());

    // Its place taken meanwhile: beside it, and the other PDF is untouched.
    let trashed = k.trash_source(&Actor::Human, SOURCE, NOW).unwrap();
    let other = b"%PDF-1.4 other";
    k.import_source(&Actor::Human, "Attention is all you need.pdf", other, NOW)
        .unwrap();
    let back = k.restore_source(&Actor::Human, &trashed).unwrap();
    assert_eq!(back, "sources/attention-is-all-you-need-2.pdf");
    assert_eq!(fs::read(t.vault.root().join(SOURCE)).unwrap(), other);
    assert_eq!(k.highlights(&back).unwrap()[0].text, "All you need.");
    assert!(k.highlights(SOURCE).unwrap().is_empty());
}

#[test]
fn undo_brings_a_trashed_pdf_back_and_emptying_counts_it() {
    let (t, k, _) = used();
    let before = snapshot(&t);
    k.trash_source(&Actor::Human, SOURCE, NOW).unwrap();
    let commit = k.log(None, 1).unwrap()[0].id.clone();
    k.undo_commit(&commit, NOW).unwrap();
    assert_same(&snapshot(&t), &before);

    let trashed = k.trash_source(&Actor::Human, SOURCE, NOW).unwrap();
    let emptied = k.empty_trash(&Actor::Human, NOW).unwrap();
    assert_eq!((emptied.removed, emptied.kept.len()), (2, 0));
    k.undo_commit(&emptied.commit.unwrap(), NOW).unwrap();
    assert_eq!(k.restore_source(&Actor::Human, &trashed).unwrap(), SOURCE);
    assert_same(&snapshot(&t), &before);
}

#[test]
fn only_pdfs_of_the_vault_and_only_a_person() {
    let (_t, k, card) = used();
    let agent = Actor::Agent {
        client: "claude".into(),
        session: "s1".into(),
    };
    assert!(k.trash_source(&agent, SOURCE, NOW).is_err());
    assert!(k.rename_source(&agent, SOURCE, "X", NOW).is_err());
    let added = k.add_highlights(&agent, SOURCE, &[quote("x")], false, NOW);
    assert!(added.is_err());
    assert!(k.trash_source(&Actor::Human, &card, NOW).is_err());
    let trashed = k.trash_source(&Actor::Human, SOURCE, NOW).unwrap();
    assert!(k.restore_source(&agent, &trashed).is_err());
    for bad in [
        ".trash/../sources/x.pdf",
        "sources/x.pdf",
        ".trash/20260101T000000Z/../../x.pdf",
        ".trash/20260101T000000Z/inbox/x.pdf",
    ] {
        assert!(k.restore_source(&Actor::Human, bad).is_err(), "{bad}");
        assert!(k.read_trashed(bad).is_err(), "{bad}");
    }
}

#[test]
fn a_pdf_kept_out_of_history_stays_out_wherever_it_goes() {
    let (t, k) = open();
    let list = t.vault.root().join(".git/info/exclude");
    let rule = "/sources/private.pdf\n";
    fs::create_dir_all(list.parent().unwrap()).unwrap();
    fs::write(&list, rule).unwrap();
    fs::create_dir_all(t.vault.root().join("sources")).unwrap();
    fs::write(t.vault.root().join("sources/private.pdf"), PDF).unwrap();
    let named = |path: &str| !k.log(Some(path), 5).unwrap().is_empty();

    let trashed = k
        .trash_source(&Actor::Human, "sources/private.pdf", NOW)
        .unwrap();
    k.commit_external().unwrap();
    assert!(!named(&trashed));
    let back = k.restore_source(&Actor::Human, &trashed).unwrap();
    assert_eq!(back, "sources/private.pdf");
    let done = k
        .rename_source(&Actor::Human, &back, "Still private", NOW)
        .unwrap();
    assert_eq!(done.commit, None);
    k.commit_external().unwrap();
    assert!(!named(&done.path));
    assert_eq!(fs::read(t.vault.root().join(&done.path)).unwrap(), PDF);

    // A rename that fails takes its line in the ignore list back too.
    let before = fs::read_to_string(&list).unwrap();
    let long = format!("{};{}", done.path, "x".repeat(2 * 1024 * 1024));
    let bib = format!("@string{{pdfs = {{{long}}}}}\n@misc{{a,\n  file = pdfs\n}}\n");
    put(&t, "sources/references.bib", &bib);
    let files = snapshot(&t);
    assert!(
        k.rename_source(&Actor::Human, &done.path, "Other", NOW)
            .is_err()
    );
    assert_eq!(fs::read_to_string(&list).unwrap(), before);
    assert_same(&snapshot(&t), &files);
}
