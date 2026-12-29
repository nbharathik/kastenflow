//! The settings a smart page declares in `smart.yaml` and a person changes
//! without touching the code: what may be declared, what each type takes, and
//! the values, which live in the page's folder in `data/settings.json`. The
//! manifest is never rewritten for a value.

use std::collections::HashSet;
use std::fs;

use serde::Serialize;
use serde_json::{Map, Value, json};

use super::files::{dir_for, read_manifest};
use super::manifest::good_name;
use super::ops::{Written, write_file};
use super::{MAX_FILE_BYTES, SmartManifest, hash_bytes};
use crate::atomic::read_if_there;
use crate::error::{Error, Result};
use crate::vault::Vault;

/// Where a page's values are kept, inside its folder.
pub const SETTINGS_FILE: &str = "data/settings.json";
/// The most settings one page may declare.
pub const MAX_SETTINGS: usize = 12;
/// The colours a `color` setting takes: names of the kit's own, so a page
/// stays readable in light and dark.
pub const SETTING_COLORS: [&str; 8] = [
    "accent", "blue", "green", "amber", "red", "purple", "teal", "grey",
];
/// The longest text a setting holds, in characters.
const MAX_TEXT: usize = 1000;
/// The most options a choice offers.
const MAX_OPTIONS: usize = 50;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SettingType {
    Text,
    Number,
    Color,
    Tag,
    Choice,
    Toggle,
    Date,
}

impl SettingType {
    fn named(name: &str) -> Option<Self> {
        Some(match name {
            "text" => Self::Text,
            "number" => Self::Number,
            "color" => Self::Color,
            "tag" => Self::Tag,
            "choice" => Self::Choice,
            "toggle" => Self::Toggle,
            "date" => Self::Date,
            _ => return None,
        })
    }
}

/// One setting as the page declares it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartSetting {
    pub key: String,
    /// What the person reads beside the field; the key when none is given.
    pub label: String,
    #[serde(rename = "type")]
    pub kind: SettingType,
    /// What a choice offers; empty for every other type.
    pub options: Vec<String>,
    /// The least and the most a number may be.
    pub min: Option<f64>,
    pub max: Option<f64>,
    /// What holds until a person sets it, always a value the type takes.
    pub default: Value,
}

/// A setting with the value that holds now: the person's, or the default.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PageSetting {
    #[serde(flatten)]
    pub setting: SmartSetting,
    pub value: Value,
}

/// A plain value as text: YAML reads `7` or `yes` as something else.
fn as_text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        Value::Bool(on) => Some(on.to_string()),
        _ => None,
    }
}

impl SmartSetting {
    /// `value` as this setting keeps it; the words say why it is not one.
    pub fn check(&self, value: &Value) -> std::result::Result<Value, String> {
        let label = &self.label;
        let text = value.as_str();
        match self.kind {
            SettingType::Text => match text {
                Some(text) if text.chars().count() <= MAX_TEXT => Ok(json!(text)),
                Some(_) => Err(format!(
                    "“{label}” may be at most {MAX_TEXT} characters long."
                )),
                None => Err(format!("“{label}” takes text.")),
            },
            SettingType::Number => {
                let Some(number) = value.as_f64() else {
                    return Err(format!("“{label}” takes a number."));
                };
                match (self.min, self.max) {
                    (Some(min), _) if number < min => {
                        Err(format!("“{label}” must be {min} or more."))
                    }
                    (_, Some(max)) if number > max => {
                        Err(format!("“{label}” must be {max} or less."))
                    }
                    _ => Ok(value.clone()),
                }
            }
            SettingType::Color => match text {
                Some(name) if SETTING_COLORS.contains(&name) => Ok(json!(name)),
                _ => Err(format!(
                    "“{label}” takes one of these colours: {}.",
                    SETTING_COLORS.join(", ")
                )),
            },
            SettingType::Tag => {
                let tag = text.map(|text| text.trim().trim_start_matches('#'));
                match tag {
                    Some(tag)
                        if tag.len() <= 64
                            && !tag
                                .chars()
                                .any(|c| c.is_whitespace() || c.is_control() || c == '#') =>
                    {
                        Ok(json!(tag))
                    }
                    _ => Err(format!("“{label}” takes one tag, without spaces.")),
                }
            }
            SettingType::Choice => match text {
                Some(text) if self.options.iter().any(|option| option == text) => Ok(json!(text)),
                _ => Err(format!(
                    "“{label}” takes one of these: {}.",
                    self.options.join(", ")
                )),
            },
            SettingType::Toggle => match value {
                Value::Bool(on) => Ok(json!(on)),
                _ => Err(format!("“{label}” is either on or off.")),
            },
            SettingType::Date => match text {
                Some(day) if day.is_empty() || crate::dates::is_real_day(day) => Ok(json!(day)),
                _ => Err(format!("“{label}” takes a day, written 2026-10-31.")),
            },
        }
    }

