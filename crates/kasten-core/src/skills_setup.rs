//! Setting up skills in one step: the Skills project, the `#skill` tag database
//! and three starter pages. Running it again adds only what is missing and never
//! changes what the person has written: a project or a database that is there is
//! kept, a property or a view they lack is added, and a starter page they edited
//! (or renamed, or trashed in favour of their own) is left as it is.

use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::Kasten;
use crate::error::Result;
use crate::history::Actor;
use crate::ops::{Kind, NewNote};
use crate::skills::{FORS, KINDS, PROJECT, STATUSES, TAG, WHEN};
use crate::tags::PropDef;
use crate::time::Instant;

/// What setting up skills did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SkillsSetup {
    /// The Skills project's page, `projects/<folder>/_project.md`.
    pub project: String,
    pub folder: String,
    /// The files this run made or changed; none when everything was there.
    pub written: Vec<String>,
}

struct Starter {
    title: &'static str,
    kind: &'static str,
    for_: &'static str,
    body: &'static str,
}

const STARTERS: [Starter; 3] = [
    Starter {
        title: "How I write",
        kind: "skill",
        for_: "pages",
        body: "Edit this page to say how you want pages written.\nWrite in short, plain sentences, in the words I would use.\nLead with the point, then the reason. Skip filler and hedging.\nUse a list for steps and a table to compare things.\nKeep one idea in each paragraph and link related pages with [[Title]].\n",
    },
    Starter {
        title: "Slide style",
        kind: "style",
        for_: "slides",
        body: "Edit this page to say how you want slides to look.\nOne idea on each slide, with a title that says the point.\nNo more than six short lines of text; move the detail to the notes.\nOne accent colour, plenty of space, and large pictures.\nKeep the same layout for the same kind of content.\n",
    },
    Starter {
        title: "About me",
        kind: "memory",
        for_: "any",
        body: "Edit this page to tell an assistant what to remember about you.\nWho I am and what I work on.\nWho I write for and what they already know.\nAnything to always do, and anything to never do.\n",
    },
];

/// A property of the database as its YAML is written: only what is set.
fn prop(key: &str, kind: &str, options: &[&str]) -> Value {
    if options.is_empty() {
        json!({ "key": key, "type": kind })
    } else {
        json!({ "key": key, "type": kind, "options": options })
    }
}

fn wanted_properties() -> Vec<Value> {
    vec![
        prop("Kind", "select", &KINDS),
        prop("For", "multi_select", &FORS),
        prop("Status", "select", &STATUSES),
        prop("Example", "text", &[]),
        prop(WHEN, "text", &[]),
    ]
}

/// A property the database has, written back as it was read.
fn as_written(def: &PropDef) -> Value {
    let mut out = json!({ "key": def.key, "type": def.kind });
    if !def.options.is_empty() {
        out["options"] = json!(def.options);
    }
    if let Some(formula) = &def.formula {
        out["formula"] = json!(formula);
    }
    out
}

fn table_view() -> Value {
    json!({ "name": "All skills", "type": "table", "sort": [{ "key": "Kind", "dir": "asc" }] })
}

impl Kasten {
    /// Sets up skills as `actor`: the Skills project, the `#skill` database (properties Kind, For, Status, Example
    /// and When to use, and a table view) and three starter pages tagged `#skill`, each a few plain lines to edit. Each step is an
    /// ordinary op, so history shows them and undo takes them back one at a time. Safe to run again.
    pub fn setup_skills(&self, actor: &Actor, now: Instant) -> Result<SkillsSetup> {
        let SkillsSetup {
            project,
            folder,
            mut written,
        } = self.prepare_skills(actor, now)?;
        let day = now.day();
        let have: Vec<String> = self
            .skill_notes()?
            .iter()
            .map(|n| n.title.to_lowercase())
            .collect();
        for starter in &STARTERS {
            if have.contains(&starter.title.to_lowercase()) {
                continue;
            }
            let new = NewNote {
                kind: Kind::Page,
                title: starter.title.to_owned(),
                date: day.clone(),
                project: Some(folder.clone()),
                parent: None,
                template: None,
                icon: None,
            };
            let mut props = Map::new();
            props.insert("Kind".to_owned(), json!(starter.kind));
            props.insert("For".to_owned(), json!([starter.for_]));
            props.insert("Status".to_owned(), json!("active"));
            let note = self.create_with_body(
                actor,
                &new,
                starter.body,
                &[TAG.to_owned()],
                &props,
                "create",
                now,
            )?;
            written.push(note.meta.path);
        }
        written.dedup();
        Ok(SkillsSetup {
            project,
            folder,
            written,
        })
    }

    /// A place for skills: the Skills project and the `#skill` database, without the starter pages. What saves the first
    /// skill calls it, so nobody has to set anything up. Safe to run again.
    pub fn prepare_skills(&self, actor: &Actor, now: Instant) -> Result<SkillsSetup> {
        let mut written: Vec<String> = Vec::new();
        let (project, folder) = match self.skills_project_page()? {
            Some(found) => found,
            None => {
                let made = self.create_project(actor, PROJECT, None, now)?;
                written.extend(made.written);
                (made.path, made.folder)
            }
        };
        self.ensure_skill_database(actor, &mut written, now)?;
        written.dedup();
        Ok(SkillsSetup {
            project,
            folder,
            written,
        })
    }

    /// The `#skill` database: made when there is none; otherwise only the properties it lacks are added, and a table
    /// view when it has no views at all.
    pub(crate) fn ensure_skill_database(
        &self,
        actor: &Actor,
        written: &mut Vec<String>,
        now: Instant,
    ) -> Result<()> {
        let known = self
            .tag_schemas()?
            .into_iter()
            .find(|s| s.name.eq_ignore_ascii_case(TAG));
        let Some(schema) = known else {
            let path = self.write_tag_schema(
                actor,
                TAG,
                &json!({
                    "color": "blue",
                    "properties": wanted_properties(),
                    "views": [table_view()],
                }),
                now,
            )?;
            written.push(path);
            return Ok(());
        };
        let missing: Vec<Value> = wanted_properties()
            .into_iter()
            .filter(|wanted| {
                !schema
                    .properties
                    .iter()
                    .any(|have| wanted["key"].as_str() == Some(have.key.as_str()))
            })
            .collect();
        if !missing.is_empty() {
            let mut all: Vec<Value> = schema.properties.iter().map(as_written).collect();
            all.extend(missing);
            let done = self.set_tag_properties(actor, TAG, &all, now)?;
            written.push(done.path);
        }
        if schema.views.is_empty() {
            let done = self.set_tag_views(actor, TAG, &[table_view()], now)?;
            written.push(done.path);
        }
        Ok(())
    }
}
