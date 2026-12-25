//! Changes of a tag that reach every note carrying it: its properties and
//! options renamed or given another type, and the tag itself renamed or made
//! one with another. Each has a plan that writes nothing.

use kasten_core::tag_props::{PropertyChange, PropertyReport};
use kasten_core::{Instant, TagRename};
use tauri::State;

use super::notes::{HUMAN, OpenVault};

#[tauri::command(async)]
pub fn plan_tag_properties(
    state: State<'_, OpenVault>,
    tag: String,
    change: PropertyChange,
) -> Result<PropertyReport, String> {
    state.run(|k| k.plan_tag_properties(&tag, &change))
}

#[tauri::command(async)]
pub fn change_tag_properties(
    state: State<'_, OpenVault>,
    tag: String,
    change: PropertyChange,
) -> Result<PropertyReport, String> {
    state.run(|k| k.change_tag_properties(&HUMAN, &tag, &change, Instant::now()))
}

#[tauri::command(async)]
pub fn plan_tag_rename(
    state: State<'_, OpenVault>,
    from: String,
    to: String,
) -> Result<TagRename, String> {
    state.run(|k| k.plan_tag_rename(&from, &to))
}

#[tauri::command(async)]
pub fn rename_tag(
    state: State<'_, OpenVault>,
    from: String,
    to: String,
) -> Result<TagRename, String> {
    state.run(|k| k.rename_tag(&HUMAN, &from, &to, Instant::now()))
}

/// Takes the last of these changes back in a vault without history.
#[tauri::command(async)]
pub fn undo_tag_change(state: State<'_, OpenVault>, id: String) -> Result<(), String> {
    state.run(|k| k.undo_kept_change(&id, Instant::now()))
}
