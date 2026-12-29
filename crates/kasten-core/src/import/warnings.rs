//! What an import has to tell: what reads differently here (nothing of it
//! lost), and what did not come across. Each is a sentence that counts, with
//! the first few it is about; the report page lists all of them.

use std::collections::{BTreeMap, HashMap, HashSet};

use super::plan::{MAX_FILE_BYTES, plural};

/// One kind of thing to tell. The order here is the order they are told in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Warn {
    // Changed on the way.
    /// Each told in the whole sentence that is its words.
    Databases,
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
    Titles,
    BadFrontmatter,
    // Not brought over, or not as it was.
    LeftAlone,
    Edited,
    NotText,
    Unreadable,
    TooBig,
    Elsewhere,
    Hidden,
    MoreThanText,
    LostRelations,
    PropertyLinks,
    MissingBoardFile,
    TagKept,
    NewColumns,
    BadBoard,
    LostBlocks,
    Queries,
    Macros,
    Comments,
    PictureSizes,
    DateDetails,
    TimeZones,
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

    /// Whether it is told of what stays as it is here: that something new in
    /// the folder does not come in is never kept quiet.
    fn always(self) -> bool {
        matches!(self, Warn::LeftAlone | Warn::Edited)
    }
}

/// Something to tell of one thing in the source.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub(crate) struct Item {
    /// What it is in the source, or a name of its own.
    pub about: String,
    /// What to say of it, when that is more than its name.
    pub words: Option<String>,
}

#[derive(Debug, Default)]
pub(crate) struct Warnings {
    by: BTreeMap<Warn, Vec<Item>>,
    /// What came in before and stays as it is here: nothing to tell about it.
    quiet: HashSet<String>,
    /// The names of things that are known in the source by something else.
    names: HashMap<String, String>,
}

/// One thing to tell: its sentence, and everything it is about.
pub(crate) struct Told {
    pub change: bool,
    pub sentence: String,
    pub items: Vec<Item>,
}

impl Warnings {
    pub fn add(&mut self, warn: Warn, what: impl Into<String>) {
        self.push(warn, what.into(), None);
    }

    /// `add`, saying `words` of `about` instead of its name.
    pub fn add_words(&mut self, warn: Warn, about: &str, words: String) {
        self.push(warn, about.to_owned(), Some(words));
    }

    fn push(&mut self, warn: Warn, about: String, words: Option<String>) {
        if warn.always() || !self.quiet.contains(&about) {
            self.by.entry(warn).or_default().push(Item { about, words });
        }
    }

    /// Says `name` wherever `key` is told about.
    pub fn call(&mut self, key: &str, name: &str) {
        self.names.insert(key.to_owned(), name.to_owned());
    }

    /// What is shown for `item`.
    pub fn shown<'a>(&'a self, item: &'a Item) -> &'a str {
        let name = || self.names.get(&item.about).unwrap_or(&item.about);
        item.words.as_ref().unwrap_or_else(name)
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
            .is_some_and(|all| all.iter().any(|item| item.about == what))
    }

    /// Everything to tell, the changes first.
    pub fn told(&self) -> Vec<Told> {
        let databases = self.by.get(&Warn::Databases).into_iter().flatten();
        let databases = databases.map(|item| Told {
            change: true,
            sentence: self.shown(item).to_owned(),
            items: Vec::new(),
        });
        let others = self
            .by
            .iter()
            .filter(|(warn, _)| **warn != Warn::Databases)
            .filter_map(|(warn, all)| {
                let mut seen = HashSet::new();
                let said: Vec<&Item> = all
                    .iter()
                    .filter(|item| warn.always() || !self.quiet.contains(&item.about))
                    .collect();
                let items: Vec<Item> = said
                    .iter()
                    .filter(|item| seen.insert(**item))
                    .map(|item| (*item).clone())
                    .collect();
                let shown: Vec<&str> = items.iter().map(|item| self.shown(item)).collect();
                let sentence = sentence(*warn, said.len(), &shown);
                (!said.is_empty()).then(|| Told {
                    change: warn.is_change(),
                    sentence,
                    items,
                })
            });
        databases.chain(others).collect()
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

fn sentence(warn: Warn, n: usize, items: &[&str]) -> String {
    let many = n != 1;
    let (was, is) = if many { ("were", "are") } else { ("was", "is") };
    let mut list = items[..items.len().min(5)].join(", ");
    if items.len() > 5 {
        list.push_str(&format!(" and {} more", items.len() - 5));
    }
    let notes = plural(n, "note", "notes");
    let pages = plural(items.len(), "page", "pages");
    match warn {
        Warn::Databases => list,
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
        Warn::Titles => format!(
            "{} a character that a link cannot hold ([ ] | # ^). {} without it: {list}.",
            plural(n, "title had", "titles had"),
            if many {
                "They are written"
            } else {
                "It is written"
            }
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
        Warn::NotText => format!(
            "{} not UTF-8 text, so no page was made of {}. {} kept with the project's files as {}: {list}.",
            plural(n, "file is", "files are"),
            if many { "them" } else { "it" },
            if many { "They are" } else { "It is" },
            if many { "they are" } else { "it is" }
        ),
        Warn::Unreadable => format!(
            "{} could not be read on this computer and {was} left out: {list}.",
            plural(n, "file", "files")
        ),
        Warn::TooBig => format!(
            "{} over {} MB {was} left out: {list}.",
            plural(n, "file", "files"),
            MAX_FILE_BYTES / 1024 / 1024
        ),
        Warn::Elsewhere => format!(
            "{} to another place and {was} not followed. To bring in what is there, import that place too: {list}.",
            plural(n, "file or folder leads", "files and folders lead")
        ),
        Warn::Hidden => format!(
            "{} left out, as programs keep their own files that way: {list}.",
            plural(
                n,
                "hidden file or folder was",
                "hidden files and folders were"
            )
        ),
        Warn::MoreThanText => format!(
            "{} more than a page here can show, such as a form, a drawing, a video or a script. The original is kept and linked at the end of its page: {list}.",
            plural(n, "web page holds", "web pages hold")
        ),
        Warn::LostRelations => format!(
            "{} from a row to a page that is not here. The name stands as text on the row's page: {list}.",
            plural(n, "link leads", "links lead")
        ),
        Warn::PropertyLinks => format!(
            "{} to a place that changed, and could not be written anew. It {is} as it was: {list}.",
            plural(n, "property links", "properties link")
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
        Warn::NewColumns => format!(
            "{} not among the properties the tag has here. The values are on the pages; add the property to the tag to see it in a view: {list}.",
            plural(n, "column is", "columns are")
        ),
        Warn::BadBoard => format!(
            "{} {is} damaged, so no whiteboard was made of {}. {} kept with the project's files as {}: {list}.",
            plural(n, "canvas", "canvases"),
            if many { "them" } else { "it" },
            if many { "They are" } else { "It is" },
            if many { "they are" } else { "it is" }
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
            "A date property holds a day. The hour of {} is left out there and kept only here: {list}.",
            plural(n, "date", "dates")
        ),
        Warn::TimeZones => format!(
            "{} a time zone by its letters, which a date property does not hold. The time stays as it was written, without the zone: {list}.",
            plural(n, "date names", "dates name")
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
