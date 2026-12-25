//! Second versions of a file, known by their names: the ones KastenFlow keeps
//! when two edits met, and the ones OneDrive, Dropbox, Nextcloud and
//! Syncthing leave. One list for Health, the status bar and the check.

use serde::Serialize;

/// A copy, and the file it is a second version of.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Copy {
    pub path: String,
    /// The file it was made from, when that is still there.
    pub original: Option<String>,
    /// What left it, as people know it.
    pub by: &'static str,
}

/// What a name says about a copy.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Named {
    /// The path of the file it was made from.
    pub original: String,
    pub by: &'static str,
    /// Whether the name alone settles it. OneDrive only adds the computer's
    /// name, which a page may have in its title: then the original must be
    /// there too.
    pub certain: bool,
}

pub(crate) const KASTEN: &str = "KastenFlow";
pub(crate) const LATEST: &str = "Get latest";

/// How "conflict" begins in the words Dropbox and Nextcloud put into names,
/// in the languages they are used in most.
const CONFLICT: [&str; 3] = ["conflict", "konflikt", "conflit"];

/// Splits a file name before its ending, both parts of `.drawio.svg` in it.
pub(crate) fn split(name: &str) -> Option<(&str, &str)> {
    let dot = name
        .strip_suffix(".svg")
        .and_then(|source| source.ends_with(".drawio").then(|| source.rfind('.'))?)
        .or_else(|| name.rfind('.'))?;
    (dot > 0).then(|| name.split_at(dot))
}

/// Whether `word` is a day, as `2026-12-24`.
fn is_day(word: &str) -> bool {
    crate::engine::is_day(word)
        && ("01"..="12").contains(&&word[5..7])
        && ("01"..="31").contains(&&word[8..])
}

/// `Plan (X's conflicted copy 2026-12-24).md`, and KastenFlow's own.
fn in_brackets(stem: &str) -> Option<(&str, &'static str)> {
    let inner = stem.strip_suffix(')')?;
    let at = inner.rfind(" (")?;
    let words = inner[at + 2..].to_lowercase();
    // A page can be about a conflict, also one of a year: the day the copy
    // was made is what tells, and every program writes it the same way.
    if !words.split([' ', ',', ')']).any(is_day) {
        return None;
    }
    let from = |start: &str| {
        words
            .strip_prefix(start)
            .is_some_and(|rest| rest.split(' ').next().is_some_and(is_day))
    };
    let by = if from("conflict ") {
        KASTEN
    } else if from("from other computer ") {
        LATEST
    } else if from("conflicted copy ") {
        "Nextcloud"
    } else if CONFLICT.iter().any(|word| words.contains(word)) {
        "Dropbox"
    } else {
        return None;
    };
    Some((&stem[..at], by))
}

/// `Plan-LAPTOP-7QK2M9XA.md`: OneDrive adds the name of the computer.
fn after_a_computer<'a>(stem: &'a str, computer: &str) -> Option<&'a str> {
    let own = |tail: &str| !computer.is_empty() && tail.eq_ignore_ascii_case(computer);
    let as_windows_names = |tail: &str| {
        tail.split_once('-').is_some_and(|(kind, id)| {
            matches!(kind, "DESKTOP" | "LAPTOP" | "WIN")
                && (7..=11).contains(&id.len())
                && id
                    .bytes()
                    .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
        })
    };
    // A second copy has a number after the name.
    let numbered = stem
        .rsplit_once('-')
        .filter(|(_, n)| !n.is_empty() && n.len() < 3 && n.bytes().all(|b| b.is_ascii_digit()))
        .map(|(before, _)| before);
    [Some(stem), numbered]
        .into_iter()
        .flatten()
        .find_map(|stem| {
            stem.match_indices('-')
                .find(|(at, _)| own(&stem[at + 1..]) || as_windows_names(&stem[at + 1..]))
                .map(|(at, _)| &stem[..at])
        })
        .filter(|before| !before.is_empty())
}

/// `Plan.sync-conflict-20261224-093000-ABCDEFG.md`, Syncthing's.
fn of_syncthing(name: &str) -> Option<String> {
    let (before, rest) = name.split_once(".sync-conflict-")?;
    let (marks, ending) = match rest.split_once('.') {
        Some((marks, ending)) => (marks, format!(".{ending}")),
        None => (rest, String::new()),
    };
    let day = marks.split('-').next()?;
    (!before.is_empty() && day.len() == 8 && day.bytes().all(|b| b.is_ascii_digit()))
        .then(|| format!("{before}{ending}"))
}

