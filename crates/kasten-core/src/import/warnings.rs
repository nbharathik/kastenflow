//! What an import has to tell: what reads differently here (nothing of it
//! lost), and what did not come across. Each is a sentence that counts, with
//! the first few it is about; the report page lists all of them.

use std::collections::{BTreeMap, HashSet};

use super::plan::{MAX_FILE_BYTES, plural};

/// One kind of thing to tell. The order here is the order they are told in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Warn {
    // Changed on the way.
    Outline,
    TodoStates,
    TodoDates,
    Properties,
    BlockLinks,
    BoldHeadings,
    Highlights,
    Checkboxes,
    NoteType,
    LooseFiles,
    OriginalId,
    BadFrontmatter,
    // Not brought over, or not as it was.
    LeftAlone,
    Edited,
    NotText,
    TooBig,
    MissingBoardFile,
    TagKept,
    BadBoard,
    LostBlocks,
    Queries,
    Macros,
    Comments,
    PictureSizes,
    DateDetails,
    AppData,
    Trashed,
    TimeLogs,
    EmptyPages,
    OtherFormats,
    RemoteFiles,
    MissingFiles,
    Encrypted,
}

impl Warn {
    /// Whether it says what reads differently, rather than what is missing.
    fn is_change(self) -> bool {
        self <= Warn::BadFrontmatter
    }
}

#[derive(Debug, Default)]
pub(crate) struct Warnings {
    by: BTreeMap<Warn, Vec<String>>,
    /// What came in before and stays as it is here: nothing to tell about it.
    quiet: HashSet<String>,
}

/// One thing to tell: its sentence, and everything it is about.
pub(crate) struct Told {
    pub change: bool,
    pub sentence: String,
    pub items: Vec<String>,
}

impl Warnings {
    pub fn add(&mut self, warn: Warn, what: impl Into<String>) {
        let what = what.into();
        if !self.quiet.contains(&what) {
            self.by.entry(warn).or_default().push(what);
        }
    }

    /// `add` once for each of `count`.
    pub fn add_many(&mut self, warn: Warn, what: &str, count: usize) {
        for _ in 0..count {
            self.add(warn, what);
        }
    }

    /// From now on, and for what was said so far, nothing about `what`.
    pub fn hush(&mut self, what: &str) {
        self.quiet.insert(what.to_owned());
    }

    /// Whether something was told about `what` under `warn`.
    pub fn has(&self, warn: Warn, what: &str) -> bool {
        self.by
            .get(&warn)
            .is_some_and(|all| all.iter().any(|item| item == what))
    }

    /// Everything to tell, the changes first.
    pub fn told(&self) -> Vec<Told> {
        self.by
            .iter()
            .filter_map(|(warn, all)| {
                let mut seen = HashSet::new();
                let said: Vec<&String> = all
                    .iter()
                    .filter(|item| !self.quiet.contains(*item))
                    .collect();
                let items: Vec<String> = said
                    .iter()
                    .filter(|item| seen.insert(item.as_str()))
                    .map(|item| (*item).clone())
                    .collect();
                (!said.is_empty()).then(|| Told {
                    change: warn.is_change(),
                    sentence: sentence(*warn, said.len(), &items),
                    items,
                })
            })
            .collect()
    }

    /// One sentence for each kind of thing, naming up to five of what it is
    /// about: the changes, or what did not come across.
    pub fn sentences(&self, changes: bool) -> Vec<String> {
        self.told()
            .into_iter()
            .filter(|told| told.change == changes)
            .map(|told| told.sentence)
            .collect()
    }
}

