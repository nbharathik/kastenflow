//! Kasten core: the single owner of every vault read, write, index update and
//! git commit. The desktop app, CLI, MCP server and chat are thin shells over
//! this crate, so guardrails live in exactly one place.
//!
//! It holds the vault model and frontmatter, atomic writes, the ops on notes,
//! boards, tags, sources and highlights, the SQLite index, git history with
//! undo and backup, agent sessions with their guardrails and proposals, and
//! the importers. `Kasten` (engine/) runs every op under one write lock and
//! commits it.

pub mod agent;
pub mod alike;
pub mod animation;
mod aside;
pub mod assets;
mod atomic;
pub mod automation;
pub mod backup;
pub mod batch;
pub mod bib;
pub mod board;
pub mod bridge;
pub mod bundle;
pub(crate) mod capture;
mod captures;
pub mod cite;
pub mod clashes;
pub mod clip;
pub mod collections;
pub mod comments;
pub mod companions;
pub mod config;
pub mod config_keys;
mod config_merge;
mod copies;
pub mod dates;
pub mod days;
pub mod deck;
pub mod desk;
pub mod diagrams;
pub mod diff;
mod engine;
mod error;
pub mod extract;
pub mod frontmatter;
#[doc(hidden)]
pub mod generate;
pub mod graph;
pub mod guard;
mod hard_links;
pub mod history;
mod id;
pub mod import;
pub mod in_use;
pub mod index;
mod journal_path;
pub mod latex;
pub mod links;
pub mod local_paths;
mod lock;
mod loose;
mod marks;
pub mod merge;
mod merge_note;
mod moving;
mod natural;
mod note;
pub mod note_name;
pub mod note_text;
mod old_text;
mod ops;
pub mod pages;
pub mod plan;
pub mod policy;
mod preimage;
mod project_names;
pub mod props;
pub mod publish;
mod readable;
mod rename;
pub mod repeat;
pub mod replace;
mod rollback;
mod save;
mod search;
pub mod sections;
pub mod skills;
mod skills_input;
mod skills_setup;
mod slug;
pub mod smart;
pub mod sources;
mod sqlite_file;
mod standing;
pub mod structure;
pub mod studio;
mod survey;
mod synced;
pub mod tag_query;
pub mod tag_yaml;
pub mod tags;
mod template_vars;
mod templated;
pub mod text_highlights;
pub mod thought;
mod time;
mod trash;
mod underway;
mod vault;
pub mod vectors;
pub mod veil;
pub mod watch;
pub mod widget;