    /// What the setting is when neither the person nor the page says.
    fn empty_value(&self) -> Value {
        match self.kind {
            SettingType::Text | SettingType::Tag | SettingType::Date => json!(""),
            SettingType::Number => match (self.min, self.max) {
                (Some(min), _) if min > 0.0 => json!(min),
                (_, Some(max)) if max < 0.0 => json!(max),
                _ => json!(0),
            },
            SettingType::Color => json!(SETTING_COLORS[0]),
            SettingType::Choice => json!(self.options.first().cloned().unwrap_or_default()),
            SettingType::Toggle => json!(false),
        }
    }

    /// The value that holds: the one kept, when the type still takes it.
    pub fn effective(&self, kept: Option<&Value>) -> Value {
        kept.and_then(|value| self.check(value).ok())
            .unwrap_or_else(|| self.default.clone())
    }
}

/// Reads one entry of the list: the setting (none for a type this version
/// does not know, which is kept in the file and not offered), and what is
/// wrong with it. A wrong entry that can still be offered is.
fn read_entry(entry: &Value, problems: &mut Vec<String>) -> Option<SmartSetting> {
    let Some(entry) = entry.as_object() else {
        problems.push("Each setting needs a key, a label and a type.".to_owned());
        return None;
    };
    let key = entry.get("key").and_then(as_text).unwrap_or_default();
    // `__proto__` would not be a plain key of the object the page reads.
    if !good_name(&key) || key == "__proto__" {
        problems.push(format!(
            "Setting key \"{}\" may only use letters, digits, - and _.",
            key.escape_debug()
        ));
        return None;
    }
    let Some(name) = entry.get("type").and_then(Value::as_str) else {
        problems.push(format!("Setting \"{key}\" needs a type."));
        return None;
    };
    let kind = SettingType::named(name)?;
    let label = entry
        .get("label")
        .and_then(as_text)
        .filter(|label| !label.trim().is_empty());
    if label.is_none() {
        problems.push(format!("Setting \"{key}\" needs a label."));
    }
    let number = |name: &str| entry.get(name).and_then(Value::as_f64);
    let mut setting = SmartSetting {
        label: label.unwrap_or_else(|| key.clone()),
        kind,
        options: Vec::new(),
        min: number("min").filter(|_| kind == SettingType::Number),
        max: number("max").filter(|_| kind == SettingType::Number),
        default: Value::Null,
        key,
    };
    let key = &setting.key;
    if kind == SettingType::Choice {
        let options: Vec<String> = entry
            .get("options")
            .and_then(Value::as_array)
            .map(|list| list.iter().filter_map(as_text).collect())
            .unwrap_or_default();
        if options.is_empty() || options.len() > MAX_OPTIONS {
            problems.push(format!(
                "Setting \"{key}\" needs 1 to {MAX_OPTIONS} options."
            ));
            return None;
        }
        setting.options = options;
    }
    if let (Some(min), Some(max)) = (setting.min, setting.max)
        && min > max
    {
        problems.push(format!(
            "Setting \"{key}\" has a least value above its most."
        ));
        setting.max = None;
    }
    setting.default = setting.empty_value();
    if let Some(given) = entry.get("default").filter(|value| !value.is_null()) {
        // `default: 7` for a text or a choice is the text “7”.
        let given = match kind {
            SettingType::Text | SettingType::Tag | SettingType::Choice => {
                as_text(given).map_or_else(|| given.clone(), Value::String)
            }
            _ => given.clone(),
        };
        match setting.check(&given) {
            Ok(value) => setting.default = value,
            Err(why) => {
                problems.push(format!(
                    "Setting \"{}\" has a default it can't take: {why}",
                    setting.key
                ));
            }
        }
    }
    Some(setting)
}

