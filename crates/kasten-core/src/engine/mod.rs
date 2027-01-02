//! The engine every shell drives: the app, the
//! CLI and the MCP server call these methods, never the file system. Each
//! write takes the vault's write lock, applies one op, updates the index
//! and commits to git. Human typing is batched into one commit after a
//! quiet spell; agent ops commit at once.

mod activity;
mod agent;
mod agent_access;
mod agent_assets;
mod agent_checkpoints;
mod agent_counts;
mod agent_policy;
mod agent_reads;
mod agent_refusals;
mod agent_removed;
mod agent_review;
mod agents;
mod ai_actions;
mod animation_agent;
mod animations;
mod annotations;
pub(crate) mod asset_add;
mod asset_files;
mod asset_in_use;
mod asset_meta;
mod asset_tables;
mod asset_thumbs;
mod asset_trash;
mod asset_usage;
mod assets;
mod automation_steps;
mod automations;
mod away;
mod backup_check;
mod backup_extra;
mod backup_file;
mod backup_join;
mod backup_link;
mod backup_now;
mod backup_pull;
mod backup_trial;
mod base_hash;
mod batch_apply;
mod batch_decide;
mod batch_person;
mod batch_rollback;
mod bibliography;
mod block_names;
mod board_notes;
pub use board_notes::{MadeNote, Turned};
pub(crate) use stage::renamed;
mod board_refusals;
mod board_stats;
mod boards;
mod brainstorm;
mod brand_kit;
mod bundles;
mod captures;
mod clashes;
mod collections;
mod commits;
mod create;
mod deck_agent;
mod deck_limits;
mod deck_move;
mod deck_picture;
mod deck_scripts;
mod decks;
mod desk;
mod diagram_agent;
mod diagram_edit;
mod diagram_picture;
mod diagrams;
mod digest;
mod duplicates;
mod echoes;
mod edit;
mod empty_trash;
mod execute;
mod file_cache;
mod file_edits;
mod finding;
mod formula_rows;
mod generator_library;
mod graph;
mod guard;
mod happened;
mod health;
mod held_agents;
mod hidden;
mod highlight_cards;
mod history_rescue;
mod init;
mod into_project;
mod journals;
mod keep_one;
mod keep_pictures;
mod kept_change;
mod kits;
mod last_look;
mod latest;
mod latest_apply;
mod latex_agent;
mod latex_cite;
mod latex_docs;
mod latex_export;
mod latex_figures;
mod latex_files;
mod latex_more;
mod latex_pack;
mod latex_preview;
mod latex_send;
mod latex_send_agent;
mod latex_source;
mod latex_tools;
mod layout_library;
mod left_modes;
mod link_checks;
mod links;
mod live_config;
mod marks;
mod math_macros;
mod merge_along;
mod move_blocks;
mod old_text;
mod ops;
mod own_work;
mod packing;
mod page_edit;
mod parity;
mod parity_refusals;
mod parity_words;
mod placing;
mod plain_copy;
mod plan_apply;
mod plan_check;
mod plan_review;
mod plan_rules;
mod plan_text;
mod plugin_state;
mod project_summaries;
mod projects;
mod publish;
mod push;
mod reads;
mod references;
mod rename_note;
mod replace;
mod rescan;
mod reshape;
mod reshape_agent;
mod restore;
mod restore_project;
mod review;
mod review_hunks;
mod revision;
mod saved_searches;
mod schema_cache;
mod setup_agent;
mod setup_manage;
mod setup_plan;
mod setup_save;
mod setup_save_manifest;
mod setup_save_plan;
mod setup_saved;
mod setup_skeleton;
mod setup_things;
mod setups;
mod skill_review;
mod skills_add;
mod slides;
mod smart;
mod smart_agent;
mod smart_answers;
mod smart_author;
mod smart_create;
mod smart_history;
mod smart_into;
mod smart_origin;
mod smart_request;
mod smart_search;
mod smart_settings;
mod smart_switch;
mod smart_template;
pub use smart_author::{MadeSmart, NewSmartPage};
pub use smart_switch::{PROJECT_KEY as SMART_PROJECT_KEY, ProjectSmart, SMART_PLUGIN};
pub use smart_template::{SavedSmartTemplate, SmartTemplate, SmartTemplateInfo};
mod source_files;
pub use source_files::SourceRenamed;
mod source_links;
mod source_marks;
mod source_notes;
mod sources;
mod split_up;
mod stage;
mod studio;
mod studio_agent;
pub use studio::{NewStudio, StudioInfo};
mod standing;
mod state;
mod structure;
mod structure_agent;
mod sync;
mod tag_lists;
mod tag_many;
pub mod tag_props;
mod tag_rename;
mod task_many;
mod tidy;
pub use tag_rename::TagRename;
mod things_search;
mod thoughts;
mod trash_agent;
mod trashing;
mod underway;
mod undo;
mod undo_page;
mod undo_projects;
mod undo_refusals;
mod undo_steps;
mod unlisted;
mod unnamed;
mod vault_id;
mod verify;
mod verify_names;
mod versions;
mod view_order;
mod voice;
mod wake;
mod walk_memo;