/// What the name of `path` says about it; None for a file that is no copy.
/// `computer` is this computer's name.
pub(crate) fn named(path: &str, computer: &str) -> Option<Named> {
    let (dir, name) = path
        .rfind('/')
        .map_or(("", path), |at| path.split_at(at + 1));
    let found = |original: String, by, certain| {
        Some(Named {
            original: format!("{dir}{original}"),
            by,
            certain,
        })
    };
    if let Some(original) = of_syncthing(name) {
        return found(original, "Syncthing", true);
    }
    let (stem, ending) = split(name)?;
    if let Some((before, by)) = in_brackets(stem) {
        return found(format!("{before}{ending}"), by, true);
    }
    let before = after_a_computer(stem, computer)?;
    found(format!("{before}{ending}"), "OneDrive", false)
}

/// The title a copy's own was made from, which has the same words after it as
/// the file's name.
pub(crate) fn title_before(title: &str) -> Option<&str> {
    in_brackets(title).map(|(before, _)| before)
}

/// The name of this computer, asked for once.
pub(crate) fn this_computer() -> &'static str {
    static NAME: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    NAME.get_or_init(crate::engine::computer_name)
}

/// The copy at `path`, if it is one; `there` says whether a file exists.
pub(crate) fn copy_at(path: &str, computer: &str, there: impl Fn(&str) -> bool) -> Option<Copy> {
    let named = named(path, computer)?;
    let original = Some(named.original).filter(|original| there(original));
    (named.certain || original.is_some()).then(|| Copy {
        path: path.to_owned(),
        original,
        by: named.by,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_the_copies_every_program_leaves() {
        for (path, original, by) in [
            ("a/Plan (conflict 2026-10-06 09-30).md", "a/Plan.md", KASTEN),
            (
                "a/Plan (conflict 2026-10-06 09-30 2).md",
                "a/Plan.md",
                KASTEN,
            ),
            (
                "b (conflict 2026-10-06 09-30).drawio.svg",
                "b.drawio.svg",
                KASTEN,
            ),
            (
                "p (from other computer 2026-09-28 10-20).md",
                "p.md",
                LATEST,
            ),
            (
                "Plan (Ada's conflicted copy 2026-12-24).md",
                "Plan.md",
                "Dropbox",
            ),
            (
                "Plan (In Konflikt stehende Kopie von Ada 2026-12-24).md",
                "Plan.md",
                "Dropbox",
            ),
            (
                "Plan (conflicted copy 2026-12-24 093000).md",
                "Plan.md",
                "Nextcloud",
            ),
            (
                "x/Plan.sync-conflict-20261224-093000-7QK2M9X.md",
                "x/Plan.md",
                "Syncthing",
            ),
            ("Plan-LAPTOP-7QK2M9XA.md", "Plan.md", "OneDrive"),
            (
                "Trip-to-Rome-DESKTOP-7QK2M9X-2.canvas",
                "Trip-to-Rome.canvas",
                "OneDrive",
            ),
            ("Plan-studio.md", "Plan.md", "OneDrive"),
        ] {
            let copy = named(path, "Studio").unwrap_or_else(|| panic!("{path}"));
            assert_eq!((copy.original.as_str(), copy.by), (original, by), "{path}");
        }
    }

    #[test]
    fn a_page_about_conflicts_is_no_copy() {
        for path in [
            "Trip (conflict resolution).md",
            "Conflict 2026.md",
            "Plan (2026).md",
            "Korea (conflict 1950).md",
            "Syria (war and conflict since 2011).md",
            "Border (conflict 1950-1953).md",
            "Talks (Konflikt 2011-99-01).md",
            "Plan (draft 2).md",
            "my-laptop-notes.md",
            "Plan-2.md",
            "notes.sync-conflict-handling.md",
        ] {
            assert_eq!(named(path, "Studio"), None, "{path}");
        }
        // A title that ends in the computer's name, without a page of the rest.
        assert_eq!(copy_at("Set up-studio.md", "studio", |_| false), None);
    }
}
