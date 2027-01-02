//! Which folder under `projects/` a project's name means. Every op that puts
//! something in a project asks here, so that a name with a slip in it is
//! refused with the names that come close, and never makes a folder of its
//! own that no project page belongs to.

use crate::error::{Error, Result};
use crate::frontmatter::{Front, split};
use crate::slug::slugify;
use crate::vault::Vault;

/// How many names that come close are told.
const MOST_TOLD: usize = 3;

/// The folder a project's name means: the name as the person or agent writes
/// it (`Photo Organiser`, `photo-organiser`) as a folder name under
/// `projects/`. Refuses what is not one name: nothing, a path, a way up
/// (`../x`, `a/b`), a hidden name, control characters, or no letters.
pub(crate) fn project_folder(project: &str) -> Result<String> {
    let name = project.trim();
    let bad = name.is_empty()
        || name.starts_with('.')
        || name.contains(['/', '\\', ':'])
        || name.contains("..")
        || name.chars().any(char::is_control)
        || !name.chars().any(char::is_alphanumeric);
    if bad {
        return Err(Error::Invalid(format!("Not a project folder: {project}")));
    }
    Ok(slugify(name))
}

/// The folder of the project `name` means, when the vault has it: a folder
/// under `projects/` with a `_project.md`. A folder someone named by hand
/// (`Photo Organiser`) is found as it is spelled on disk.
pub(crate) fn project_folder_in(vault: &Vault, name: &str) -> Result<String> {
    let slug = project_folder(name)?;
    let folders = folders(vault);
    let spelled = |wanted: &str| folders.iter().find(|f| *f == wanted);
    if let Some(folder) = spelled(name.trim()).or_else(|| spelled(&slug)) {
        return Ok(folder.clone());
    }
    let mut same = folders.iter().filter(|f| slugify(f) == slug);
    if let (Some(folder), None) = (same.next(), same.next()) {
        return Ok(folder.clone());
    }
    let name = name.trim();
    let near = near(vault, &folders, &slug);
    Err(Error::Invalid(if near.is_empty() {
        format!("No project called {name}")
    } else {
        format!("No project called {name}. Close to it: {}", near.join(", "))
    }))
}

/// The folder a new project called `title` gets: the first name that is free.
/// It never goes into a folder that is there, a project's or not.
pub(crate) fn free_folder(vault: &Vault, title: &str) -> String {
    let projects = vault.root().join("projects");
    let base = slugify(title);
    let mut folder = base.clone();
    let mut n = 2;
    while std::fs::symlink_metadata(projects.join(&folder)).is_ok() {
        folder = format!("{base}-{n}");
        n += 1;
    }
    folder
}

/// The folders under `projects/` that are projects.
fn folders(vault: &Vault) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(vault.root().join("projects")) else {
        return Vec::new();
    };
    let mut out: Vec<String> = entries
        .flatten()
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|folder| vault.exists(&page_of(folder)))
        .collect();
    out.sort();
    out
}

fn page_of(folder: &str) -> String {
    format!("projects/{folder}/_project.md")
}

/// The projects whose folder or title comes close to `slug`, nearest first,
/// as they are told: the folder, and the title where it says more.
fn near(vault: &Vault, folders: &[String], slug: &str) -> Vec<String> {
    let mut found: Vec<(usize, String)> = folders
        .iter()
        .filter_map(|folder| {
            let title = vault
                .read(&page_of(folder))
                .ok()
                .and_then(|page| Front::text(&Front::read(split(&page.text).prefix).title));
            let by_title = title.as_deref().map(slugify);
            let far = [Some(slugify(folder)), by_title.clone()]
                .into_iter()
                .flatten()
                .filter_map(|other| how_far(slug, &other))
                .min()?;
            let told = match title {
                Some(title) if by_title.as_deref() != Some(folder) => {
                    format!("{folder} (“{title}”)")
                }
                _ => folder.clone(),
            };
            Some((far, told))
        })
        .collect();
    found.sort();
    found.truncate(MOST_TOLD);
    found.into_iter().map(|(_, told)| told).collect()
}

/// How far two names lie apart; None when they are not alike. One that holds
/// the other counts as near, and so do a few wrong letters in a long name.
fn how_far(a: &str, b: &str) -> Option<usize> {
    let (short, long) = if a.len() < b.len() { (a, b) } else { (b, a) };
    let letters = short.chars().count();
    if letters >= 3 && long.contains(short) {
        return Some(usize::from(a != b));
    }
    let far = crate::widget::distance(a, b);
    (far <= (letters / 3).min(3)).then_some(far)
}