use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, RwLock};

use agent_counts::Did;
use file_cache::FileCache;
use state::State;

use crate::config::{Config, FORMAT};
use crate::error::{Error, Result};
use crate::history::{Actor, History};
use crate::import::unfinished::{self, TakenBack};
use crate::index::{InUse, Index};
use crate::lock::WriteLock;
use crate::vault::Vault;

pub use activity::{Activity, ActivityIndex};
pub use agent::{NoteRef, Outcome};
pub use agents::{AgentNow, AgentState, AgentsNow, Together};
pub use ai_actions::SavedAction;
pub use asset_trash::{KeptAsset, TrashedAssets};
pub use assets::MAX_ASSET_BYTES;
pub use away::WhileAway;
pub use backup_file::{
    BackupFile, BackupFileRecord, BackupFileStatus, KEEP as BACKUP_FILES_KEPT, computer_name,
};
pub use backup_join::Restarted;
pub use backup_trial::{BackupTrial, TriedFrom};
pub use batch_person::PersonBatch;
pub use block_names::NamedBlock;
pub use board_stats::NoteStats;
pub use boards::{BoardApplied, BoardInfo};
pub use brainstorm::{Brainstormed, Idea, MAX_IDEAS};
pub use captures::TakenIn;
pub use commits::Tick;
pub use deck_move::DeckMoved;
pub use decks::{DeckEdit, DeckInfo, DecksSaved, MAX_SAVE_DECKS, SaveDecksRequest};
pub use diagram_picture::DiagramPicture;
pub use digest::{Digest, DigestSession};
pub use empty_trash::Emptied;
pub use happened::{Happened, HappenedAgent, HappenedPage, HappenedProject, HappenedTodo};
pub use health::{Health, HealthCounts, HistoryHealth, IndexHealth, LastCheck, TrashHealth};
pub use hidden::HiddenFromAi;
pub use history_rescue::HistoryTrouble;
pub use init::shipped_template;
pub use journals::MOST_JOURNAL_DAYS;
pub use kits::{AddedKit, KitInfo, kits};
pub use latest::{Latest, LatestOutcome};
pub use latex_cite::KeptReferences;
pub use latex_pack::{PaperFile, PaperPack};
pub use move_blocks::{MoveTo, MoveWhat, MovedBlocks};
pub use parity::{NoteTasks, TaskSet};
pub use placing::Placed;
pub use project_summaries::{LastUpdate, LatestActivity, NextAction, ProjectSummary, TaskCounts};
pub use projects::{HEALTHS as PROJECT_HEALTHS, ProjectState, STATUSES as PROJECT_STATUSES};
pub use push::BackupRecord;
pub use references::MAX_BIB_BYTES;
pub use replace::{
    Expected, MAX_REPLACE_NOTES, MAX_REPLACEMENTS, NoteMatches, ReplaceRequest, ReplaceScope,
    Replaced, WideReplace,
};
pub use reshape::Merged;
pub use restore::VaultRestore;
pub use restore_project::ProjectBack;
pub use review_hunks::{ProposalPart, SettledPart};
pub use revision::{Revision, RevisionArea, area_of};
pub use setup_manage::SetupGone;
pub use setup_save::{SavedSetup, SetupPage, SetupSource};
pub use setup_things::SetupThing;
pub use setups::{AppliedSetup, SetupInfo, SetupPlan, SetupTarget, setups};
pub use skills_add::SkillChoice;
pub use source_notes::{SourceChapter, SourceNotes};
pub use standing::StandingSaved;
pub use structure::NewProject;
pub use tag_many::{MAX_TAGGED, TagAdded};
pub use task_many::{
    DayChange, MAX_TASK_CHANGES, NextWritten, PageChange, TasksChanged, TodoChange,
};
pub use thoughts::KeptThought;
pub use undo::{ChangedFile, SessionInfo, UndoConflict, Undone};
pub use undo_page::UndonePage;
pub use unlisted::Unlisted;
pub use vault_id::vault_id_at;
pub(crate) use verify::is_day;
pub use verify::{Problem, Report};
pub use voice::{Voice, VoiceTake};

