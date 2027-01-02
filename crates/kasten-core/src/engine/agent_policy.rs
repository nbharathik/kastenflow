//! The agent modes at work: which mode holds for what an op touches, the one
//! decision for every agent op (`decide`), the commits autonomous mode makes
//! (a checkpoint first, a `Kasten-Mode` trailer, `Approved-by` for what would
//! have waited), where an in-app chat writes, and the person-only op that
//! changes the mode.

use serde_json::Value;

use super::boards::project_of;
use super::{Change, Kasten};
use crate::agent::{AgentOp, Session};
use crate::config::{CONFIG_PATH, Config};
use crate::config_keys::{AgentMode, Extra};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::policy::{self, AUTONOMOUS_APPROVER, AgentPolicy, Commit, Decision};
use crate::project_names::project_folder_in;
use crate::rollback::Rollback;
use crate::time::Instant;

/// How strict a mode is: the lowest wins where an op touches two projects.
pub(super) fn rank(mode: AgentMode) -> u8 {
    match mode {
        AgentMode::Review => 0,
        AgentMode::Balanced => 1,
        AgentMode::Autonomous => 2,
    }
}

/// The projects an op touches (none for the library): where a note is, and
/// where it goes or is made.
pub(super) fn projects_of(op: &AgentOp) -> Vec<Option<String>> {
    match op {
        AgentOp::Batch { ops, .. } => ops.iter().flat_map(projects_of).collect(),
        AgentOp::MergeNotes { into, .. } => {
            let mut all = Kasten::reshape_projects(op);
            all.push(project_of(into));
            all
        }
        // Blocks can go to a page of another project.
        AgentOp::SplitPage {
            path,
            into: Some(into),
            ..
        } => vec![project_of(path), project_of(into)],
        AgentOp::Move { path, project } => vec![project_of(path), project.clone()],
        // The page stays in the stricter of where it is and where it goes.
        AgentOp::SetParent {
            path,
            parent: Some(parent),
        } => vec![project_of(path), project_of(parent)],
        // A new page under a parent is filed in the parent's folder whatever
        // `project` says (that only words a template), so the parent's project
        // holds as well as the one named: the stricter of the two decides.
        AgentOp::CreateNote {
            project,
            parent: Some(parent),
            ..
        } => {
            let mut both = vec![project_of(parent)];
            both.extend(
                project
                    .as_deref()
                    .map(|name| Some(crate::slug::slugify(name.trim()))),
            );
            both
        }
        // The same of a new smart page, and of the page it is shown in.
        AgentOp::SmartCreate {
            project,
            parent,
            into,
            ..
        } => {
            let named = project
                .as_deref()
                .map(|name| Some(crate::slug::slugify(name.trim())));
            let mut all: Vec<Option<String>> = named.into_iter().collect();
            all.extend([parent, into].into_iter().flatten().map(|page| project_of(page)));
            if all.is_empty() {
                all.push(None);
            }
            all
        }
        // A new note, board, deck or diagram is filed under the project's
        // folder name, however the agent spells it ("Photo Organiser" is
        // `photo-organiser`), and that is the project whose mode holds.
        AgentOp::CreateNote {
            project: Some(project),
            ..
        }
        | AgentOp::CreateBoard {
            project: Some(project),
            ..
        }
        | AgentOp::CreateDeck {
            project: Some(project),
            ..
        }
        | AgentOp::CreateDiagram {
            project: Some(project),
            ..
        }
        | AgentOp::CreateLatexDoc {
            project: Some(project),
            ..
        }
        // A project's journal day is that project's note: its mode holds.
        | AgentOp::JournalAppend {
            project: Some(project),
            ..
        }
        | AgentOp::JournalDay {
            project: Some(project),
            ..
        } => vec![Some(crate::slug::slugify(project.trim()))],
        // A new source file has no existing path (`path()`), but its place says the project.
        AgentOp::SaveSource { path, .. } => vec![project_of(path)],
        // A picture or a page goes into a document's folder, or a page makes a document in `project`.
        AgentOp::AddLatexAsset { doc, .. }
        | AgentOp::ExportLatexPdf { doc, .. }
        | AgentOp::SendPageToLatex { doc: Some(doc), .. } => vec![project_of(doc)],
        AgentOp::SendPageToLatex {
            project: Some(project),
            ..
        } => vec![Some(crate::slug::slugify(project))],
        // The setup is read from this project, whatever folder it is written to.
        AgentOp::SaveProjectSetup { project, .. } => {
            vec![super::setup_agent::project_for_mode(project)]
        }
        AgentOp::Organise { plan } => vec![Some(plan.project.clone())],
        other => vec![other.path().and_then(project_of)],
    }
}

