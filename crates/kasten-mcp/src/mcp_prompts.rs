//! The skills in use as MCP prompts, which clients show as commands (Claude
//! Code: `/mcp__kasten__<name>`). A prompt is the skill's own text as the
//! user's message, with what to use it on. A skill that is switched off, or in
//! the trash, is not one of them.

use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime};

use kasten_core::skills::{Skill, SkillFilter, command_name, shortened};
use kasten_core::{Kasten, Result};
use rmcp::model::{
    ErrorData, GetPromptRequestParams, GetPromptResult, ListPromptsResult, Prompt, PromptArgument,
    PromptMessage, Role,
};
use rmcp::service::{Peer, RoleServer};

use crate::door;

/// The longest description of a prompt, in characters: the list is read whole by every client.
const MOST_DESCRIPTION: usize = 160;
/// The one argument of every prompt.
const ABOUT: &str = "about";

/// The skills in use by title, each with the name of its prompt: its title as a slug, numbered when two are the same.
fn named(kasten: &Kasten) -> Result<Vec<(String, Skill)>> {
    // An AI is told of no skill that is hidden from it.
    let mut skills = kasten.for_ai(|_| {
        kasten.skills(&SkillFilter {
            active_only: true,
            ..SkillFilter::default()
        })
    })?;
    skills.sort_by_cached_key(|s| (s.title.to_lowercase(), s.path.clone()));
    let mut out: Vec<(String, Skill)> = Vec::with_capacity(skills.len());
    for skill in skills {
        let base = command_name(&skill.title);
        let mut name = base.clone();
        let mut n = 2;
        while out.iter().any(|(taken, _)| *taken == name) {
            name = format!("{base}-{n}");
            n += 1;
        }
        out.push((name, skill));
    }
    Ok(out)
}

fn internal(err: kasten_core::Error) -> ErrorData {
    ErrorData::internal_error(err.to_string(), None)
}

/// Every prompt, as `prompts/list` shows them.
pub(crate) fn listed(kasten: &Kasten) -> std::result::Result<ListPromptsResult, ErrorData> {
    let prompts = named(kasten)
        .map_err(internal)?
        .into_iter()
        .map(|(name, skill)| {
            let about = door::told(kasten, shortened(&skill.about, MOST_DESCRIPTION));
            Prompt::new(
                name,
                (!about.is_empty()).then_some(about),
                Some(vec![
                    PromptArgument::new(ABOUT)
                        .with_description("What to use it on")
                        .with_required(false),
                ]),
            )
            .with_title(door::told(kasten, skill.title))
        })
        .collect();
    Ok(ListPromptsResult::with_all_items(prompts))
}

/// One prompt: the skill's text, then what it is to be used on. The skill's title is taken as its name too.
pub(crate) fn read(
    request: &GetPromptRequestParams,
    kasten: &Kasten,
) -> std::result::Result<GetPromptResult, ErrorData> {
    let wanted = request.name.trim();
    let found = named(kasten).map_err(internal)?;
    let none = || {
        ErrorData::invalid_params(
            format!(
                "There is no skill “{wanted}” in use. List the prompts to see the ones there are"
            ),
            None,
        )
    };
    let Some((_, skill)) = found.iter().find(|(name, _)| name == wanted).or_else(|| {
        found
            .iter()
            .find(|(_, skill)| skill.title.eq_ignore_ascii_case(wanted))
    }) else {
        return Err(none());
    };
    let page = kasten
        .for_ai(|_| kasten.skill_body(&skill.path))
        .map_err(internal)?;
    // The page itself decides: it may have been switched off since the list was made.
    if !page.skill.active {
        return Err(none());
    }
    let mut text = format!(
        "Follow my skill “{}”:\n\n{}\n",
        skill.title,
        page.body.trim_end()
    );
    let about = request
        .arguments
        .as_ref()
        .and_then(|args| args.get(ABOUT))
        .map(|value| {
            value
                .as_str()
                .map_or_else(|| value.to_string(), str::to_owned)
        })
        .filter(|about| !about.trim().is_empty());
    if let Some(about) = about {
        text.push_str(&format!("\nUse it on this: {}\n", about.trim()));
    }
    let mut result = GetPromptResult::new(vec![PromptMessage::new_text(
        Role::User,
        door::told(kasten, text),
    )]);
    let description = shortened(&skill.about, MOST_DESCRIPTION);
    result.description = Some(door::told(kasten, description));
    Ok(result)
}

/// How often the files of the known skills are looked at (a stat each).
const EVERY: Duration = Duration::from_secs(4);
/// How often the whole vault is asked, for a page elsewhere that became a skill.
const WHOLE_EVERY: Duration = Duration::from_secs(60);

/// Remembers which skills were in use when last asked. Most looks are a stat of the skills' own files and the folder
/// they are filed in; the vault is listed only when one of those moved, or about once a minute.
struct PromptsWatch {
    kasten: Arc<Kasten>,
    told: Vec<(String, String)>,
    files: Vec<(String, Option<SystemTime>)>,
    listed: Instant,
}

impl PromptsWatch {
    fn new(kasten: Arc<Kasten>) -> PromptsWatch {
        let mut watch = PromptsWatch {
            kasten,
            told: Vec::new(),
            files: Vec::new(),
            listed: Instant::now(),
        };
        watch.list();
        watch
    }

    fn touched(&self, path: &str) -> Option<SystemTime> {
        std::fs::metadata(self.kasten.root().join(path))
            .and_then(|m| m.modified())
            .ok()
    }

    /// Lists the skills again; whether the ones in use changed.
    fn list(&mut self) -> bool {
        self.listed = Instant::now();
        let (Ok(all), Ok(named)) = (
            self.kasten.skills(&SkillFilter::default()),
            named(&self.kasten),
        ) else {
            return false;
        };
        let mut paths: Vec<String> = all.into_iter().map(|skill| skill.path).collect();
        if let Ok(Some(folder)) = self.kasten.skills_project() {
            paths.push(format!("projects/{folder}/pages"));
        }
        self.files = paths
            .into_iter()
            .map(|path| {
                let at = self.touched(&path);
                (path, at)
            })
            .collect();
        let now: Vec<(String, String)> = named
            .into_iter()
            .map(|(name, skill)| (name, skill.about))
            .collect();
        let changed = now != self.told;
        self.told = now;
        changed
    }

    fn changed(&mut self) -> bool {
        let moved = self
            .files
            .iter()
            .any(|(path, at)| self.touched(path) != *at);
        (moved || self.listed.elapsed() >= WHOLE_EVERY) && self.list()
    }
}

/// Sends `notifications/prompts/list_changed` when the skills in use change, for as long as the client is connected.
pub(crate) async fn watch(kasten: Arc<Kasten>, peer: Peer<RoleServer>) {
    let mut prompts = PromptsWatch::new(kasten);
    loop {
        tokio::time::sleep(EVERY).await;
        if prompts.changed() && peer.notify_prompt_list_changed().await.is_err() {
            // The client went away.
            return;
        }
    }
}
