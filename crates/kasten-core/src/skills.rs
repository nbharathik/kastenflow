//! Skills, styles and memory for LLMs: pages tagged `#skill`, kept in a
//! "Skills" project. A skill says how to write pages, how slides should look,
//! or what an assistant should remember about the person; an agent lists them
//! before it writes and follows the active ones. Everything here is made of
//! the ordinary ops (a project, a tag database, notes and their properties),
//! so history, undo and the agent modes treat a skill like any other page.
//! A skill is in use while its Status is `active` or it has none; anything else
//! switches it off, and a skill that is off is never handed to an agent.
//! `skills_setup.rs` makes the project, the database and three starter pages;
//! `skills_input.rs` checks the values of a skill to save; `engine/skills_add.rs` adds
//! a new one, or makes a page one, for the person.

use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::Kasten;
use crate::error::{Error, Result};
use crate::frontmatter::{Front, set_key_raw, split, yaml_list};
use crate::history::Actor;
use crate::note::NoteMeta;
use crate::ops::{Kind, NewNote, Saved};
use crate::tag_query::apply_view;
use crate::time::Instant;

pub use crate::skills_input::{CheckedSkill, SkillInput};
use crate::skills_input::{body_of, one_of};

/// The tag every skill page carries.
pub const TAG: &str = "skill";
/// The project the skills are filed in.
pub const PROJECT: &str = "Skills";
/// What a skill is: how to work, how it should look, or what to remember.
pub const KINDS: [&str; 3] = ["skill", "style", "memory"];
/// What a skill is for.
pub const FORS: [&str; 5] = ["pages", "slides", "boards", "diagrams", "any"];
pub const STATUSES: [&str; 2] = ["active", "draft"];
/// The property that says when a skill is used, in one line.
pub const WHEN: &str = "When to use";
/// The longest line that says what a skill is about, in characters.
const MOST_ABOUT: usize = 200;
/// The longest skill text, in bytes.
pub(crate) const MOST_BODY: usize = 100_000;

/// A skill's name as a command: its title in small letters, with dashes.
pub fn command_name(title: &str) -> String {
    crate::slug::slugify(title)
}

/// Whether a tag, as it may be written (`#Skill`), is the skills' own.
pub(crate) fn is_skill_tag(tag: &str) -> bool {
    tag.trim().trim_start_matches('#').eq_ignore_ascii_case(TAG)
}

/// Whether `text`, as the note at `path`, is a skill: it carries the tag and is no template.
pub(crate) fn is_skill_text(path: &str, text: &str) -> bool {
    let meta = crate::note::meta_for(path, text, 0);
    meta.kind != "template" && meta.tags.iter().any(|t| is_skill_tag(t))
}

/// Whether a tag is the skills' own or one under it (`skill/tone`): what is joined to a page from outside never
/// brings one along.
pub(crate) fn is_under_skill(tag: &str) -> bool {
    is_skill_tag(tag.split('/').next().unwrap_or(tag))
}

/// Text that came from somewhere else (an import, a page clipped from the web), with its skill switched off when it is
/// one: what others wrote instructs an assistant only once the person has switched it on. Other text stays as it is.
pub(crate) fn switched_off(text: String) -> String {
    let parts = split(&text);
    let Some(tags) = Front::read(parts.prefix).tags.map(|t| t.0) else {
        return text;
    };
    if !tags.iter().any(|t| is_skill_tag(t)) {
        return text;
    }
    let eol = crate::ops::eol_of(&text);
    let mut off = Map::new();
    off.insert("Status".to_owned(), json!("draft"));
    let prefix = crate::props::set_props(parts.prefix, &off, eol).unwrap_or_else(|_| {
        // Properties that cannot be written: without the tag it is an ordinary page.
        let rest: Vec<String> = tags.into_iter().filter(|t| !is_skill_tag(t)).collect();
        let list = (!rest.is_empty()).then(|| yaml_list(&rest));
        set_key_raw(parts.prefix, "tags", list.as_deref(), eol)
    });
    format!("{prefix}{}", parts.body)
}

/// The first sentence of a page's first words, cut where it is long.
fn first_words(excerpt: &str) -> String {
    let text = excerpt.trim();
    let end = [". ", "! ", "? "]
        .iter()
        .filter_map(|stop| text.find(stop).map(|at| at + 1))
        .min()
        .unwrap_or(text.len());
    shortened(&text[..end], MOST_ABOUT)
}