/// While it lives, the commits of one session are made in autonomous mode.
pub(super) struct AutonomousScope<'a> {
    kasten: &'a Kasten,
}

impl Drop for AutonomousScope<'_> {
    fn drop(&mut self) {
        self.kasten.state().autonomous = None;
    }
}

/// The choices that hide something in the project `old`, for the same things in `new`, but those `new` has.
fn hidden_as(choices: &Extra, old: &str, new: &str) -> Extra {
    let (from, to) = (format!("projects/{old}/"), format!("projects/{new}/"));
    choices
        .iter()
        .filter(|(_, hidden)| **hidden != Value::Bool(false))
        .filter_map(|(path, hidden)| {
            let path = format!("{to}{}", path.strip_prefix(&from)?);
            (choices.get(&path) != Some(hidden)).then(|| (path, hidden.clone()))
        })
        .collect()
}

impl Kasten {
    /// The mode that holds for a write to `project` (none: the library) at
    /// `now`. Autonomous work is only allowed where it can be undone, so a
    /// vault without history is balanced whatever its config says.
    pub fn agent_mode(&self, project: Option<&str>, now: Instant) -> AgentMode {
        self.mode_among(&[project.map(str::to_owned)], now)
    }

    pub(super) fn mode_among(&self, projects: &[Option<String>], now: Instant) -> AgentMode {
        let config = self.config();
        let mode = projects
            .iter()
            .map(|project| policy::effective_mode(&config, project.as_deref(), now))
            .min_by_key(|mode| rank(*mode))
            .unwrap_or_default();
        if mode == AgentMode::Autonomous && !self.has_history() {
            AgentMode::Balanced
        } else {
            mode
        }
    }

    /// What to do with an agent op: refuse it, keep it for review, or commit
    /// it (and how). The refusals come first and hold in every mode; then the
    /// op is classed by the limits it is over, and the mode of what it touches
    /// (the strictest, where it touches more than one project) decides.
    pub fn decide(&self, session: &Session, op: &AgentOp, now: Instant) -> Result<Decision> {
        // What a person said of this agent comes before anything else.
        if let Err(err) = self.agent_may_write(&session.client) {
            return Ok(Decision::Refuse(err));
        }
        if let Err(err) = self.refuse_hidden(session, op) {
            return Ok(Decision::Refuse(err));
        }
        // A batch is decided as a whole: one refusal refuses it, one change
        // that waits makes all of it wait (engine/batch_decide.rs).
        if let AgentOp::Batch { ops, .. } = op {
            return self.decide_batch(session, ops, now);
        }
        // A request for smart pages is always kept for the person, in every mode.
        if matches!(op, AgentOp::RequestSmartPages { .. }) {
            return self.decide_smart_request(op);
        }
        // So is a plan for a project: the person ticks what is made of it.
        if let AgentOp::Organise { plan } = op {
            return self.decide_organise(op, plan);
        }
        if let Err(err) = self.refusals(op) {
            return Ok(Decision::Refuse(err));
        }
        // A whole project goes to the trash only when the person says so.
        if let Some(reason) = self.project_trash_reason(op)? {
            return Ok(Decision::Propose(reason));
        }
        // A picture for a document adds a file and changes none: no mode holds it.
        if matches!(op, AgentOp::AddLatexAsset { .. }) {
            return self.decide_figure(session, op, now);
        }
        let class = self.op_class(session, op, now)?;
        let mut projects = self.touched_projects(op)?;
        projects.extend(self.floor_of(session));
        let mode = self.mode_for(session, &projects, now);
        Ok(policy::decide(mode, class))
    }

