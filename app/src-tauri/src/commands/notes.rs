//! Note commands: thin wrappers over the kasten-core engine, which locks,
//! indexes and commits every write. Errors travel to the frontend as their
//! message.

use kasten_core::history::Actor;
use kasten_core::index::{Related, TaskRow};
use kasten_core::{
    Backlink, DayMention, Emptied, Hit, Instant, Kasten, NewNote, NoteFile, NoteMeta, NoteTasks,
    PageChange, Placed, Renamed, Saved, TaskSet, TasksChanged, ThingHit, TodoChange, Trashed,
};
use tauri::State;

pub use crate::open_vault::OpenVault;

pub(crate) const HUMAN: Actor = Actor::Human;

#[tauri::command(async)]
pub fn list_notes(state: State<'_, OpenVault>) -> Result<Vec<NoteMeta>, String> {
    state.run(Kasten::list)
}

#[tauri::command(async)]
pub fn notes_at(state: State<'_, OpenVault>, paths: Vec<String>) -> Result<Vec<NoteMeta>, String> {
    state.run(|k| k.notes_at(&paths))
}

#[tauri::command(async)]
pub fn read_note(state: State<'_, OpenVault>, path: String) -> Result<NoteFile, String> {
    state.run(|k| k.read(&path))
}

/// A new note; with a body, tags or properties, they are checked and
/// written in the same commit. A page first written in arrives with its
/// body, so its first input is one file and one commit.
#[tauri::command(async)]
pub fn create_note(
    state: State<'_, OpenVault>,
    new: NewNote,
    body: Option<String>,
    tags: Option<Vec<String>>,
    props: Option<serde_json::Map<String, serde_json::Value>>,
) -> Result<NoteFile, String> {
    let body = body.unwrap_or_default();
    let (tags, props) = (tags.unwrap_or_default(), props.unwrap_or_default());
    state.run(|k| {
        if body.trim().is_empty() && tags.is_empty() && props.is_empty() {
            k.create(&HUMAN, &new, Instant::now())
        } else {
            k.create_with_body(&HUMAN, &new, &body, &tags, &props, "create", Instant::now())
        }
    })
}

/// A quick note as a card, in the inbox or in `project`'s cards.
#[tauri::command(async)]
pub fn capture_note(
    state: State<'_, OpenVault>,
    markdown: String,
    tags: Vec<String>,
    project: Option<String>,
) -> Result<NoteFile, String> {
    state.run(|k| k.capture_in(&HUMAN, &markdown, &tags, project.as_deref(), Instant::now()))
}

#[tauri::command(async)]
pub fn save_note_body(
    state: State<'_, OpenVault>,
    path: String,
    body: String,
    base_hash: String,
) -> Result<Saved, String> {
    state.run(|k| k.save_body(&HUMAN, &path, &body, &base_hash, Instant::now()))
}

/// A note and its to-dos as its file has them now.
#[tauri::command(async)]
pub fn note_tasks(state: State<'_, OpenVault>, path: String) -> Result<NoteTasks, String> {
    state.run(|k| k.note_tasks(&path))
}

/// Ticks or unticks a to-do, with its next one when it repeats.
#[tauri::command(async)]
pub fn set_note_task(
    state: State<'_, OpenVault>,
    path: String,
    line: u32,
    done: bool,
    base_hash: String,
) -> Result<TaskSet, String> {
    state.run(|k| k.set_task(&HUMAN, &path, line, done, &base_hash, Instant::now()))
}

/// Ticks, unticks and dates many to-dos, and sets properties of `#task` pages,
/// as one change.
#[tauri::command(async)]
pub fn change_tasks(
    state: State<'_, OpenVault>,
    todos: Vec<TodoChange>,
    pages: Vec<PageChange>,
) -> Result<TasksChanged, String> {
    state.run(|k| k.change_tasks(&todos, &pages, Instant::now()))
}

#[tauri::command(async)]
pub fn set_note_meta(
    state: State<'_, OpenVault>,
    path: String,
    key: String,
    value: Option<String>,
    base_hash: Option<String>,
) -> Result<NoteFile, String> {
    // With the hash of the page as the window last read it, a file that changed since is not written over.
    state.run(|k| {
        k.set_meta_checked(
            &HUMAN,
            &path,
            &key,
            value.as_deref(),
            base_hash.as_deref(),
            Instant::now(),
        )
    })
}

#[tauri::command(async)]
pub fn trash_note(state: State<'_, OpenVault>, path: String) -> Result<String, String> {
    state.run(|k| k.trash(&HUMAN, &path, Instant::now()))
}

/// A journal day, made from its template on first open: the vault's, or a
/// project's when `project` (its folder name or title) is given.
#[tauri::command(async)]
pub fn journal_day(
    state: State<'_, OpenVault>,
    date: String,
    project: Option<String>,
) -> Result<NoteFile, String> {
    state.run(|k| k.journal(&HUMAN, project.as_deref(), &date, Instant::now()))
}

#[tauri::command(async)]
pub fn search_notes(
    state: State<'_, OpenVault>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<Hit>, String> {
    state.run(|k| k.search(&query, limit.unwrap_or(20)))
}

