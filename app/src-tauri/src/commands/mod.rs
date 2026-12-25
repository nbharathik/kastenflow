//! Tauri commands. Each maps one-to-one to a kasten-core op, so the frontend
//! never touches the filesystem.

pub mod agent_modes;
mod agent_server_test;
pub mod agents;
pub mod agents_now;
pub mod animations;
pub mod annotations;
pub mod assets;
pub mod batch;
pub mod boards;
pub mod brand;
pub mod bundles;
pub mod collections;
pub mod deck_scripts;
pub mod decks;
pub mod diagrams;
pub mod folders;
pub mod formulas;
pub mod graph;
pub mod health;
pub mod hidden;
pub mod imports;
pub mod info;
pub mod journals;
pub mod marks;
pub mod maths;
pub mod meta;
pub mod notes;
pub mod projects;
pub mod references;
pub mod replace;
pub mod rescue;
pub mod sources;
pub mod tag_changes;
pub mod vault;
pub mod vaults;
pub mod voice;