    /// Holds `session` to the mode of `project` (none: the library) as well as
    /// to that of the notes its ops touch: the stricter of the two decides.
    /// A smart page's session is held to the page's own project, so a page in
    /// a Review project cannot write freely to a note in a looser one.
    pub fn hold_session_to(&self, session: &Session, project: Option<&str>) {
        self.state()
            .floors
            .insert(session.id.clone(), project.map(str::to_owned));
    }

    /// The project `session` is held to (`hold_session_to`), if any.
    pub(super) fn floor_of(&self, session: &Session) -> Option<Option<String>> {
        self.state().floors.get(&session.id).cloned()
    }

    /// The projects an op touches: `projects_of`, and, for the parity ops
    /// whose place is not their path's, where they put or change things.
    pub(super) fn touched_projects(&self, op: &AgentOp) -> Result<Vec<Option<String>>> {
        let mut out = projects_of(op);
        match op {
            AgentOp::Batch { ops, .. } => {
                for each in ops {
                    out.extend(self.parity_projects(each)?);
                }
            }
            // It changes what the pages, boards and decks that show it look like.
            AgentOp::EditAnimation { path, .. } => {
                out.extend(self.animation_projects(path)?);
            }
            other => out.extend(self.parity_projects(other)?),
        }
        // A folder named by hand is found under other spellings of its name:
        // the mode set for the folder itself holds as well.
        let on_disk: Vec<_> = out
            .iter()
            .flatten()
            .filter_map(|name| project_folder_in(&self.vault, name).ok())
            .map(Some)
            .filter(|folder| !out.contains(folder))
            .collect();
        out.extend(on_disk);
        Ok(out)
    }

    /// Runs an op that `decide` let through, as the session's agent.
    pub(super) fn execute_committed(
        &self,
        session: &Session,
        op: &AgentOp,
        how: Commit,
        now: Instant,
    ) -> Result<Value> {
        let changes = match op {
            AgentOp::Batch { ops, .. } => ops.len(),
            _ => 1,
        };
        let _autonomous = self.autonomous_scope_for(session, how, changes, now)?;
        let _look = self.look_scope(session, how, now);
        self.execute(&session.actor(), op, now)
    }

