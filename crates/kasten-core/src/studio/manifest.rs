//! `app/manifest.json`: what a Studio's page may read and do. The page is code a model wrote, so
//! the app lets it see only what is listed here: notes by project folder, vault folder or tag
//! (`reads`), where it may make notes (`createNotesIn`), whether it keeps data of its own (`data`).
//! A page that lists nothing reads nothing. `allows` is the one question every read of the bridge
//! asks. Keys this version does not know are ignored when it is read; lint reports them.

use serde::{Deserialize, Serialize};

use super::BRIDGE_VERSION;
use super::paths::app_name_ok;
use crate::error::{Error, Result};

/// The most grants a manifest may list.
const MAX_GRANTS: usize = 50;
/// The most mini apps a manifest may list.
const MAX_APPS: usize = 30;

fn one() -> u32 {
    1
}

/// One thing a page may read: exactly one of a project folder, a vault folder or a tag.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Grant {
    /// The notes of a vault folder and the folders in it, such as `inbox` or `library/papers`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    /// The notes that carry a tag.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tag: Option<String>,
    /// The notes of a project, by its folder name under `projects/`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
}

/// A mini app of the Studio, listed on its home.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct MiniApp {
    pub name: String,
    /// Its folder, `apps/<name>`.
    pub dir: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioManifest {
    #[serde(default)]
    pub name: String,
    /// The manifest format.
    #[serde(default = "one")]
    pub version: u32,
    /// The bridge version the page was written for.
    #[serde(default = "one")]
    pub bridge: u32,
    #[serde(default)]
    pub reads: Vec<Grant>,
    /// Project folders (or `inbox`) where the page may make notes.
    #[serde(default)]
    pub create_notes_in: Vec<String>,
    /// Whether the page keeps data of its own.
    #[serde(default)]
    pub data: bool,
    #[serde(default)]
    pub apps: Vec<MiniApp>,
}

impl Default for StudioManifest {
    fn default() -> Self {
        StudioManifest {
            name: String::new(),
            version: 1,
            bridge: BRIDGE_VERSION,
            reads: Vec::new(),
            create_notes_in: Vec::new(),
            data: false,
            apps: Vec::new(),
        }
    }
}

/// A folder of the vault, written as a path: no way out, no hidden part.
fn folder_ok(folder: &str) -> bool {
    !folder.is_empty()
        && folder.len() <= 200
        && !folder.starts_with('/')
        && !folder.ends_with('/')
        && !folder.contains(['\\', ':', '\0'])
        && !folder.chars().any(char::is_control)
        && folder
            .split('/')
            .all(|part| !part.is_empty() && !part.starts_with('.'))
}

fn tag_of(tag: &str) -> &str {
    tag.trim().trim_start_matches('#')
}

