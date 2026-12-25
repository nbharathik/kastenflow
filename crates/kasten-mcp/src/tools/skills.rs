//! The `skills` tool: one tool with a `kind`. Skills are pages tagged `#skill` in the Skills project (kasten-core's
//! `skills`). Looking changes nothing,
//! and shows only the skills in use: one that is switched off is not listed and its text is not given. Saving is a write like any other: a new skill is a `create_note` op, the
//! fields of an old one an `update_props` op and its text a full rewrite. Kasten-core holds every change to a
//! skill page for the user in every mode, so the agent modes, locks, limits and undo hold for
//! it as they do for every other write.

use kasten_core::agent::{AgentOp, Session};
use kasten_core::skills::{Skill, SkillFilter, SkillInput, TAG};
use kasten_core::{Error, Kasten, Result};
use serde_json::{Value, json};

use super::as_json;
use super::lookup::Writes;
use super::write::agent_in;
use crate::params_skills::{SkillsArgs, SkillsKind};

const NOT_SET_UP: &str = "There are no skills in this vault yet. The user adds them on the Skills page; until then there are none. Do not make the project or the tag yourself";

fn invalid(message: impl Into<String>) -> Error {
    Error::Invalid(message.into())
}

pub(crate) fn skills(k: &Kasten, s: &Session, writes: Writes, a: SkillsArgs) -> Result<Value> {
    // Whoever looks here need not be reminded that there are skills.
    super::knows_skills(&s.id);
    match a.kind {
        SkillsKind::List => list(k, &a),
        SkillsKind::Read => read(k, &a),
        SkillsKind::Save => save(k, s, writes, a),
    }
}

/// The text of the `kasten://skills` resource: each active skill with what it is for and its words.
pub(crate) fn resource_text(k: &Kasten) -> Result<String> {
    let active = SkillFilter {
        active_only: true,
        ..SkillFilter::default()
    };
    let found = k.skills(&active)?;
    if found.is_empty() {
        return Ok(if none_yet(k)? {
            format!("# Skills\n\n{NOT_SET_UP}.\n")
        } else {
            "# Skills\n\nThere are no active skills.\n".to_owned()
        });
    }
    let mut text = String::from(
        "# Skills, styles and memory\n\nFollow the ones that fit the work you are about to do.\n",
    );
    for skill in found {
        let page = k.skill_body(&skill.path)?;
        // Switched off since the list was made.
        if !page.skill.active {
            continue;
        }
        let place = if skill.for_.is_empty() {
            "any".to_owned()
        } else {
            skill.for_.join(", ")
        };
        text.push_str(&format!(
            "\n## {} ({}, for {place})\n\n{}\n",
            skill.title,
            skill.kind.as_deref().unwrap_or("skill"),
            page.body.trim_end()
        ));
    }
    Ok(text)
}

/// Whether the vault has no skills at all, not even a place for them.
fn none_yet(k: &Kasten) -> Result<bool> {
    Ok(k.skills_ready()?.is_none() && k.skills(&SkillFilter::default())?.is_empty())
}

fn list(k: &Kasten, a: &SkillsArgs) -> Result<Value> {
    // One place at a time; a skill that fits several of them is listed once.
    let places: Vec<Option<String>> = match &a.for_ {
        Some(list) if !list.is_empty() => list.iter().cloned().map(Some).collect(),
        _ => vec![None],
    };
    let mut found: Vec<Skill> = Vec::new();
    for place in places {
        let filter = SkillFilter {
            kind: a.skill_kind.clone(),
            for_: place,
            active_only: true,
        };
        for skill in k.skills(&filter)? {
            if !found.iter().any(|f| f.path == skill.path) {
                found.push(skill);
            }
        }
    }
    found.sort_by_key(|s| s.title.to_lowercase());
    let mut out = json!({ "skills": found });
    if none_yet(k)? {
        out["note"] = json!(NOT_SET_UP);
    }
    Ok(out)
}

fn read(k: &Kasten, a: &SkillsArgs) -> Result<Value> {
    let title = a
        .title
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| invalid("read needs the skill's title (or its id)"))?;
    let page = k.skill_body(title)?;
    if !page.skill.active {
        return Err(invalid(format!(
            "The user has switched the skill “{}” off, so it is not to be followed",
            page.skill.title
        )));
    }
    as_json(page)
}

fn save(k: &Kasten, s: &Session, writes: Writes, a: SkillsArgs) -> Result<Value> {
    let input = SkillInput {
        title: a
            .title
            .ok_or_else(|| invalid("save needs the skill's title"))?,
        // Left out: an old skill keeps its own kind and place; a new one needs a kind and is for any place.
        kind: a.skill_kind,
        for_: a.for_,
        body: a
            .body
            .ok_or_else(|| invalid("save needs the skill's text as body"))?,
        status: a.status,
        example: a.example,
        when: a.when,
    };
    let checked = input.checked()?;
    if none_yet(k)? {
        return Err(invalid(NOT_SET_UP));
    }
    // The library, when the person's skills are pages of theirs and there is no Skills project.
    let folder = k.skills_project()?;
    let text = format!("{}\n", checked.body);
    let Some(found) = k.find_skill(&checked.title)? else {
        let props = checked.new_props()?;
        let op = AgentOp::CreateNote {
            note_type: "page".to_owned(),
            title: checked.title.clone(),
            body: text,
            project: folder,
            tags: vec![TAG.to_owned()],
            props,
            parent: None,
            template: None,
        };
        let mut out = agent_in(k, s, writes, |_| Ok(op))?;
        out["created"] = json!(true);
        return Ok(out);
    };
    // An old skill: its text if that differs, then its fields if they differ; each is its own op in this
    // session. The text goes first, so a text that is refused leaves the fields as they are. A change to a
    // skill waits for review in every mode (decided in kasten-core, for every tool).
    let note = k.read(&found.path)?;
    let words = if checked.is_body_of(&note.text) {
        Value::Null
    } else {
        agent_in(k, s, writes, |l| {
            Ok(AgentOp::Edit {
                path: found.path.clone(),
                base: l.body_of(&found.path)?,
                body: text,
                reason: Some(format!("A change to the skill “{}”", found.title)),
            })
        })?
    };
    let changes = checked.changes_from(&found);
    let fields = if changes.is_empty() {
        Value::Null
    } else {
        let op = AgentOp::UpdateProps {
            path: found.path.clone(),
            props: changes,
        };
        agent_in(k, s, writes, |_| Ok(op))?
    };
    Ok(json!({
        "created": false,
        "skill": found.title,
        "path": found.path,
        "fields": fields,
        "text": words,
        "unchanged": fields.is_null() && words.is_null(),
    }))
}