/// `text` in at most `most` characters, with "…" where it was cut.
pub fn shortened(text: &str, most: usize) -> String {
    if text.chars().count() <= most {
        return text.to_owned();
    }
    let cut: String = text.chars().take(most.saturating_sub(1)).collect();
    format!("{}…", cut.trim_end())
}

/// A skill as the lists show it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Skill {
    pub id: Option<String>,
    pub path: String,
    pub title: String,
    pub kind: Option<String>,
    #[serde(rename = "for")]
    pub for_: Vec<String>,
    pub status: Option<String>,
    /// Whether it is in use: its Status is `active`, or it has none.
    pub active: bool,
    /// When to use it, as the person wrote it.
    pub when: Option<String>,
    /// What it is about in one line: when to use it, else its first sentence.
    pub about: String,
    /// A `[[link]]` to a page, deck or board that shows the skill at work.
    pub example: Option<String>,
}

impl Skill {
    pub(crate) fn of(note: &NoteMeta) -> Skill {
        let text = |key: &str| {
            note.props
                .get(key)
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned)
        };
        let for_ = match note.props.get("For") {
            Some(Value::Array(items)) => items
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_owned)
                .collect(),
            Some(Value::String(one)) if !one.trim().is_empty() => vec![one.trim().to_owned()],
            _ => Vec::new(),
        };
        let status = text("Status");
        let when = text(WHEN).map(|w| w.split_whitespace().collect::<Vec<_>>().join(" "));
        Skill {
            id: note.id.clone(),
            path: note.path.clone(),
            title: note.title.clone(),
            kind: text("Kind"),
            for_,
            // A status that is no text (`Status: false`) is not `active`, as in the app.
            active: match note.props.get("Status") {
                None | Some(Value::Null) => true,
                Some(Value::String(s)) => {
                    s.trim().is_empty() || s.trim().eq_ignore_ascii_case("active")
                }
                Some(_) => false,
            },
            status,
            about: when
                .as_deref()
                .map_or_else(|| first_words(&note.excerpt), |w| shortened(w, MOST_ABOUT)),
            when,
            example: text("Example"),
        }
    }
}

/// A skill with its text, without the page's frontmatter.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SkillPage {
    #[serde(flatten)]
    pub skill: Skill,
    pub body: String,
}

/// What `skills` lists: a kind, what it is for (what is for `any` comes with
/// it), and only the ones in use (a skill with no status counts as in use).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SkillFilter {
    pub kind: Option<String>,
    pub for_: Option<String>,
    pub active_only: bool,
}

/// A skill saved: its fields as they are now.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SavedSkill {
    pub skill: Skill,
    pub created: bool,
    /// Whether anything was written: saving what is there already writes nothing.
    pub changed: bool,
}

impl Kasten {
    /// Every note tagged `#skill`, whatever project it is in.
    pub(crate) fn skill_notes(&self) -> Result<Vec<NoteMeta>> {
        Ok(self
            .list()?
            .into_iter()
            .filter(|n| n.kind != "template" && n.tags.iter().any(|t| is_skill_tag(t)))
            .collect())
    }

    /// The Skills project's page and folder, when the vault has one.
    pub(crate) fn skills_project_page(&self) -> Result<Option<(String, String)>> {
        Ok(self
            .list()?
            .into_iter()
            .find(|n| n.kind == "project" && n.title.eq_ignore_ascii_case(PROJECT))
            .and_then(|n| {
                let folder = n
                    .path
                    .strip_prefix("projects/")?
                    .split('/')
                    .next()?
                    .to_owned();
                Some((n.path.clone(), folder))
            }))
    }

    /// The folder of the Skills project, when the vault has one.
    pub fn skills_project(&self) -> Result<Option<String>> {
        Ok(self.skills_project_page()?.map(|(_, folder)| folder))
    }

    /// The folder of the Skills project when skills are set up: the project is there and `#skill` has its database.
    pub fn skills_ready(&self) -> Result<Option<String>> {
        let Some(folder) = self.skills_project()? else {
            return Ok(None);
        };
        let schema = self
            .tag_schemas()?
            .into_iter()
            .any(|s| s.name.eq_ignore_ascii_case(TAG));
        Ok(schema.then_some(folder))
    }