pub const INDEX_PATH: &str = ".kasten/cache/index.sqlite";
/// How long typing or outside edits must pause before they are committed.
pub const QUIET_MS: u64 = 30_000;

/// Kasten's own folders, which it writes into without asking the vault for
/// a path. A link here would take the index, with every note's text, or
/// trashed notes out of the vault.
const OWN_FOLDERS: [&str; 4] = [".kasten", ".kasten/cache", ".kasten/proposals", ".trash"];

fn own_folders_in_place(root: &Path) -> Result<()> {
    for folder in OWN_FOLDERS {
        crate::local_paths::check_tree(&root.join(folder))?;
    }
    Ok(())
}

/// Refuses a vault in a newer format, before anything is written in it. It is
/// left as it is also when its `settings` do not read here.
fn refuse_newer(root: &Path, settings: &Result<Config>) -> Result<()> {
    let format = match settings {
        Ok(config) => config.format,
        Err(_) => Config::named_format(root).unwrap_or(FORMAT),
    };
    if format > FORMAT {
        return Err(Error::Invalid(format!(
            "This vault was made by a newer version of KastenFlow (format {format}; this one reads up to {FORMAT}). Update KastenFlow to open it."
        )));
    }
    Ok(())
}

pub struct Kasten {
    vault: Vault,
    config: RwLock<Config>,
    /// What was last seen of `.kasten/config.yaml` (engine/live_config.rs).
    config_watch: Mutex<live_config::ConfigWatch>,
    lock: WriteLock,
    history: OnceLock<History>,
    /// Why there is none though the vault has one, or what was put right in
    /// it (engine/history_rescue.rs).
    history_news: Mutex<history_rescue::HistoryNews>,
    index: Mutex<Index>,
    state: Mutex<State>,
    /// Held while an agent op is weighed against the soft limits and run,
    /// so ops sent together each count against what the ones before left.
    agent_turn: Mutex<()>,
    /// The same between programs: each agent has a `kasten-mcp` of its own.
    agents_lock: WriteLock,
    /// Held while a backup file is written and older ones are removed, so
    /// two writes never remove each other's files.
    backup_turn: Mutex<()>,
    /// Held while a push is under way (engine/push.rs): of two at once, one
    /// would be told that the other moved the backup on.
    push_turn: Mutex<()>,
    /// Held while a sync is under way (engine/sync.rs), and whether one is.
    sync_turn: Mutex<()>,
    syncing: std::sync::atomic::AtomicBool,
    /// Notes' vectors for search by meaning, opened on first use.
    pub(crate) vectors: crate::vectors::Vectors,
    /// Text that was in a note once (engine/old_text.rs).
    old_texts: crate::old_text::OldTexts,
    /// The vault's change counters (engine/revision.rs).
    revisions: Mutex<Revision>,
    /// Told of each change once the write lock is free.
    listener: OnceLock<Box<dyn Fn(Revision) + Send + Sync>>,
    /// Facts read from boards and decks, kept while the files stay as they are
    /// (engine/file_cache.rs).
    file_cache: Mutex<FileCache>,
    /// The lists of files a walk of the vault found (engine/walk_memo.rs).
    walk_memo: walk_memo::WalkMemo,
    /// The stand-ins given to AI for the names of hidden pages (`veil`).
    veiled_names: std::sync::Arc<Mutex<crate::veil::Names>>,
    /// The hidden pages in the trash, by trash folder (`trash::Veiled`).
    veiled_trash: Mutex<crate::trash::Veiled>,
    /// What the engine's own writes looked like (engine/echoes.rs).
    echoes: echoes::Echoes,
    /// The notes and links of the last graph, while the index is as it was
    /// (engine/graph.rs).
    graph_inputs: Mutex<Option<std::sync::Arc<graph::GraphInputs>>>,
    /// What the index said about the projects at the last summaries, while
    /// the index and the day are as they were (engine/project_summaries.rs).
    kept_project_rows: Mutex<Option<project_summaries::KeptRows>>,
    /// Automations whose files followed a tag's new name, until the ledger
    /// takes them (engine/automations.rs).
    followed: Mutex<Vec<automations::Followed>>,
    /// The newest thing the person changed in each project, and the commit
    /// that was read at (engine/own_work.rs).
    kept_own_work: Mutex<Option<own_work::KeptOwn>>,
    /// The last change of a tag in a vault without history (engine/kept_change.rs).
    kept_change: Mutex<Option<kept_change::KeptChange>>,
    /// What the commit and backup workers sleep on (engine/wake.rs).
    wakes: wake::Wakes,
}

