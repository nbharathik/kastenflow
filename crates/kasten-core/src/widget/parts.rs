//! The table of every part and setting (`parts.json`), read once. The app's
//! window reads the same file, so the two cannot disagree.

use std::collections::BTreeMap;
use std::sync::OnceLock;

use serde::Deserialize;

/// The table as it is written, for a caller that hands it on.
pub const PARTS_JSON: &str = include_str!("parts.json");

/// The most a widget may hold.
#[derive(Debug, Clone, Copy, Default, Deserialize)]
pub struct Limits {
    pub bytes: usize,
    pub parts: usize,
    pub depth: usize,
    pub rows: usize,
}

/// What a value is, which says how it is checked.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Shape {
    Text,
    Number,
    Choice,
    YesNo,
    Moment,
    Duration,
    Zone,
    Cells,
    Days,
    Numbers,
    Where,
    Option,
    Name,
    Formula,
    Calc,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SettingInfo {
    #[serde(rename = "type")]
    pub shape: Shape,
    pub about: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub default: Option<String>,
    #[serde(default)]
    pub min: Option<f64>,
    #[serde(default)]
    pub max: Option<f64>,
    /// It may stand on several lines.
    #[serde(default)]
    pub repeat: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PartInfo {
    pub level: String,
    pub about: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub example: Option<String>,
    #[serde(default)]
    pub children: Vec<String>,
    #[serde(default)]
    pub settings: BTreeMap<String, SettingInfo>,
}

impl PartInfo {
    /// Whether it may hold parts.
    pub fn holds_parts(&self) -> bool {
        !self.children.is_empty()
    }

    /// Whether sums can call it by a name.
    pub fn has_name(&self) -> bool {
        self.settings.contains_key("name")
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Table {
    pub limits: Limits,
    pub parts: BTreeMap<String, PartInfo>,
}

/// The table. A test reads the file, so it is never the empty one.
pub fn table() -> &'static Table {
    static TABLE: OnceLock<Table> = OnceLock::new();
    TABLE.get_or_init(|| serde_json::from_str(PARTS_JSON).unwrap_or_default())
}

/// What the table says of a kind, in small letters.
pub fn info(kind: &str) -> Option<&'static PartInfo> {
    table().parts.get(kind)
}

/// How many letters lie between two words.
pub(crate) fn distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.chars().enumerate() {
        let mut corner = row[0];
        row[0] = i + 1;
        for (j, y) in b.iter().enumerate() {
            let swap = corner + usize::from(x != *y);
            corner = row[j + 1];
            row[j + 1] = swap.min(corner + 1).min(row[j] + 1);
        }
    }
    row[b.len()]
}

/// The one of `names` that `word` was most likely meant to be.
pub(super) fn nearest<'a>(word: &str, names: impl Iterator<Item = &'a str>) -> Option<&'a str> {
    let long = word.chars().count();
    // Longer words than any name are not compared, however long they are.
    if long == 0 || long > 40 {
        return None;
    }
    names
        .map(|name| {
            let start = word.len() > 2 && (name.starts_with(word) || word.starts_with(name));
            (if start { 1 } else { distance(word, name) }, name)
        })
        .filter(|(far, _)| *far <= 1 + long / 4)
        .min_by_key(|(far, _)| *far)
        .map(|(_, name)| name)
}
