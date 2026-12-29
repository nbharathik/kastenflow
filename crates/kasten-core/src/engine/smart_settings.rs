//! A smart page's settings in the engine: what the page declares with the
//! values that hold, and a person's change of one. A change is one commit and
//! one Undo; the page's `smart.yaml` is not touched. Agents change the values
//! as any file of the folder, with `smart_write`, under the modes and the lock.

use serde_json::Value;

use super::ops::title_of;
use super::smart::person_only;
use super::{Change, Kasten};
use crate::error::Result;
use crate::history::Actor;
use crate::smart::ops::Written;
use crate::smart::{PageSetting, SmartManifest};
use crate::time::Instant;

impl Kasten {
    /// The settings `manifest` (that of the smart page at `page`) declares,
    /// each with the person's value, or its default.
    pub fn smart_settings(&self, page: &str, manifest: &SmartManifest) -> Vec<PageSetting> {
        crate::smart::page_settings(&self.vault, page, manifest)
    }

    /// Sets one setting of the smart page at `page`; `None` (or null) goes
    /// back to the default. Refused, with nothing written: a key the page does
    /// not declare, a value its type does not take, and a settings file that
    /// does not read.
    pub fn smart_set_setting(
        &self,
        actor: &Actor,
        page: &str,
        key: &str,
        value: Option<&Value>,
        now: Instant,
    ) -> Result<Written> {
        person_only(actor)?;
        self.apply(actor, "smart_setting", false, now.millis, |vault| {
            let written = crate::smart::set_value(vault, page, key, value)?;
            Ok(Change {
                // The key, not the label: a label is free text of the page's
                // maker and has no place in a commit's message.
                message: format!("edit: {} (setting {key})", title_of(vault, page)),
                paths: if written.changed {
                    vec![written.path.clone()]
                } else {
                    Vec::new()
                },
                value: written,
            })
        })
    }
}