/// What an op did: its result, the paths it touched and its commit message.
pub(crate) struct Change<T> {
    pub value: T,
    pub paths: Vec<String>,
    pub message: String,
}

impl std::fmt::Debug for Kasten {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Kasten")
            .field("root", &self.vault.root())
            .finish()
    }
}

/// Takes back an import that was cut short. One that another program is
/// making right now holds the lock, and is left to it.
fn take_back_import(vault: &Vault, lock: &WriteLock, history: Option<&History>) -> TakenBack {
    if !unfinished::is_noted(vault) {
        return TakenBack::default();
    }
    lock.hold_if_free(|| Ok(unfinished::take_back(vault, history)))
        .ok()
        .flatten()
        .unwrap_or_default()
}

impl Kasten {
    /// Opens a vault: its config, its history if it has one, and the index,
    /// built or caught up with the files.
    pub fn open(root: impl Into<PathBuf>) -> Result<Kasten> {
        let vault = Vault::open(crate::local_paths::resolve_root(&root.into())?)?;
        own_folders_in_place(vault.root())?;
        let settings = Config::load(vault.root());
        refuse_newer(vault.root(), &settings)?;
        // Before anything else is written: new files are placed with hard
        // links, which some drives (exFAT, FAT) do not have.
        crate::hard_links::require_hard_links(vault.root())?;
        crate::atomic::sweep_stale(vault.root());
        let lock = WriteLock::new(vault.root());
        // A change that was cut short is put back before the index reads the
        // files. What is being made this moment, another program finishes; and
        // what cannot be put back now is, with the next change.
        let _ = lock.mend_if_free();
        // A damaged history keeps nobody from their notes.
        let (found, history_news) =
            history_rescue::opened(crate::history::find(vault.root(), &lock));
        let history = found.map_or_else(OnceLock::new, OnceLock::from);
        // Before the files are read into the index.
        let unfinished = take_back_import(&vault, &lock, history.get());
        let index = Index::for_vault(&vault, &vault.root().join(INDEX_PATH))?;
        // Settings that do not read keep nobody from their notes.
        let (config, watch) = live_config::at_opening(vault.root(), history.get(), settings);
        let config = held_agents::in_force(vault.root(), config);
        let vectors = vault.root().join(crate::vectors::VECTORS_PATH);
        let old_texts = crate::old_text::OldTexts::new(vault.root());
        let kasten = Kasten {
            lock,
            agents_lock: WriteLock::for_agents(vault.root()),
            vault,
            config: RwLock::new(config),
            config_watch: Mutex::new(watch),
            history,
            history_news: Mutex::new(history_news),
            index: Mutex::new(index),
            state: Mutex::new(State {
                import_taken_back: unfinished.told,
                ..State::default()
            }),
            agent_turn: Mutex::new(()),
            backup_turn: Mutex::new(()),
            push_turn: Mutex::new(()),
            sync_turn: Mutex::new(()),
            syncing: std::sync::atomic::AtomicBool::new(false),
            vectors: crate::vectors::Vectors::new(vectors),
            old_texts,
            revisions: Mutex::new(Revision {
                epoch: crate::time::Instant::now().millis,
                ..Revision::default()
            }),
            listener: OnceLock::new(),
            file_cache: Mutex::new(FileCache::default()),
            walk_memo: walk_memo::WalkMemo::default(),
            veiled_names: std::sync::Arc::default(),
            veiled_trash: Mutex::default(),
            echoes: echoes::Echoes::default(),
            graph_inputs: Mutex::new(None),
            kept_project_rows: Mutex::new(None),
            followed: Mutex::default(),
            kept_own_work: Mutex::new(None),
            kept_change: Mutex::new(None),
            wakes: wake::Wakes::default(),
        };
        kasten.load_backup();
        Ok(kasten)
    }

