//! New skills for the person: one from its name and text (typed, picked from the ready ones, or written down from
//! examples), or a page they have, used as one from now on. Each is one page changed in one commit; the Skills project
//! and the `#skill` database are made first when they are missing.

use serde::Deserialize;
use serde_json::{Map, Value, json};

use super::edit::{props_text, tags_text};
use super::{Change, Kasten};
use crate::atomic::write_atomic;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::note::NoteFile;
use crate::ops::{Kind, NewNote};
use crate::skills::{KINDS, Skill, SkillInput, TAG, WHEN};
use crate::skills_input::{one_line, one_of, places};
use crate::tags::check_props;
use crate::time::Instant;

/// What a page is used for as a skill. What is left out stays as the page has it, or is a skill for any place.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
pub struct SkillChoice {
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default, rename = "for")]
    pub for_: Option<Vec<String>>,
    #[serde(default)]
    pub when: Option<String>,
}

impl Kasten {
    /// Adds a skill as a new page in the Skills project. Unlike `save_skill` it never changes one that is there: a title
    /// another skill has is refused.
    pub fn add_skill(&self, actor: &Actor, input: &SkillInput, now: Instant) -> Result<NoteFile> {
        let checked = input.checked()?;
        let props = checked.new_props()?;
        if self
            .skill_notes()?
            .iter()
            .any(|n| n.title.eq_ignore_ascii_case(&checked.title))
        {
            return Err(Error::Invalid(format!(
                "You have a skill called “{}” already. Give this one another name",
                checked.title
            )));
        }
        let folder = self.prepare_skills(actor, now)?.folder;
        let new = NewNote {
            kind: Kind::Page,
            title: checked.title.clone(),
            date: now.day(),
            project: Some(folder),
            parent: None,
            template: None,
            icon: None,
        };
        self.create_with_body(
            actor,
            &new,
            &format!("{}\n", checked.body),
            &[TAG.to_owned()],
            &props,
            "create",
            now,
        )
    }

    /// Uses the page at `path` as a skill from now on: the tag, and the properties a skill has, in one commit. The page
    /// stays where it is and its text is not touched. It is switched on, as this is the person's own choice.
    pub fn use_as_skill(
        &self,
        actor: &Actor,
        path: &str,
        choice: &SkillChoice,
        now: Instant,
    ) -> Result<NoteFile> {
        let kind = choice
            .kind
            .as_deref()
            .map(|k| one_of("Kind", k, &KINDS))
            .transpose()?;
        let for_ = places(choice.for_.as_deref().unwrap_or_default())?;
        let when = one_line(choice.when.as_deref())?;
        let note = self.read(path)?;
        if !matches!(note.meta.kind.as_str(), "page" | "card" | "highlight") {
            return Err(Error::Invalid(format!(
                "“{}” is a {}, and only a page or a card can be used as a skill",
                note.meta.title,
                match note.meta.kind.as_str() {
                    "journal" => "journal day",
                    "project" => "project’s own page",
                    other => other,
                }
            )));
        }
        self.ensure_skill_database(actor, &mut Vec::new(), now)?;
        let schemas = self.tag_schemas()?;
        let note = self.apply(actor, "use_as_skill", false, now.millis, |vault| {
            let current = vault.read(path)?;
            let had = Skill::of(&current.meta);
            let mut props = Map::new();
            if let Some(kind) = kind.or_else(|| had.kind.is_none().then(|| "skill".to_owned())) {
                props.insert("Kind".to_owned(), json!(kind));
            }
            if let Some(list) = for_.or_else(|| had.for_.is_empty().then(|| vec!["any".to_owned()]))
            {
                props.insert("For".to_owned(), json!(list));
            }
            if had.status.is_none() || !had.active {
                props.insert("Status".to_owned(), json!("active"));
            }
            if let Some(when) = when {
                props.insert(WHEN.to_owned(), Value::String(when));
            }
            let mut tags = current.meta.tags.clone();
            tags.push(TAG.to_owned());
            let checked = check_props(&schemas, &tags, &props)?;
            let mut text = tags_text(&current.text, &[TAG.to_owned()], &[], now)?
                .unwrap_or_else(|| current.text.clone());
            if !checked.is_empty() {
                text = props_text(&text, &checked, now)?;
            }
            if text == current.text {
                return Ok(Change {
                    message: String::new(),
                    paths: vec![],
                    value: current,
                });
            }
            write_atomic(&vault.path_of(path)?, text.as_bytes())?;
            let note = vault.read(path)?;
            Ok(Change {
                message: format!("skill: use {}", note.meta.title),
                paths: vec![path.to_owned()],
                value: note,
            })
        })?;
        Ok(self.remembered(note))
    }
}
