//! The settings a page declares against the code that uses them and the values
//! kept for them. What is wrong with the list itself is the manifest's own
//! check; this finds a name in the code that no setting has, a type this version
//! does not know, and values that no longer fit.

use std::collections::BTreeSet;

use kasten_core::Kasten;
use kasten_core::smart::{MANIFEST_FILE, SETTINGS_FILE, SmartManifest};
use serde_json::{Map, Value};

use super::{Finding, Lines};

/// How code names a setting: the text that stands before the name.
const USES: [&str; 5] = [
    "data-setting=\"",
    "data-setting='",
    "kasten.setting(\"",
    "kasten.setting('",
    "--setting-",
];

/// The names of settings that a file uses, each with the place it stands.
fn used(text: &str) -> Vec<(usize, &str)> {
    let mut out = Vec::new();
    for before in USES {
        for (at, _) in text.match_indices(before).take(super::PER_FILE) {
            let name = &text[at + before.len()..];
            let end = name
                .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '-'))
                .unwrap_or(name.len());
            if end > 0 {
                out.push((at, &name[..end]));
            }
        }
    }
    out
}

/// What is wrong between the code of one file and the settings declared.
pub(super) fn in_file(file: &str, text: &str, manifest: &SmartManifest) -> Vec<Finding> {
    let declared: Vec<String> = manifest
        .settings_list()
        .into_iter()
        .map(|s| s.key)
        .collect();
    let lines = Lines::new(text);
    let mut told = BTreeSet::new();
    used(text)
        .into_iter()
        .filter(|(_, name)| !declared.iter().any(|key| key == name))
        .filter(|(_, name)| told.insert(*name))
        .map(|(at, name)| {
            Finding::new(
                "warning",
                file,
                Some(lines.of(at)),
                format!(
                    "It uses the setting “{name}”, which smart.yaml does not declare, so it is always empty. Add it to settings, or take it out. {}",
                    if declared.is_empty() {
                        "No settings are declared".to_owned()
                    } else {
                        format!("Declared: {}", declared.join(", "))
                    }
                ),
            )
        })
        .collect()
}

/// What is wrong with the values kept, for the settings the page declares.
pub(super) fn values(k: &Kasten, page: &str, manifest: &SmartManifest) -> Vec<Finding> {
    let Ok(file) = k.smart_file(page, SETTINGS_FILE) else {
        return Vec::new();
    };
    let settings = manifest.settings_list();
    let kept: Option<Map<String, Value>> = file
        .text()
        .map(|text| text.trim_start_matches('\u{feff}'))
        .and_then(|text| {
            if text.trim().is_empty() {
                Some(Map::new())
            } else {
                serde_json::from_str(text).ok()
            }
        });
    let Some(kept) = kept else {
        return vec![Finding::new(
            "error",
            SETTINGS_FILE,
            None,
            "The file with the user's values is not a JSON object, so every setting shows its default and none can be changed. Mend it with smart_write_file: {\"key\": value}".to_owned(),
        )];
    };
    settings
        .iter()
        .filter_map(|setting| {
            let why = setting.check(kept.get(&setting.key)?).err()?;
            Some(Finding::new(
                "warning",
                SETTINGS_FILE,
                None,
                format!(
                    "The value kept for “{}” no longer fits, so its default shows: {why}",
                    setting.key
                ),
            ))
        })
        .collect()
}

/// Settings of a kind this version does not know: they are kept and not shown.
pub(super) fn unknown_kinds(manifest: &SmartManifest) -> Vec<Finding> {
    let declared = manifest.settings_list();
    let Some(Value::Array(entries)) = &manifest.settings else {
        return Vec::new();
    };
    const KINDS: [&str; 7] = ["text", "number", "color", "tag", "choice", "toggle", "date"];
    entries
        .iter()
        .take(kasten_core::smart::MAX_SETTINGS)
        .filter_map(|entry| Some((entry["key"].as_str()?, entry["type"].as_str()?)))
        .filter(|(key, kind)| !KINDS.contains(kind) && !declared.iter().any(|s| s.key == *key))
        .map(|(key, kind)| {
            Finding::new(
                "warning",
                MANIFEST_FILE,
                None,
                format!(
                    "The setting “{key}” has the type “{kind}”, which is not one of: {}. The user does not see it",
                    KINDS.join(", ")
                ),
            )
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_setting_is_found_by_every_way_code_names_it() {
        let text = "<h1 data-setting=\"title\"></h1> kasten.setting('goal', 3); var(--setting-color) data-setting=\"\"";
        let names: Vec<&str> = used(text).into_iter().map(|(_, name)| name).collect();
        assert_eq!(names, ["title", "goal", "color"]);
    }
}
