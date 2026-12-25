//! What makes two versions of a file the same animation: what somebody wrote
//! in it, apart from the picture and the steps, which come from running it.

use serde_json::Value;
use slides_assets::sha256_hex;

use super::format::{Animation, read};
use crate::error::Result;

/// The settings that a run of the program fills in.
const FROM_A_RUN: [&str; 2] = ["still", "steps"];

fn written(file: &Animation, besides: &[&str]) -> String {
    let settings: std::collections::BTreeMap<&String, &Value> = file
        .settings
        .iter()
        .filter(|(key, _)| !FROM_A_RUN.contains(&key.as_str()) && !besides.contains(&key.as_str()))
        .collect();
    let settings = serde_json::to_string(&settings).unwrap_or_default();
    sha256_hex(format!("{settings}\n{}", file.code).as_bytes())
}

/// A short name for what is written in an animation: its code and settings.
/// A new still or new steps leave it as it is, so an agent that read the
/// file before the app drew it can still change it.
pub fn version(text: &str) -> Result<String> {
    Ok(written(&read(text)?, &[])[..16].to_owned())
}

/// What a program is known by: its text, wherever the file lies.
pub fn code_hash(code: &str) -> String {
    sha256_hex(code.as_bytes())
}

/// Whether `after` is `before` with nothing but its first drawing added: the
/// still, the steps, and the words the program says about itself where there
/// were none.
pub fn only_drawn(before: &str, after: &str) -> bool {
    let (Ok(before), Ok(after)) = (read(before), read(after)) else {
        return false;
    };
    let filled: &[&str] = match before.description() {
        None => &["description"],
        Some(_) => &[],
    };
    !before.is_drawn() && written(&before, filled) == written(&after, filled)
}
