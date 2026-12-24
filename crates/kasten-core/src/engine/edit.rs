//! Section, property and tag edits, and appending to a journal day (the MCP
//! tools `replace_section`, `update_props`, `add_tags`, `remove_tags` and
//! `journal_append`). Each is one commit.

use serde_json::{Map, Value};

use super::{Change, Kasten};
use crate::atomic::write_atomic;
use crate::error::{Error, Result};
use crate::frontmatter::{join, set_key_raw, split, still_readable, yaml_list};
use crate::history::Actor;
use crate::note::NoteFile;
use crate::ops::{self, ensure_id};
use crate::rollback::Rollback;
use crate::tags::{TagSchema, check_props, load_schemas, schema_yaml};
use crate::time::Instant;

fn eol_of(text: &str) -> &'static str {
    if text.contains("\r\n") { "\r\n" } else { "\n" }
}

/// `tags` with `add` added and `remove` taken out, ignoring case and `#`.
pub(crate) fn adjust_tags(tags: &[String], add: &[String], remove: &[String]) -> Vec<String> {
    let clean = |t: &String| t.trim().trim_start_matches('#').trim().to_owned();
    let gone: Vec<String> = remove.iter().map(clean).collect();
    let mut out: Vec<String> = tags
        .iter()
        .filter(|t| !gone.iter().any(|g| g.eq_ignore_ascii_case(t)))
        .cloned()
        .collect();
    for tag in add.iter().map(clean).filter(|t| !t.is_empty()) {
        if tag.contains([',', '[', ']']) || tag.chars().any(char::is_control) {
            continue;
        }
        if !out.iter().any(|t| t.eq_ignore_ascii_case(&tag)) {
            out.push(tag);
        }
    }
    out
}

/// What a relation value names: a note's id, or the path of a note that
/// is given one.
enum Related {
    Id(String),
    Note(String),
}

/// The keys of the relation properties that the schemas of `tags` define.
pub(crate) fn relation_keys(schemas: &[TagSchema], tags: &[String]) -> Vec<String> {
    schemas
        .iter()
        .filter(|s| tags.iter().any(|t| t.eq_ignore_ascii_case(&s.name)))
        .flat_map(|s| &s.properties)
        .filter(|p| p.kind == "relation")
        .map(|p| p.key.clone())
        .collect()
}

/// `text` with the properties `checked` set (a null removes one) and `updated`
/// bumped. The pure step of `update_props`, which a staged change shares.
pub(crate) fn props_text(text: &str, checked: &Map<String, Value>, now: Instant) -> Result<String> {
    let parts = split(text);
    let eol = eol_of(text);
    let prefix = crate::props::set_props(parts.prefix, checked, eol)?;
    let prefix = crate::frontmatter::set_key(&prefix, "updated", Some(&now.rfc3339()), eol);
    still_readable(parts.prefix, &prefix)?;
    Ok(join(&prefix, parts.body, eol))
}

/// `text` with tags `add`ed and `remove`d and `updated` bumped; None when the
/// tags are already so. The pure step of `set_tags`, which a staged change
/// shares.
pub(crate) fn tags_text(
    text: &str,
    add: &[String],
    remove: &[String],
    now: Instant,
) -> Result<Option<String>> {
    let parts = split(text);
    let current = crate::frontmatter::Front::read(parts.prefix)
        .tags
        .map(|t| t.0)
        .unwrap_or_default();
    let tags = adjust_tags(&current, add, remove);
    if tags == current {
        return Ok(None);
    }
    // Frontmatter that does not parse reads as having no tags, so a tag
    // written from that would replace the ones the file holds.
    if !crate::frontmatter::yaml_ok(parts.prefix) {
        return Err(Error::Invalid(
            "This note's frontmatter is not valid YAML, so its tags were left as they are. Fix the frontmatter first"
                .to_owned(),
        ));
    }
    let eol = eol_of(text);
    let list = (!tags.is_empty()).then(|| yaml_list(&tags));
    let prefix = set_key_raw(parts.prefix, "tags", list.as_deref(), eol);
    let prefix = crate::frontmatter::set_key(&prefix, "updated", Some(&now.rfc3339()), eol);
    still_readable(parts.prefix, &prefix)?;
    Ok(Some(join(&prefix, parts.body, eol)))
}

impl Kasten {
    /// Replaces the section under `heading` with `markdown`.
    pub fn replace_section(
        &self,
        actor: &Actor,
        path: &str,
        heading: &str,
        markdown: &str,
        now: Instant,
    ) -> Result<NoteFile> {
        let note = self.apply(actor, "replace_section", false, now.millis, |vault| {
            let current = vault.read(path)?;
            let body =
                crate::sections::replace_section(split(&current.text).body, heading, markdown)?;
            let note = ops::save_body(vault, path, &body, &current.hash, now)?
                .note()
                .clone();
            Ok(Change {
                message: format!(
                    "section: {} § {}",
                    note.meta.title,
                    heading.trim().trim_start_matches('#').trim()
                ),
                paths: vec![path.to_owned()],
                value: note,
            })
        })?;
        Ok(self.remembered(note))
    }

    /// Every tag schema in `tags/`.
    pub fn tag_schemas(&self) -> Result<Vec<TagSchema>> {
        load_schemas(&self.vault)
    }

