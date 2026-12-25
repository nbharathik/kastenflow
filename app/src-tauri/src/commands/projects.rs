//! Tauri commands for projects: their state and summaries, and the setups that
//! start one. Each maps to one kasten-core op.

use kasten_core::{
    AppliedSetup, Instant, NoteFile, ProjectContents, ProjectState, ProjectSummary, SavedSetup,
    SetupGone, SetupInfo, SetupPlan, SetupSource, SetupTarget, SkillChoice, SkillsSetup,
    StandingInput, StandingSaved, skills::SkillInput,
};
use serde::Deserialize;
use tauri::State;

use super::notes::{HUMAN, OpenVault};

/// Changes a project page's status, health, next action and review days in
/// one commit. `change` leaves a key out to keep it and sends null to remove it.
#[tauri::command(async)]
pub fn set_project_state(
    state: State<'_, OpenVault>,
    path: String,
    change: ProjectState,
) -> Result<NoteFile, String> {
    state.run(|k| k.set_project_state(&HUMAN, &path, &change, Instant::now()))
}

/// Writes how a project stands, in one sentence, on its page and sets its
/// health to match, in one commit. `today` is the person's day.
#[tauri::command(async)]
pub fn project_standing(
    state: State<'_, OpenVault>,
    path: String,
    standing: StandingInput,
    today: String,
) -> Result<StandingSaved, String> {
    state.run(|k| k.project_standing(&HUMAN, &path, &standing, &today, Instant::now()))
}

/// Every project with its counts and state. `today` is the person's day.
#[tauri::command(async)]
pub fn project_summaries(
    state: State<'_, OpenVault>,
    today: String,
) -> Result<Vec<ProjectSummary>, String> {
    state.run(|k| k.project_summaries(&today))
}

/// What goes to the trash with the project whose page is at `path`, counted:
/// the window says it before anything moves.
#[tauri::command(async)]
pub fn project_contents(
    state: State<'_, OpenVault>,
    path: String,
) -> Result<ProjectContents, String> {
    state.run(|k| k.project_contents(&path))
}

/// The setups on offer: the built-in ones, then the ones saved from projects.
#[tauri::command(async)]
pub fn list_setups(state: State<'_, OpenVault>) -> Result<Vec<SetupInfo>, String> {
    state.run(|k| k.list_setups())
}

/// What a project has that a setup could keep: its pages, tags and properties.
#[tauri::command(async)]
pub fn preview_project_setup(
    state: State<'_, OpenVault>,
    project: String,
) -> Result<SetupSource, String> {
    state.run(|k| k.preview_project_setup(&project))
}

/// Saves a project as a setup, keeping the pages in `pages`, in one commit.
#[tauri::command(async)]
pub fn save_project_setup(
    state: State<'_, OpenVault>,
    project: String,
    slug: String,
    title: String,
    pages: Vec<String>,
) -> Result<SavedSetup, String> {
    state.run(|k| k.save_project_setup(&HUMAN, &project, &slug, &title, &pages, Instant::now()))
}

/// Gives a saved setup another name.
#[tauri::command(async)]
pub fn rename_setup(
    state: State<'_, OpenVault>,
    id: String,
    name: String,
) -> Result<SetupInfo, String> {
    state.run(|k| k.rename_setup(&HUMAN, &id, &name, Instant::now()))
}

/// Moves a saved setup to the trash.
#[tauri::command(async)]
pub fn trash_setup(state: State<'_, OpenVault>, id: String) -> Result<SetupGone, String> {
    state.run(|k| k.trash_setup(&HUMAN, &id, Instant::now()))
}

/// What applying a setup would write and keep.
#[tauri::command(async)]
pub fn preview_setup(
    state: State<'_, OpenVault>,
    id: String,
    target: SetupTarget,
) -> Result<SetupPlan, String> {
    state.run(|k| k.preview_setup(&id, &target))
}

/// Sets up Skills: the Skills project, the #skill tag database and three starter
/// pages. Only what is missing is added, so it is safe to run again.
#[tauri::command(async)]
pub fn setup_skills(state: State<'_, OpenVault>) -> Result<SkillsSetup, String> {
    state.run(|k| k.setup_skills(&HUMAN, Instant::now()))
}

/// A new skill, as the window's form sends it.
#[derive(Deserialize)]
pub struct NewSkill {
    title: String,
    kind: String,
    #[serde(default, rename = "for")]
    for_: Vec<String>,
    #[serde(default)]
    when: Option<String>,
    body: String,
    #[serde(default)]
    status: Option<String>,
}

/// Adds a skill as a new page. The Skills project and its database are made
/// first when they are missing; a title another skill has is refused.
#[tauri::command(async)]
pub fn add_skill(state: State<'_, OpenVault>, input: NewSkill) -> Result<NoteFile, String> {
    let skill = SkillInput {
        title: input.title,
        kind: Some(input.kind),
        for_: Some(input.for_),
        body: input.body,
        status: input.status,
        example: None,
        when: input.when,
    };
    state.run(|k| k.add_skill(&HUMAN, &skill, Instant::now()))
}

/// Uses a page as a skill from now on, where it is, in one commit.
#[tauri::command(async)]
pub fn use_as_skill(
    state: State<'_, OpenVault>,
    path: String,
    choice: SkillChoice,
) -> Result<NoteFile, String> {
    state.run(|k| k.use_as_skill(&HUMAN, &path, &choice, Instant::now()))
}

/// Adds a setup's files in one commit that undo takes back.
#[tauri::command(async)]
pub fn apply_setup(
    state: State<'_, OpenVault>,
    id: String,
    target: SetupTarget,
) -> Result<AppliedSetup, String> {
    state.run(|k| k.apply_setup(&HUMAN, &id, &target, Instant::now()))
}