fn sentence(warn: Warn, n: usize, items: &[String]) -> String {
    let many = n != 1;
    let (was, is) = if many { ("were", "are") } else { ("was", "is") };
    let mut list = items.iter().take(5).cloned().collect::<Vec<_>>().join(", ");
    if items.len() > 5 {
        list.push_str(&format!(" and {} more", items.len() - 5));
    }
    let notes = plural(n, "note", "notes");
    let pages = plural(items.len(), "page", "pages");
    match warn {
        Warn::Outline => format!(
            "{} an outline of bullets. An outermost bullet is a paragraph now, with what was under it as a list below; a plain list, and one with to-dos in it, stays a list, nested as it was. Fold marks, block colours and block ids are left out.",
            plural(n, "page was", "pages were")
        ),
        Warn::TodoStates => format!(
            "{} TODO, DOING, DONE and the like in front. TODO and LATER are open to-dos, DONE is a ticked one; the others say so in words (Doing, Waiting, Cancelled): {list}.",
            plural(n, "to-do had", "to-dos had")
        ),
        Warn::TodoDates => format!(
            "{} a scheduled day or a deadline. It is written as @2026-10-02 in the line, the deadline where there were both, and any repeat in words: {list}.",
            plural(n, "bullet had", "bullets had")
        ),
        Warn::Properties => format!(
            "`key:: value` lines at the top of a page are its properties now; those of a bullet stand under it as `key: value`: {list}."
        ),
        Warn::BlockLinks => format!(
            "{} to a single block. {} to its page now and {} the block's words: {list}.",
            plural(n, "link led", "links led"),
            if many { "They lead" } else { "It leads" },
            if many { "show" } else { "shows" }
        ),
        Warn::BoldHeadings => format!(
            "{} inside a list {is} in bold instead: {list}.",
            plural(n, "heading", "headings")
        ),
        Warn::Highlights => format!(
            "{} (`==words==`) {is} highlighted in yellow the way KastenFlow writes it: {list}.",
            plural(n, "highlight", "highlights")
        ),
        Warn::Checkboxes => format!(
            "{} neither open nor ticked. {} in words what {} (Doing, Cancelled): {list}.",
            plural(n, "to-do was", "to-dos were"),
            if many { "They say" } else { "It says" },
            if many { "they were" } else { "it was" }
        ),
        Warn::NoteType => format!(
            "{notes} had a `type` of {} own; it is kept as `note-type`, since `type` says what kind of note it is in KastenFlow: {list}.",
            if many { "their" } else { "its" }
        ),
        Warn::OriginalId => format!(
            "{notes} had an `id` that is not a KastenFlow id; it is kept as `original-id`: {list}."
        ),
        Warn::BadFrontmatter => format!(
            "{notes} had frontmatter that is not valid YAML; it is kept at the top of the page as a code block: {list}."
        ),
        Warn::LeftAlone => format!(
            "{} from an earlier import {is} gone here, so {} out: {list}.",
            plural(n, "thing", "things"),
            if many { "they stay" } else { "it stays" }
        ),
        Warn::Edited => format!(
            "{} changed in the folder and here since the last import. What is here stays as it is; look in the folder for the rest: {list}.",
            plural(n, "note", "notes")
        ),
        Warn::NotText => format!("{notes} {is} not UTF-8 text and {was} left out: {list}."),
        Warn::TooBig => format!(
            "{} over {} MB {was} left out: {list}.",
            plural(n, "file", "files"),
            MAX_FILE_BYTES / 1024 / 1024
        ),
        Warn::MissingBoardFile => format!(
            "{} {} to a file that is not in the import: {list}.",
            plural(n, "board card", "board cards"),
            if many { "point" } else { "points" }
        ),
        Warn::TagKept => format!(
            "{} already had a schema here, which is kept as it was: {list}.",
            plural(n, "tag", "tags")
        ),
        Warn::BadBoard => format!(
            "{} {is} not valid JSON Canvas and {was} left out: {list}.",
            plural(n, "canvas", "canvases")
        ),
        Warn::LostBlocks => format!(
            "{} to a block that is not in the folder; the reference stays as it was written: {list}.",
            plural(n, "link leads", "links lead")
        ),
        Warn::Queries => format!(
            "{} not run here; the question stays as code: {list}.",
            plural(n, "live query does", "live queries do")
        ),
        Warn::Macros => format!(
            "{} ({{{{…}}}}) only the other app understands {} as text: {list}.",
            plural(n, "command", "commands"),
            if many { "stay" } else { "stays" }
        ),
        Warn::Comments => format!(
            "{} comments between %% marks, which Obsidian hides. They are ordinary text here: {list}.",
            plural(items.len(), "page has", "pages have")
        ),
        Warn::PictureSizes => format!(
            "{} a size of its own; {} shown at the usual size: {list}.",
            plural(n, "picture had", "pictures had"),
            if many { "they are" } else { "it is" }
        ),
        Warn::DateDetails => format!(
            "A date property holds a day. The hour of {} is left out: {list}.",
            plural(n, "date", "dates")
        ),
        Warn::AppData => {
            format!("The other app's own files, which hold no notes, were left out: {list}.")
        }
        Warn::EmptyPages => format!(
            "{} a name but nothing on {} and {was} not made: {list}.",
            plural(n, "page had", "pages had"),
            if many { "them" } else { "it" }
        ),
        Warn::Trashed => format!(
            "{} in the other app's trash and {was} not brought over: {list}.",
            plural(n, "card or board was", "cards and boards were")
        ),
        Warn::TimeLogs => format!("Clock times (LOGBOOK) on {pages} were left out: {list}."),
        Warn::LooseFiles => format!(
            "No page shows or links to {}. {} kept with the project's files: {list}.",
            plural(n, "file", "files"),
            if many { "They are" } else { "It is" },
        ),
        Warn::OtherFormats => format!(
            "{} in a format KastenFlow does not open. {} kept with the project's files as {}: {list}.",
            plural(n, "file is", "files are"),
            if many { "They are" } else { "It is" },
            if many { "they are" } else { "it is" }
        ),
        Warn::RemoteFiles => format!(
            "{} on the other app's servers, not in the export. The links stay, and work as long as they are kept there: {list}.",
            plural(n, "picture or file is", "pictures and files are")
        ),
        Warn::MissingFiles => format!(
            "{} named in the notes but not in the export: {list}.",
            plural(n, "file is", "files are")
        ),
        Warn::Encrypted => format!(
            "Encrypted text in {notes} can't be read without its password and {is} left out: {list}."
        ),
    }
}
