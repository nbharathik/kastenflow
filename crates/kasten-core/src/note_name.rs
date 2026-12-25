//! What makes a file a note: its ending. KastenFlow names its own notes
//! `.md`; a folder from somewhere else can also hold `.markdown` files and
//! endings in capitals. They are notes like any other. One that is renamed or
//! moved to a free name gets `.md`, as every name KastenFlow makes.

use std::path::Path;

/// The ending of the notes KastenFlow makes.
pub const NOTE_EXT: &str = ".md";

/// The endings of a note, in capitals or not.
pub(crate) const ENDINGS: [&str; 2] = [NOTE_EXT, ".markdown"];

/// `path` without the ending of a note; None when it has none.
pub fn note_stem(path: &str) -> Option<&str> {
    ENDINGS.iter().find_map(|end| {
        let at = path.len().checked_sub(end.len())?;
        let tail = path.get(at..)?;
        tail.eq_ignore_ascii_case(end).then(|| &path[..at])
    })
}

/// `path` without the ending of a note, or as it is when it has none: how a
/// file is named to a person.
pub fn without_ending(path: &str) -> &str {
    note_stem(path).unwrap_or(path)
}

/// Whether `path` names a note by its ending.
pub fn is_note(path: &str) -> bool {
    note_stem(path).is_some()
}

/// Whether `path` ends in `ext`, where `.md` stands for every ending of a note.
pub(crate) fn ends_in(path: &str, ext: &str) -> bool {
    path.ends_with(ext) || (ext == NOTE_EXT && is_note(path))
}

/// The name the files beside a note begin with: `a/b` for `a/b.md`. A note
/// with another ending keeps it, `a/b.markdown`, so that it never shares them
/// with a `b.md` beside it.
pub(crate) fn companion_stem(note: &str) -> Option<&str> {
    note.strip_suffix(NOTE_EXT)
        .or_else(|| is_note(note).then_some(note))
}

/// The note whose files begin with `stem`: the other way round.
pub(crate) fn note_of_companion(stem: &str) -> String {
    if is_note(stem) {
        stem.to_owned()
    } else {
        format!("{stem}{NOTE_EXT}")
    }
}

/// Whether `rel` names the file at `path` the way its folder does. Where
/// capitals do not count, `plan.MD` also finds `plan.md`, and one note would
/// have two names: only the folder's own counts for an unusual ending.
pub(crate) fn spelled_as_on_disk(rel: &str, path: &Path) -> bool {
    if rel.ends_with(NOTE_EXT) || !is_note(rel) || path.symlink_metadata().is_err() {
        return true;
    }
    let (Some(dir), Some(name)) = (path.parent(), path.file_name()) else {
        return true;
    };
    std::fs::read_dir(dir).is_ok_and(|entries| {
        entries
            .flatten()
            .any(|entry| entry.file_name().as_os_str() == name)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_a_note_by_its_ending() {
        for path in ["a.md", "a.MD", "x/Read Me.markdown", "x/B.Markdown", "é.Md"] {
            assert!(is_note(path), "{path}");
        }
        for path in ["a.mdx", "md", "a.canvas", "amarkdown", "a.md.txt", "日本"] {
            assert!(!is_note(path), "{path}");
        }
        assert_eq!(note_stem("x/B.Markdown"), Some("x/B"));
        assert_eq!(without_ending("x/B.MD"), "x/B");
        assert_eq!(without_ending("x/b.deck"), "x/b.deck");
        assert!(ends_in("a.MD", ".md") && !ends_in("a.MD", ".canvas"));
    }

    #[test]
    fn two_notes_never_share_the_files_beside_them() {
        for note in ["a/b.md", "a/b.MD", "a/b.markdown"] {
            let stem = companion_stem(note).unwrap();
            assert_eq!(note_of_companion(stem), note);
        }
        assert_eq!(companion_stem("a/b.md"), Some("a/b"));
        assert_eq!(companion_stem("a/b.markdown"), Some("a/b.markdown"));
        assert_eq!(companion_stem("a/b.canvas"), None);
    }
}