    pub fn vault(&self) -> &Vault {
        &self.vault
    }

    pub fn root(&self) -> &std::path::Path {
        self.vault.root()
    }

    /// Replaces the vault's config and writes it.
    pub fn set_config(&self, config: Config) -> Result<()> {
        if let Some(remote) = &config.git.remote {
            crate::history::check_remote(remote)?;
        }
        self.lock.hold(|| self.write_config(&config))?;
        *self.config.write().unwrap_or_else(|p| p.into_inner()) = config;
        self.config_saved();
        Ok(())
    }

    /// Changes the vault's config as it is in the file now, under the write
    /// lock: `change` sees what another program saved a moment ago, so a
    /// small change (the backup address, one setting) cannot undo it, which
    /// `set_config` of a copy read earlier can. An error from `change` writes
    /// nothing.
    pub fn update_config(&self, change: impl FnOnce(&mut Config) -> Result<()>) -> Result<()> {
        let config = self.lock.hold(|| {
            let mut config = self.config_to_change()?;
            change(&mut config)?;
            if let Some(remote) = &config.git.remote {
                crate::history::check_remote(remote)?;
            }
            self.write_config(&config)?;
            Ok(config)
        })?;
        *self.config.write().unwrap_or_else(|p| p.into_inner()) = config;
        self.config_saved();
        Ok(())
    }

    pub fn has_history(&self) -> bool {
        self.history.get().is_some()
    }

    /// Starts git history for a vault that has none: a repository and a
    /// first commit of everything in it.
    pub fn start_history(&self) -> Result<()> {
        if self.has_history() {
            return Ok(());
        }
        if let Some(trouble) = self.history_trouble() {
            return Err(Error::Invalid(format!("History is off: {}", trouble.what)));
        }
        let name = self.config().name;
        let history = self.lock.hold(|| History::init(self.vault.root(), &name))?;
        let _ = self.history.set(history);
        self.wake_workers();
        Ok(())
    }