/// The things on boards and in diagrams whose words match.
#[tauri::command(async)]
pub fn search_things(
    state: State<'_, OpenVault>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<ThingHit>, String> {
    state.run(|k| k.search_things(&query, limit.unwrap_or(20)))
}

/// Notes whose links go to the note at `path`.
#[tauri::command(async)]
pub fn note_backlinks(state: State<'_, OpenVault>, path: String) -> Result<Vec<Backlink>, String> {
    state.run(|k| k.backlinks(&path))
}

/// Notes about the same things as the note at `path`, linked or not.
#[tauri::command(async)]
pub fn related_notes(
    state: State<'_, OpenVault>,
    path: String,
    limit: Option<usize>,
) -> Result<Vec<Related>, String> {
    state.run(|k| k.related(&path, limit.unwrap_or(8)))
}

#[tauri::command(async)]
pub fn note_mentions(
    state: State<'_, OpenVault>,
    title: String,
    path: String,
) -> Result<Vec<Backlink>, String> {
    state.run(|k| k.mentions(&title, &path))
}

/// Notes that link each day from `from` to `to`, outside to-dos (the calendar).
#[tauri::command(async)]
pub fn day_mentions(
    state: State<'_, OpenVault>,
    from: String,
    to: String,
) -> Result<Vec<DayMention>, String> {
    state.run(|k| k.day_mentions(&from, &to))
}

#[tauri::command(async)]
pub fn list_tasks(state: State<'_, OpenVault>) -> Result<Vec<TaskRow>, String> {
    state.run(Kasten::tasks)
}

#[tauri::command(async)]
pub fn apply_template(
    state: State<'_, OpenVault>,
    path: String,
    template: String,
    date: String,
) -> Result<NoteFile, String> {
    state.run(|k| k.apply_template(&HUMAN, &path, &template, &date, Instant::now()))
}

#[tauri::command(async)]
pub fn list_trash(state: State<'_, OpenVault>) -> Result<Vec<Trashed>, String> {
    state.run(Kasten::list_trash)
}

/// The text of something in the trash, to look at before restoring it.
#[tauri::command(async)]
pub fn read_trashed(state: State<'_, OpenVault>, trashed: String) -> Result<String, String> {
    state.run(|k| k.read_trashed(&trashed))
}

/// Empties the trash, which only the person at the window can do. What
/// goes stays in history, and undoing the commit brings it all back.
#[tauri::command(async)]
pub fn empty_trash(state: State<'_, OpenVault>) -> Result<Emptied, String> {
    state.run(|k| k.empty_trash(&HUMAN, Instant::now()))
}

#[tauri::command(async)]
pub fn restore_note(state: State<'_, OpenVault>, trashed: String) -> Result<NoteFile, String> {
    state.run(|k| k.restore_trashed(&HUMAN, &trashed))
}

#[tauri::command(async)]
pub fn rename_note(
    state: State<'_, OpenVault>,
    path: String,
    title: String,
    base_hash: Option<String>,
) -> Result<Renamed, String> {
    state.run(|k| k.rename_checked(&HUMAN, &path, &title, base_hash.as_deref(), Instant::now()))
}

/// The note turned into a card or page, with every file it moved.
#[tauri::command(async)]
pub fn convert_note(
    state: State<'_, OpenVault>,
    path: String,
    kind: String,
) -> Result<Placed, String> {
    state.run(|k| k.convert_placed(&HUMAN, &path, &kind, Instant::now()))
}

/// The page made a project of its own, with its sub-pages in it: every file
/// it moved.
#[tauri::command(async)]
pub fn page_to_project(state: State<'_, OpenVault>, path: String) -> Result<Placed, String> {
    state.run(|k| k.page_to_project(&path, Instant::now()))
}

/// The note moved, with its sub-pages: every file it moved.
#[tauri::command(async)]
pub fn move_note(
    state: State<'_, OpenVault>,
    path: String,
    project: Option<String>,
) -> Result<Placed, String> {
    state.run(|k| k.move_placed(&HUMAN, &path, project.as_deref()))
}

/// Moves a note back into the inbox, as Undo of filing it out asks.
#[tauri::command(async)]
pub fn move_to_inbox(state: State<'_, OpenVault>, path: String) -> Result<Placed, String> {
    state.run(|k| k.move_to_inbox(&HUMAN, &path))
}

/// Puts the page at `path` inside the page at `parent`, or with none makes
/// it a page of its own; says where every file went.
#[tauri::command(async)]
pub fn nest_note(
    state: State<'_, OpenVault>,
    path: String,
    parent: Option<String>,
) -> Result<Placed, String> {
    state.run(|k| k.nest_placed(&HUMAN, &path, parent.as_deref(), Instant::now()))
}

/// Stores the order the sub-pages of the page at `parent` show in (their
/// ids, first to last); the page's file is the only one that changes.
#[tauri::command(async)]
pub fn reorder_children(
    state: State<'_, OpenVault>,
    parent: String,
    ids: Vec<String>,
) -> Result<NoteFile, String> {
    state.run(|k| k.reorder_children(&HUMAN, &parent, &ids, Instant::now()))
}

#[tauri::command(async)]
pub fn duplicate_note(state: State<'_, OpenVault>, path: String) -> Result<NoteFile, String> {
    state.run(|k| k.duplicate(&HUMAN, &path, Instant::now()))
}