/// The settings a manifest's `settings` list declares, in its order, and what
/// is wrong with the list.
pub(super) fn read_list(list: Option<&Value>) -> (Vec<SmartSetting>, Vec<String>) {
    let mut problems = Vec::new();
    let entries = match list {
        None | Some(Value::Null) => return (Vec::new(), problems),
        Some(Value::Array(entries)) => entries,
        Some(_) => {
            problems.push("Settings must be a list, each with a key, a label and a type.".into());
            return (Vec::new(), problems);
        }
    };
    if entries.len() > MAX_SETTINGS {
        problems.push(format!("A page may have at most {MAX_SETTINGS} settings."));
    }
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for entry in entries.iter().take(MAX_SETTINGS) {
        let Some(setting) = read_entry(entry, &mut problems) else {
            continue;
        };
        if seen.insert(setting.key.clone()) {
            out.push(setting);
        } else {
            problems.push(format!("Setting \"{}\" is there twice.", setting.key));
        }
    }
    (out, problems)
}

/// The values kept for a page, and the hash of the file they were read from
/// (`""` when there is none yet). A file that does not read is an error, so
/// nobody takes it for an empty one and writes over it.
fn read_values(vault: &Vault, page: &str) -> Result<(Map<String, Value>, String)> {
    let dir = dir_for(vault, page)?;
    let file = vault.tracked_file(&format!("{dir}/{SETTINGS_FILE}"))?;
    if fs::metadata(&file).is_ok_and(|meta| meta.len() > MAX_FILE_BYTES) {
        return Err(Error::Invalid(format!("{SETTINGS_FILE} is too large")));
    }
    let Some(bytes) = read_if_there(&file)? else {
        return Ok((Map::new(), String::new()));
    };
    let hash = hash_bytes(&bytes);
    let text = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes);
    if text.trim_ascii().is_empty() {
        return Ok((Map::new(), hash));
    }
    match serde_json::from_slice::<Value>(text) {
        Ok(Value::Object(values)) => Ok((values, hash)),
        _ => Err(Error::Invalid(format!(
            "The page's settings file ({SETTINGS_FILE}) can't be read, so it was left as it is. Mend it in the page's code, or take it out to start again"
        ))),
    }
}

/// The settings `manifest` declares with the values that hold now. A settings
/// file that does not read leaves every setting at its default.
pub(crate) fn page_settings(
    vault: &Vault,
    page: &str,
    manifest: &SmartManifest,
) -> Vec<PageSetting> {
    let declared = manifest.settings_list();
    if declared.is_empty() {
        return Vec::new();
    }
    let values = read_values(vault, page).map_or_else(|_| Map::new(), |(values, _)| values);
    declared
        .into_iter()
        .map(|setting| PageSetting {
            value: setting.effective(values.get(&setting.key)),
            setting,
        })
        .collect()
}

/// What is wrong with the file the values are kept in, for a page that
/// declares settings.
pub(super) fn values_problem(
    vault: &Vault,
    page: &str,
    manifest: &SmartManifest,
) -> Option<String> {
    if manifest.settings_list().is_empty() {
        return None;
    }
    read_values(vault, page).err().map(|err| err.to_string())
}

/// Keeps `value` for the setting `key` of the page, or with none goes back to
/// the default. Every other key of the file stays, those no setting declares
/// too. Nothing is written when the value is one the setting does not take, or
/// when the file there does not read.
pub(crate) fn set_value(
    vault: &Vault,
    page: &str,
    key: &str,
    value: Option<&Value>,
) -> Result<Written> {
    let declared = read_manifest(vault, page)?
        .map(|manifest| manifest.settings_list())
        .unwrap_or_default();
    let setting = declared
        .iter()
        .find(|setting| setting.key == key)
        .ok_or_else(|| {
            Error::Invalid(format!(
                "This page has no setting called “{}”",
                key.escape_debug()
            ))
        })?;
    let (mut values, hash) = read_values(vault, page)?;
    let same = match value.filter(|value| !value.is_null()) {
        Some(value) => {
            let value = setting.check(value).map_err(Error::Invalid)?;
            let same = values.get(key) == Some(&value);
            values.insert(key.to_owned(), value);
            same
        }
        // `shift_remove` keeps the order of the keys that stay.
        None => values.shift_remove(key).is_none(),
    };
    if same {
        // The file is left alone, down to how it is laid out.
        let dir = dir_for(vault, page)?;
        return Ok(Written {
            path: format!("{dir}/{SETTINGS_FILE}"),
            rel: SETTINGS_FILE.to_owned(),
            hash,
            created: false,
            changed: false,
        });
    }
    let mut text = serde_json::to_string_pretty(&values)
        .map_err(|err| Error::Invalid(format!("{SETTINGS_FILE} can't be written: {err}")))?;
    text.push('\n');
    write_file(vault, page, SETTINGS_FILE, text.as_bytes(), Some(&hash))
}