    /// The index, for one call. When the call before met damage in its file,
    /// it is made again from the notes first (index/usable.rs).
    pub(crate) fn index(&self) -> InUse<'_> {
        let index = self.index.lock().unwrap_or_else(|p| p.into_inner());
        InUse::new(index, &self.vault)
    }

    /// Runs `run` on the index, and once more when it fails: damage it met is
    /// mended by then, so a person sees their notes and not an error.
    pub(crate) fn with_index<T>(&self, run: impl Fn(&mut Index) -> Result<T>) -> Result<T> {
        // On a line of its own, which lets go of the index.
        let first = run(&mut self.index());
        match first {
            Err(Error::Index(_)) => run(&mut self.index()),
            done => done,
        }
    }

    /// What to tell the person that went wrong with a file of the vault's own
    /// and was put right, or waits for them: about its history,
    /// the settings and the search index. Nothing when all is as it should be.
    pub fn notices(&self) -> Vec<String> {
        // Each lock is taken and let go on its own line.
        let history = self.history_notice();
        let settings = self.config_notice();
        let index = self.index().notice();
        let import = self.state().import_taken_back.clone();
        let encoding = self.vault.reencoded_notice();
        [history, settings, index, import, encoding]
            .into_iter()
            .flatten()
            .collect()
    }

    /// Takes back an import that was cut short in this vault since it was
    /// opened, by another program or by an error nobody saw coming.
    pub(crate) fn take_back_import(&self) {
        let back = take_back_import(&self.vault, &self.lock, self.history.get());
        if !back.paths.is_empty() {
            self.refresh_or_later(&back.paths);
            let revision = self.bump(&back.paths);
            self.announce(revision);
        }
        if back.told.is_some() {
            self.state().import_taken_back = back.told;
        }
    }

    /// Runs one op under the write lock, indexes what it touched, and
    /// commits it, or for human typing, queues it for the next edit commit.
    pub(crate) fn apply<T>(
        &self,
        actor: &Actor,
        op: &str,
        batch: bool,
        now: u64,
        run: impl FnOnce(&Vault) -> Result<Change<T>>,
    ) -> Result<T> {
        self.apply_with(actor, op, batch, now, &[], run)
    }

    /// `apply` with extra commit trailers.
    pub(crate) fn apply_with<T>(
        &self,
        actor: &Actor,
        op: &str,
        batch: bool,
        now: u64,
        trailers: &[(&str, String)],
        run: impl FnOnce(&Vault) -> Result<Change<T>>,
    ) -> Result<T> {
        self.apply_committing(actor, op, batch, now, trailers, run)
            .map(|(value, _)| value)
    }

    /// `apply_with`, also giving the id of the commit the op made, taken
    /// under the same lock hold, so no other commit can be mistaken for it.
    pub(crate) fn apply_committing<T>(
        &self,
        actor: &Actor,
        op: &str,
        batch: bool,
        now: u64,
        trailers: &[(&str, String)],
        run: impl FnOnce(&Vault) -> Result<Change<T>>,
    ) -> Result<(T, Option<String>)> {
        // A change sees every file, whoever asks for it: links in hidden pages
        // stay right too. What an AI may change is weighed before (hidden.rs).
        crate::veil::scope::lifted(|| self.apply_lifted(actor, op, batch, now, trailers, run))
    }

    fn apply_lifted<T>(
        &self,
        actor: &Actor,
        op: &str,
        batch: bool,
        now: u64,
        trailers: &[(&str, String)],
        run: impl FnOnce(&Vault) -> Result<Change<T>>,
    ) -> Result<(T, Option<String>)> {
        let mut counted = None;
        // A person's word on an agent holds on every way into the vault, also
        // for a write no mode weighs (a picture added, a proposal kept).
        if let Actor::Agent { client, .. } = actor {
            self.agent_may_write(client)?;
        }
        // An op of a batch in this thread (engine/batch_apply.rs): the batch
        // holds the lock and makes the one commit.
        let in_batch = self.in_batch();
        let done = self.lock.hold(|| {
            // A change cut short before this one was put back.
            counted = self.follow_put_back();
            let batched = batch && !actor.is_agent();
            if let Some(history) = self.history.get().filter(|_| !batched && !in_batch) {
                // A git command run by hand is at work: the op waits, with
                // nothing written, so trying again neither loses nor
                // repeats a change.
                if let Some(lock) = history.held_by() {
                    return Err(History::busy_error(&lock));
                }
                // What is waiting for a commit goes in first, as the
                // person's own, so this op's commit holds only this op's
                // change and undoing it never takes their typing (or an
                // outside edit, before an agent's op) with it.
                self.commit_edits_held(history)?;
                // A batch is undone as one step, and a failed one puts back
                // only the files it wrote: changes made outside go in first,
                // for a person's batch (and to-dos changed together) as for an
                // agent's. So does a move of a deck, or a page that becomes a
                // project: its undo gives back the bytes that were moved.
                if actor.is_agent()
                    || matches!(
                        op,
                        "batch" | "change_tasks" | "move_deck" | into_project::OP
                    )
                {
                    self.commit_external_held(history)?;
                } else {
                    self.outside_goes_first(history);
                }
            }
            // Weighed under the lock, once for a batch: what the agent read is
            // still what it is about to change (engine/agent_reads.rs).
            let read = if in_batch {
                None
            } else {
                self.pages_read(actor)?
            };
            // A mode set for a project that is gone is not one for a new
            // project of its name (engine/left_modes.rs).
            let left = self.modes_left_behind(op);
            // From here to the commit an agent's change, or a batch, is noted on
            // disk: a program ended meanwhile leaves nothing half made, and
            // nothing uncounted or without its name.
            let mut underway = self.note_change(actor, op);
            let mut change =
                run(&self.vault).inspect_err(|_| self.change_failed(underway.take()))?;
            // What an agent really changed may be more than it asked for.
            if !in_batch && let Some(why) = self.last_look(actor) {
                self.change_failed(underway.take());
                self.state().held_back = Some(why.clone());
                return Err(Error::Invalid(why));
            }
            self.expect_echoes(&change.paths);
            self.refresh_or_later(&change.paths);
            // The files changed, whatever happens to the commit: counted now,
            // told to the listener when the lock is let go.
            if !change.paths.is_empty() {
                counted = Some(self.bump(&change.paths));
            }
            self.count(actor, &Did::Changed(&change.paths), now);
            if let Some(read) = read {
                self.pages_written(&read, &change.paths, now);
            }
            if op == "trash_note" || op == "merge_notes" {
                // Every note that went, sub-pages too; not the comments and
                // highlights files that went with them.
                let gone = change
                    .paths
                    .iter()
                    .filter(|p| p.starts_with(".trash/") && !crate::companions::is_companion(p))
                    .count();
                self.count(actor, &Did::Trashed(gone), now);
            }
            let dropped = self.drop_left_modes(&left);
            if matches!(dropped, Ok(true)) {
                change.paths.push(crate::config::CONFIG_PATH.to_owned());
            }
            if in_batch {
                self.joins_batch(&change.paths);
                dropped?;
                return Ok((change.value, None));
            }
            let mut commit = None;
            // An autonomous session's commits say so (engine/agent_policy.rs).
            let trailers = self.mode_trailers(actor, trailers);
            if let Some(history) = self.history.get() {
                if batched {
                    let mut state = self.state();
                    for path in &change.paths {
                        state.edits.insert(path.clone(), now);
                    }
                    state.edited(now);
                    state.typed = Some(now);
                    drop(state);
                    self.keep_pending();
                } else {
                    commit = match history.commit_with(
                        &change.paths,
                        &change.message,
                        actor,
                        op,
                        &trailers,
                    ) {
                        Ok(commit) => commit,
                        Err(err) if op == "batch" => {
                            // All or nothing (engine/batch_apply.rs).
                            self.change_failed(underway.take());
                            return Err(err);
                        }
                        Err(err) => {
                            // The files are already written and the index
                            // follows them. History only grows, so they are
                            // not put back from the commit: they wait as
                            // edits for the next commit, which takes them in
                            // before anything else, and are never lost.
                            let mut state = self.state();
                            for path in &change.paths {
                                state.edits.insert(path.clone(), now);
                            }
                            state.edited(now);
                            return Err(err);
                        }
                    };
                    let mut state = self.state();
                    for path in &change.paths {
                        state.edits.remove(path);
                    }
                    if commit.is_some() {
                        state.last_commit = Some(now);
                    }
                }
            }
            // The project is there and in history; only its settings are not.
            dropped?;
            Ok((change.value, commit))
        });
        // The listener hears of a batch once, when it is done.
        if let Some(revision) = counted.filter(|_| !in_batch) {
            self.announce(revision);
        }
        done
    }
}