    /// Sets properties (null removes one), checked against the schemas of
    /// the note's tags. Relations name notes by id, path or title (a title
    /// several notes share must be a path, and templates are never related
    /// to); they are stored as ids, giving a note one if it has none.
    pub fn update_props(
        &self,
        actor: &Actor,
        path: &str,
        props: &Map<String, Value>,
        now: Instant,
    ) -> Result<NoteFile> {
        // A project's status, health, next action and review days have their own checking op.
        if actor.is_agent() {
            super::structure_agent::state_keys_refused(path, props)?;
        }
        let schemas = self.tag_schemas()?;
        // The note a relation names, when not by id.
        let resolve = |item: &str| -> Result<String> {
            let missing = || Error::Invalid(format!("No note called “{item}” to relate to"));
            let path = match self.resolve(item) {
                Ok(path) if !crate::vault::in_templates(&path) => path,
                Err(Error::Invalid(shared)) if shared.starts_with("Several") => {
                    return Err(Error::Invalid(shared));
                }
                _ => return Err(missing()),
            };
            // The note is given an id: an agent may only write where it may.
            if actor.is_agent() {
                self.writable(&path)?;
            }
            Ok(path)
        };
        let note = self.apply(actor, "update_props", false, now.millis, |vault| {
            let current = vault.read(path)?;
            let mut checked = check_props(&schemas, &current.meta.tags, props)?;
            let mut paths = vec![path.to_owned()];
            let relations = relation_keys(&schemas, &current.meta.tags);
            // Every name is found before any note is given an id, so a
            // name refused leaves the vault as it was.
            let mut named = Vec::new();
            for key in relations {
                let Some(Value::Array(items)) = checked.get(&key).cloned() else {
                    continue;
                };
                let mut found = Vec::new();
                for item in items.iter().filter_map(Value::as_str) {
                    found.push(match self.path_of_id(item)? {
                        Some(_) => Related::Id(item.to_owned()),
                        None => Related::Note(resolve(item)?),
                    });
                }
                named.push((key, found));
            }
            // A related note given an id is put back as it was if a later
            // step fails: the op writes other notes, so it must not leave
            // them changed for a property that was refused.
            let mut done = Rollback::default();
            let finished = (|| -> Result<Change<NoteFile>> {
                for (key, found) in named {
                    let mut ids = Vec::new();
                    for related in found {
                        let id = match related {
                            Related::Id(id) => id,
                            Related::Note(found) => {
                                let file = vault.path_of(&found)?;
                                let before = std::fs::read(&file)?;
                                let id = ensure_id(vault, &found, now)?;
                                if std::fs::read(&file).ok().as_deref() != Some(before.as_slice()) {
                                    done.replaced(&file, before);
                                }
                                paths.push(found);
                                id
                            }
                        };
                        ids.push(Value::String(id));
                    }
                    checked.insert(key, Value::Array(ids));
                }
                let current = vault.read(path)?;
                let text = props_text(&current.text, &checked, now)?;
                write_atomic(&vault.path_of(path)?, text.as_bytes())?;
                let note = vault.read(path)?;
                paths.sort();
                paths.dedup();
                Ok(Change {
                    message: format!("props: {}", note.meta.title),
                    paths,
                    value: note,
                })
            })();
            if finished.is_err() {
                done.put_back();
            }
            finished
        })?;
        Ok(self.remembered(note))
    }

    /// Adds and removes tags.
    pub fn set_tags(
        &self,
        actor: &Actor,
        path: &str,
        add: &[String],
        remove: &[String],
        now: Instant,
    ) -> Result<NoteFile> {
        let note = self.apply(actor, "tags", false, now.millis, |vault| {
            let current = vault.read(path)?;
            let Some(text) = tags_text(&current.text, add, remove, now)? else {
                return Ok(Change {
                    message: String::new(),
                    paths: vec![],
                    value: current,
                });
            };
            write_atomic(&vault.path_of(path)?, text.as_bytes())?;
            let note = vault.read(path)?;
            Ok(Change {
                message: format!("tags: {}", note.meta.title),
                paths: vec![path.to_owned()],
                value: note,
            })
        })?;
        Ok(self.remembered(note))
    }

    /// Adds Markdown to a journal day of the vault or of `project` (made
    /// from the template if new), at the end or under `heading`.
    pub fn journal_append(
        &self,
        actor: &Actor,
        project: Option<&str>,
        date: &str,
        markdown: &str,
        heading: Option<&str>,
        now: Instant,
    ) -> Result<NoteFile> {
        let day = self.journal(actor, project, date, now)?;
        self.append(actor, &day.meta.path, markdown, heading, now)
    }

    /// Writes `tags/<tag>.yaml` from a schema given as JSON.
    pub fn write_tag_schema(
        &self,
        actor: &Actor,
        tag: &str,
        schema: &Value,
        now: Instant,
    ) -> Result<String> {
        if !tag.chars().any(char::is_alphanumeric) {
            return Err(Error::Invalid(format!("Not a tag name: “{tag}”")));
        }
        let slug = crate::slug::slugify(tag);
        let yaml = schema_yaml(tag.trim().trim_start_matches('#'), schema)?;
        let path = format!("tags/{slug}.yaml");
        self.apply(actor, "update_tag_schema", false, now.millis, |vault| {
            let file = vault.file_of(&path, &[".yaml"])?;
            if let Some(dir) = file.parent() {
                std::fs::create_dir_all(dir)?;
            }
            write_atomic(&file, yaml.as_bytes())?;
            Ok(Change {
                message: format!("schema: {tag}"),
                paths: vec![path.clone()],
                value: path.clone(),
            })
        })
    }
}