pub use aside::keep_aside;
pub use captures::TRAILER as CAPTURES_TRAILER;
pub use config::Config;
pub use copies::Copy as SecondCopy;
pub use engine::DiagramPicture;
pub use engine::KeptReferences;
pub use engine::KeptThought;
pub use engine::MOST_JOURNAL_DAYS;
pub use engine::NamedBlock;
pub use engine::NewProject;
pub use engine::PersonBatch;
pub use engine::SkillChoice;
pub use engine::SourceRenamed;
pub use engine::TakenIn;
pub use engine::UndonePage;
pub use engine::tag_props;
pub use engine::{Activity, ActivityIndex};
pub use engine::{
    AddedKit, BACKUP_FILES_KEPT, BackupFile, BackupFileRecord, BackupFileStatus, BackupRecord,
    BackupTrial, BoardApplied, BoardInfo, Brainstormed, ChangedFile, DeckInfo, Emptied,
    HiddenFromAi, Idea, Kasten, KitInfo, Latest, LatestOutcome, MAX_ASSET_BYTES, MAX_BIB_BYTES,
    MAX_IDEAS, NoteRef, NoteStats, Outcome, Placed, Problem, ProjectBack, QUIET_MS, Report,
    SessionInfo, Tick, TriedFrom, UndoConflict, Undone, VaultRestore, computer_name, kits,
};
pub use engine::{AgentNow, AgentState, AgentsNow, Together};
pub use engine::{
    AppliedSetup, SavedSetup, SetupGone, SetupInfo, SetupPage, SetupPlan, SetupSource, SetupTarget,
    SetupThing, setups,
};
pub use engine::{DayChange, MAX_TASK_CHANGES, NextWritten, PageChange, TasksChanged, TodoChange};
pub use engine::{DeckEdit, DeckMoved, DecksSaved, MAX_SAVE_DECKS, SaveDecksRequest};
pub use engine::{Digest, DigestSession};
pub use engine::{
    Expected, MAX_REPLACE_NOTES, MAX_REPLACEMENTS, NoteMatches, ReplaceRequest, ReplaceScope,
    Replaced, WideReplace,
};
pub use engine::{Happened, HappenedAgent, HappenedPage, HappenedProject, HappenedTodo};
pub use engine::{
    Health, HealthCounts, HistoryHealth, HistoryTrouble, IndexHealth, LastCheck, TrashHealth,
    Unlisted, WhileAway, vault_id_at,
};
pub use engine::{KeptAsset, TrashedAssets};
pub use engine::{
    LastUpdate, LatestActivity, NextAction, PROJECT_HEALTHS, PROJECT_STATUSES, ProjectState,
    ProjectSummary, StandingSaved, TaskCounts,
};
pub use engine::{MAX_TAGGED, TagAdded, TagRename};
pub use engine::{MadeNote, Turned};
pub use engine::{MadeSmart, NewSmartPage, SavedSmartTemplate, SmartTemplate, SmartTemplateInfo};
pub use engine::{Merged, MoveTo, MoveWhat, MovedBlocks};
pub use engine::{NewStudio, StudioInfo};
pub use engine::{NoteTasks, TaskSet};
pub use engine::{PaperFile, PaperPack};
pub use engine::{ProjectSmart, SMART_PLUGIN, SMART_PROJECT_KEY};
pub use engine::{ProposalPart, SettledPart};
pub use engine::{Revision, RevisionArea, area_of, shipped_template};
pub use engine::{SavedAction, Voice, VoiceTake};
pub use engine::{SourceChapter, SourceNotes};
pub use error::{Error, Result};
pub use history::{GitAsks, HistorySource, LeftOut, Packed, keep_trust_in, know_vaults};
pub use id::ulid_at;
pub use journal_path::{journal_path, journal_path_in, project_journal_of};
pub use local_paths::{APP_ID, app_settings_dir};
pub use lock::WriteLock;
pub use marks::AgentMark;
pub use moving::{duplicate_note, move_note, nest_note};
pub use note::{AI_ACTION, AUTOMATION, NoteFile, NoteMeta, content_hash, wiki_links};
pub use note_text::Encoding;
pub use ops::{Kind, NewNote, Saved, create_note, save_body, set_meta, trash_note};
pub use rename::{Renamed, rename_note};
pub use replace::{FindSpec, MatchSample};
pub use search::{
    Backlink, DayMention, DeckHits, FindRequest, Found, FoundNotes, Hit, OldText, OldTextState,
    Passage, SlideCopy, SlideHit, SlideQuery, SlidesFound, Span, ThingHit, ThingPlace,
};
pub use skills_setup::SkillsSetup;
pub use slug::slugify;
pub use standing::{MAX_SENTENCE, STATES as STANDING_STATES, Standing, StandingInput};
pub use survey::{Survey, SurveyedVault, is_logseq, survey};
pub use synced::{home_folder, synced_by, synced_warning};
pub use templated::{apply_template, journal_day};
pub use time::{Instant, start_of_day, today, use_zone};
#[doc(hidden)]
pub use time::{Zone, in_zone};
pub use trash::{
    ProjectContents, Trashed, list_trash, read_trashed, restore_board, restore_deck, restore_note,
};
pub use vault::{FileStat, MOST_NOTE_BYTES, Vault};

/// Version of the core crate, shown by every shell so bug reports can name it.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// The name every shell uses for the product in user-facing text.
pub const PRODUCT_NAME: &str = "KastenFlow";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_is_semver_like() {
        let parts: Vec<&str> = VERSION.split('.').collect();
        assert_eq!(parts.len(), 3, "expected MAJOR.MINOR.PATCH, got {VERSION}");
        assert!(parts.iter().all(|p| p.parse::<u64>().is_ok()));
    }

    #[test]
    fn product_name_is_set() {
        assert_eq!(PRODUCT_NAME, "KastenFlow");
    }
}