    /// The skills, by title: all of them, or the ones that match `filter`.
    pub fn skills(&self, filter: &SkillFilter) -> Result<Vec<Skill>> {
        let kind = filter
            .kind
            .as_deref()
            .map(|k| one_of("Kind", k, &KINDS))
            .transpose()?;
        let place = filter
            .for_
            .as_deref()
            .map(|f| one_of("For", f, &FORS))
            .transpose()?;
        let schema = self
            .tag_schemas()?
            .into_iter()
            .find(|s| s.name.eq_ignore_ascii_case(TAG));
        let mut filters: Vec<Value> = Vec::new();
        if let Some(kind) = kind {
            filters.push(json!({"key": "Kind", "op": "is", "value": kind}));
        }
        let mut notes = apply_view(
            self.skill_notes()?,
            &json!({ "filter": filters }),
            schema.as_ref(),
        );
        // A skill for everything, or for nothing in particular, is for each place.
        if let Some(place) = place {
            let view = json!({
                "filter_mode": "any",
                "filter": [
                    {"key": "For", "op": "is", "value": place},
                    {"key": "For", "op": "is", "value": "any"},
                    {"key": "For", "op": "empty"}
                ]
            });
            notes = apply_view(notes, &view, schema.as_ref());
        }
        Ok(notes
            .iter()
            .map(Skill::of)
            .filter(|skill| skill.active || !filter.active_only)
            .collect())
    }

    /// The skill called `reference` (its id, path or title, in any case); none when no skill is.
    pub fn find_skill(&self, reference: &str) -> Result<Option<Skill>> {
        let wanted = reference.trim();
        let notes = self.skill_notes()?;
        let hits: Vec<&NoteMeta> = notes
            .iter()
            .filter(|n| {
                n.id.as_deref() == Some(wanted)
                    || n.path == wanted
                    || n.title.eq_ignore_ascii_case(wanted)
            })
            .collect();
        match hits.as_slice() {
            [] => Ok(None),
            [one] => Ok(Some(Skill::of(one))),
            many => Err(Error::Invalid(format!(
                "Several skills are called “{wanted}”; name one by path: {}",
                many.iter()
                    .map(|n| n.path.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            ))),
        }
    }

    /// A skill's text and fields, by its id, path or title.
    pub fn skill_body(&self, reference: &str) -> Result<SkillPage> {
        let Some(skill) = self.find_skill(reference)? else {
            let wanted = reference.trim();
            return Err(Error::Invalid(if self.resolve(wanted).is_ok() {
                format!("“{wanted}” is not a skill: the page has no #{TAG} tag")
            } else {
                format!("No skill called “{wanted}”. List the skills to see their titles")
            }));
        };
        let note = self.read(&skill.path)?;
        Ok(SkillPage {
            skill: Skill::of(&note.meta),
            body: body_of(&note.text),
        })
    }

    /// Saves a skill: a new page in the Skills project, or the changes to the skill with this title (its text and
    /// the fields that differ; a kind, place or status left out stays as it is). Saving what is there already
    /// writes nothing. A vault that has no Skills project or no `#skill` database is set up first.
    pub fn save_skill(
        &self,
        actor: &Actor,
        input: &SkillInput,
        now: Instant,
    ) -> Result<SavedSkill> {
        let checked = input.checked()?;
        if self.skills_ready()?.is_none() {
            // A new skill without its kind is refused before anything is set up.
            if self.find_skill(&checked.title)?.is_none() {
                checked.new_props()?;
            }
            self.prepare_skills(actor, now)?;
        }
        let Some(found) = self.find_skill(&checked.title)? else {
            let props = checked.new_props()?;
            let folder = self.skills_project()?.ok_or_else(|| {
                Error::Invalid("There is no Skills project to put the skill in".to_owned())
            })?;
            let new = NewNote {
                kind: Kind::Page,
                title: checked.title.clone(),
                date: now.day(),
                project: Some(folder),
                parent: None,
                template: None,
                icon: None,
            };
            let note = self.create_with_body(
                actor,
                &new,
                &format!("{}\n", checked.body),
                &[TAG.to_owned()],
                &props,
                "create",
                now,
            )?;
            return Ok(SavedSkill {
                skill: Skill::of(&note.meta),
                created: true,
                changed: true,
            });
        };
        let mut changed = false;
        let changes = checked.changes_from(&found);
        if !changes.is_empty() {
            self.update_props(actor, &found.path, &changes, now)?;
            changed = true;
        }
        let note = self.read(&found.path)?;
        if !checked.is_body_of(&note.text) {
            let body = format!("{}\n", checked.body);
            if let Saved::Conflict { .. } =
                self.save_body(actor, &found.path, &body, &note.hash, now)?
            {
                return Err(Error::Invalid(format!(
                    "“{}” changed while it was being saved; read it again and redo the change",
                    found.title
                )));
            }
            changed = true;
        }
        let note = self.read(&found.path)?;
        Ok(SavedSkill {
            skill: Skill::of(&note.meta),
            created: false,
            changed,
        })
    }
}