    /// For an autonomous commit: the checkpoint is taken first, then, until
    /// the scope is dropped, the session's commits carry the mode.
    pub(super) fn autonomous_scope(
        &self,
        session: &Session,
        how: Commit,
        now: Instant,
    ) -> Result<Option<AutonomousScope<'_>>> {
        self.autonomous_scope_for(session, how, 1, now)
    }

    /// `autonomous_scope` for `changes` changes made together (a batch).
    fn autonomous_scope_for(
        &self,
        session: &Session,
        how: Commit,
        changes: usize,
        now: Instant,
    ) -> Result<Option<AutonomousScope<'_>>> {
        if !how.autonomous {
            return Ok(None);
        }
        self.maybe_checkpoint(session, true, changes, now)?;
        self.state().autonomous = Some((session.id.clone(), how.auto_accepted));
        Ok(Some(AutonomousScope { kasten: self }))
    }

    /// The trailers for an agent commit: those it has, and, while its session
    /// commits in autonomous mode, the mode (and who approved what would
    /// have waited).
    pub(super) fn mode_trailers<'a>(
        &self,
        actor: &Actor,
        extra: &[(&'a str, String)],
    ) -> Vec<(&'a str, String)> {
        let mut out = extra.to_vec();
        if let Actor::Agent { session, .. } = actor
            && let Some((autonomous, auto)) = &self.state().autonomous
            && autonomous == session
        {
            out.push(("Kasten-Mode", "autonomous".to_owned()));
            if *auto {
                out.push(("Approved-by", AUTONOMOUS_APPROVER.to_owned()));
            }
        }
        out
    }

    /// Whether an in-app chat holds its writes as a change set for the person
    /// to apply: always on review, unless the chat itself is on Auto in
    /// balanced, never in autonomous.
    pub fn chat_writes_staged(
        &self,
        project: Option<&str>,
        apply_directly: bool,
        now: Instant,
    ) -> bool {
        match self.agent_mode(project, now) {
            AgentMode::Review => true,
            AgentMode::Balanced => !apply_directly,
            AgentMode::Autonomous => false,
        }
    }

    /// Sets how much agents may do: the vault's mode, until when, and the
    /// projects with a mode of their own. Only a person can: an agent, whatever
    /// its session, is refused, and agents cannot write `.kasten/` either, so
    /// they cannot raise their own limits. One commit; keys this version does
    /// not know stay in the file.
    pub fn set_agent_policy(&self, actor: &Actor, wanted: AgentPolicy, now: Instant) -> Result<()> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Only a person can change how much agents may do".to_owned(),
            ));
        }
        let mode = wanted.mode;
        let until = wanted.until.filter(|u| !u.trim().is_empty());
        if let Some(until) = &until
            && policy::parse_time(until).is_none()
        {
            return Err(Error::Invalid(format!(
                "“{until}” is not a date and time (for example 2026-12-01 18:00)"
            )));
        }
        // The file is the truth, read under the write lock: another program
        // (or the app next to an MCP server) may have changed it, say a plugin
        // switched on, since this engine last looked; writing back an older
        // copy would undo that.
        let config = self.apply(actor, "set_agent_policy", false, now.millis, |_| {
            let mut config = self.config_to_change()?;
            let mut agents = config.agents.take().unwrap_or_default();
            let mut kept = std::mem::take(&mut agents.projects);
            agents.mode = Some(mode);
            agents.until = until;
            agents.projects = wanted
                .projects
                .into_iter()
                .map(|(slug, mode)| {
                    let mut entry = kept.remove(&slug).unwrap_or_default();
                    entry.mode = Some(mode);
                    (slug, entry)
                })
                .collect();
            config.agents = Some(agents);
            Ok(Change {
                message: format!("settings: agents {mode:?}").to_lowercase(),
                paths: self.write_config(&config)?,
                value: config,
            })
        })?;
        self.config_now(config);
        Ok(())
    }

    /// The settings just written by an op are the ones in force.
    pub(super) fn config_now(&self, config: Config) {
        *self.config.write().unwrap_or_else(|p| p.into_inner()) = config;
        self.config_saved();
    }

    /// The project whose folder was `old` came back from the trash as `new`,
    /// another project having its name. A mode that holds agents back in it
    /// goes along; one that lets them work alone does not, and neither does
    /// one the new name still has from another project: coming back never
    /// lets agents do more than before. Gives the settings when they changed,
    /// written, and noted in `done`.
    pub(super) fn agent_mode_goes_along(
        &self,
        old: &str,
        new: &str,
        done: &mut Rollback,
    ) -> Result<Option<Config>> {
        let changed = |mut config: Config| -> Option<Config> {
            let agents = config.agents.as_mut()?;
            let mode = |name: &str| agents.projects.get(name).and_then(|p| p.mode);
            let wanted = [mode(old), mode(new)]
                .into_iter()
                .flatten()
                .min_by_key(|mode| rank(*mode))
                .filter(|mode| *mode != AgentMode::Autonomous);
            // What was hidden from AI in the project (a deck, a folder) stays hidden.
            let hidden = hidden_as(&agents.hidden, old, new);
            if mode(new) == wanted && hidden.is_empty() {
                return None;
            }
            agents.hidden.extend(hidden);
            match wanted {
                Some(_) => agents.projects.entry(new.to_owned()).or_default().mode = wanted,
                None => {
                    agents.projects.remove(new);
                }
            }
            Some(config)
        };
        if changed(self.config()).is_none() {
            return Ok(None);
        }
        let root = self.vault.root();
        let file = root.join(CONFIG_PATH);
        let before = crate::atomic::read_if_there(&file)?;
        let Some(config) = changed(self.config_to_change()?) else {
            return Ok(None);
        };
        self.write_config(&config)?;
        match before {
            Some(before) => done.replaced(&file, before),
            None => done.made(&file),
        }
        Ok(Some(config))
    }
}