fn tag_ok(tag: &str) -> bool {
    let tag = tag_of(tag);
    !tag.is_empty() && tag.len() <= 64 && !tag.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// A note a page is ever shown: a Markdown note in the open part of the vault, not a template and not
/// inside a smart page's code folder.
fn readable(path: &str) -> bool {
    crate::note_name::is_note(path)
        && !path.split('/').any(|part| part.starts_with('.'))
        && !path.starts_with("templates/")
        && !crate::companions::in_folder(path)
}

impl Grant {
    fn set(&self) -> usize {
        [&self.folder, &self.tag, &self.project]
            .iter()
            .filter(|value| value.is_some())
            .count()
    }

    /// Whether this grant covers the note.
    fn covers(&self, path: &str, tags: &[String], project: Option<&str>) -> bool {
        if self.set() != 1 {
            return false;
        }
        if let Some(folder) = &self.folder {
            let folder = folder.trim().trim_end_matches('/');
            return folder_ok(folder) && path.starts_with(&format!("{folder}/"));
        }
        if let Some(tag) = &self.tag {
            return tag_ok(tag) && tags.iter().any(|t| t.eq_ignore_ascii_case(tag_of(tag)));
        }
        if let Some(wanted) = &self.project {
            return project == Some(wanted.trim());
        }
        false
    }
}

impl StudioManifest {
    /// A manifest read from text; the words say what is wrong when it does not read.
    pub fn parse(text: &str) -> Result<StudioManifest> {
        serde_json::from_str(text)
            .map_err(|err| Error::Invalid(format!("manifest.json can't be read: {err}")))
    }

    /// The manifest as the text of `manifest.json`.
    pub fn to_text(&self) -> Result<String> {
        let mut text = serde_json::to_string_pretty(self)
            .map_err(|err| Error::Invalid(format!("manifest.json can't be written: {err}")))?;
        text.push('\n');
        Ok(text)
    }

    /// `parse`, then every check of `validate`.
    pub fn check(text: &str) -> Result<StudioManifest> {
        let manifest = Self::parse(text)?;
        let problems = manifest.validate();
        if problems.is_empty() {
            Ok(manifest)
        } else {
            Err(Error::Invalid(format!(
                "manifest.json has a problem: {}",
                problems.join(" ")
            )))
        }
    }

    /// What is wrong with the manifest, one plain sentence each; empty when it is fine.
    pub fn validate(&self) -> Vec<String> {
        let mut problems = Vec::new();
        if self.name.trim().is_empty() || self.name.chars().count() > 80 {
            problems.push("The manifest needs a name of up to 80 characters.".to_owned());
        }
        if self.version != 1 {
            problems.push(format!(
                "Manifest version {} is not supported (use 1).",
                self.version
            ));
        }
        if self.bridge != BRIDGE_VERSION {
            problems.push(format!(
                "This app speaks bridge {BRIDGE_VERSION}, not {}.",
                self.bridge
            ));
        }
        if self.reads.len() > MAX_GRANTS {
            problems.push(format!("A manifest may list at most {MAX_GRANTS} reads."));
        }
        for (i, grant) in self.reads.iter().enumerate() {
            let n = i + 1;
            if grant.set() != 1 {
                problems.push(format!(
                    "Read {n} must name exactly one of project, folder or tag."
                ));
            } else if grant
                .folder
                .as_deref()
                .is_some_and(|f| !folder_ok(f.trim().trim_end_matches('/')))
            {
                problems.push(format!(
                    "Read {n}: a folder is a path inside the vault, with no hidden part."
                ));
            } else if grant.tag.as_deref().is_some_and(|t| !tag_ok(t)) {
                problems.push(format!("Read {n}: a tag is one word, up to 64 characters."));
            } else if grant
                .project
                .as_deref()
                .is_some_and(|p| !super::is_folder_name(p.trim()))
            {
                problems.push(format!(
                    "Read {n}: a project is its folder name under projects/."
                ));
            }
        }
        if self.create_notes_in.len() > 20 {
            problems.push("createNotesIn may list at most 20 places.".to_owned());
        }
        for place in &self.create_notes_in {
            if place != "inbox" && !super::is_folder_name(place) {
                problems.push(format!(
                    "createNotesIn: “{place}” is neither inbox nor a project's folder name."
                ));
            }
        }
        if self.apps.len() > MAX_APPS {
            problems.push(format!("A manifest may list at most {MAX_APPS} apps."));
        }
        let mut seen: Vec<&str> = Vec::new();
        for app in &self.apps {
            if !app_name_ok(&app.name) {
                problems.push(format!(
                    "App “{}”: a name is 1 to 48 lower-case letters, digits or -.",
                    app.name
                ));
            } else if seen.contains(&app.name.as_str()) {
                problems.push(format!("App “{}” is listed twice.", app.name));
            } else if app.dir != format!("apps/{}", app.name) {
                problems.push(format!("App “{}”: its dir is apps/{}.", app.name, app.name));
            }
            seen.push(&app.name);
        }
        problems
    }

    /// Whether the page may read the note at `path`, with these tags, in this project (the folder
    /// name under `projects/`, none outside one). It may when a grant covers it and it is a note a
    /// page may ever see. This is the only question the bridge's reads ask.
    pub fn allows(&self, path: &str, tags: &[String], project: Option<&str>) -> bool {
        readable(path)
            && self
                .reads
                .iter()
                .any(|grant| grant.covers(path, tags, project))
    }

    /// Whether the page may make a note in `project` (none: the inbox).
    pub fn may_create_in(&self, project: Option<&str>) -> bool {
        let place = project.unwrap_or("inbox");
        self.create_notes_in.iter().any(|p| p == place)
    }
}
