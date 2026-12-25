//! Animations: a picture in `assets/` with a program in it. The files change
//! only through the vault's ops; which programs may start by themselves is
//! this computer's, kept beside the leave for code pictures.

use kasten_core::Instant;
use kasten_core::animation::{AnimationDoc, AnimationEdit, AnimationInfo, NewAnimation};
use tauri::{AppHandle, State};

use super::notes::{HUMAN, OpenVault};
use crate::smart::settings;

/// Programs are known by what they say, wherever the file lies: a copy or a
/// renamed file needs no second question. No deck has this name.
pub(crate) const SCOPE: &str = "animations";

#[tauri::command(async)]
pub fn list_animations(state: State<'_, OpenVault>) -> Result<Vec<AnimationInfo>, String> {
    state.run(|k| Ok(k.animations()))
}

/// The animation at `path`: its text, the hash a change brings back, and the
/// hash its program is known by.
#[tauri::command(async)]
pub fn read_animation(state: State<'_, OpenVault>, path: String) -> Result<AnimationDoc, String> {
    state.run(|k| k.animation(&path))
}

/// Keeps a new animation. Its program was made here, so it starts by itself.
#[tauri::command(async)]
pub fn create_animation(
    app: AppHandle,
    state: State<'_, OpenVault>,
    animation: NewAnimation,
) -> Result<AnimationDoc, String> {
    let made = state.run(|k| k.create_animation(&HUMAN, &animation, Instant::now()))?;
    know(&app, &made);
    Ok(made)
}

/// Changes the code, the settings or the still. A program that was written
/// here starts by itself; a new still or setting allows nothing.
#[tauri::command(async)]
pub fn edit_animation(
    app: AppHandle,
    state: State<'_, OpenVault>,
    path: String,
    change: AnimationEdit,
    base_hash: Option<String>,
) -> Result<AnimationDoc, String> {
    let done = state
        .run(|k| k.edit_animation(&HUMAN, &path, &change, base_hash.as_deref(), Instant::now()))?;
    if change.code.is_some() {
        know(&app, &done);
    }
    Ok(done)
}

/// Moves the animation and its sidecar to the trash; resolves to where it went.
#[tauri::command(async)]
pub fn trash_animation(state: State<'_, OpenVault>, path: String) -> Result<String, String> {
    state.run(|k| k.trash_animation(&HUMAN, &path, Instant::now()))
}

/// Puts a trashed animation back with its sidecar; resolves to its path.
#[tauri::command(async)]
pub fn restore_animation(state: State<'_, OpenVault>, trashed: String) -> Result<String, String> {
    state.run(|k| k.restore_animation(&HUMAN, &trashed))
}

/// Whether a program (its `code_hash`) may start by itself: it was written in
/// this app, or a person pressed Play on it before.
#[tauri::command(async)]
pub fn animation_known(app: AppHandle, hash: String) -> bool {
    settings::generator_allowed(settings::dir_for(&app).as_deref(), SCOPE, &hash)
}

/// A person pressed Play on a program (its `code_hash`), for good. Only the
/// window calls it; no agent tool and no frame can.
#[tauri::command(async)]
pub fn animation_allow(app: AppHandle, hash: String) -> Result<(), String> {
    let dir = settings::dir_for(&app).ok_or("KastenFlow has no place to keep this choice.")?;
    settings::set_generator_allowed(&dir, SCOPE, &hash)
}

/// The animations an agent of this computer wrote while the app was closed,
/// for the window to draw, once a person has allowed the program. Any other
/// that is not drawn waits for Play.
#[tauri::command(async)]
pub fn animations_to_draw(
    app: AppHandle,
    state: State<'_, OpenVault>,
) -> Result<Vec<String>, String> {
    let dir = settings::dir_for(&app);
    state.run(|k| {
        let mut paths = kasten_mcp::sent::to_draw(k);
        paths.retain(|path| {
            k.animation(path)
                .is_ok_and(|doc| settings::generator_allowed(dir.as_deref(), SCOPE, &doc.code_hash))
        });
        Ok(paths)
    })
}

/// Not being able to note it costs a click on Play, not the change.
fn know(app: &AppHandle, made: &AnimationDoc) {
    if let Some(dir) = settings::dir_for(app) {
        let _ = settings::set_generator_allowed(&dir, SCOPE, &made.code_hash);
    }
}
