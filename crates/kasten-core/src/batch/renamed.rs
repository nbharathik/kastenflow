//! The files a batch makes, by the names it calls them. A change names a new
//! animation by the path it would get when the batch was written; by the time
//! it runs, that name may be taken. The changes after it then say the new one.

use serde_json::Value;

use crate::agent::AgentOp;
use crate::engine::renamed;
use crate::error::{Error, Result};

/// The files that got another name than the batch calls them by.
#[derive(Debug, Default)]
pub(crate) struct Renamed(Vec<(String, String)>);

impl Renamed {
    /// Notes what `op` made: `told` is what running it answered.
    pub(crate) fn after(&mut self, op: &AgentOp, told: &Value) {
        if let AgentOp::MakeAnimation { asset, .. } = op
            && let Some(path) = told["path"].as_str()
            && path != asset
        {
            self.0.push((asset.clone(), path.to_owned()));
        }
    }

    /// `op` with the names the files have; the same when none was renamed.
    pub(crate) fn told_in(&self, op: &AgentOp) -> Result<AgentOp> {
        if self.0.is_empty() {
            return Ok(op.clone());
        }
        let unreadable = |err: serde_json::Error| Error::Invalid(err.to_string());
        let mut value = serde_json::to_value(op).map_err(unreadable)?;
        self.rename(&mut value);
        serde_json::from_value(value).map_err(unreadable)
    }

    fn rename(&self, value: &mut Value) {
        match value {
            // The last one first: its new name may be the old one of none before it, but not the other way round.
            Value::String(text) => {
                for (from, to) in self.0.iter().rev() {
                    if text.contains(from.as_str()) {
                        *text = renamed(text, from, to);
                    }
                }
            }
            Value::Array(list) => list.iter_mut().for_each(|one| self.rename(one)),
            Value::Object(map) => map.values_mut().for_each(|one| self.rename(one)),
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn make(asset: &str) -> AgentOp {
        AgentOp::MakeAnimation {
            settings: serde_json::Map::new(),
            code: "x();".into(),
            still: None,
            asset: asset.into(),
            place: None,
            reason: None,
        }
    }

    #[test]
    fn later_changes_say_the_name_a_file_got() {
        let page = AgentOp::Append {
            path: "library/a.md".into(),
            markdown: "![A](/assets/a.animation.svg) ![B](/assets/a-2.animation.svg)".into(),
            heading: None,
        };
        let mut names = Renamed::default();
        names.after(
            &make("assets/a.animation.svg"),
            &json!({ "path": "assets/a.animation.svg" }),
        );
        assert_eq!(names.told_in(&page).unwrap(), page);
        names.after(
            &make("assets/a.animation.svg"),
            &json!({ "path": "assets/a-2.animation.svg" }),
        );
        names.after(
            &make("assets/a-2.animation.svg"),
            &json!({ "path": "assets/a-3.animation.svg" }),
        );
        let AgentOp::Append { markdown, .. } = names.told_in(&page).unwrap() else {
            panic!("the same kind of change");
        };
        assert_eq!(
            markdown,
            "![A](/assets/a-2.animation.svg) ![B](/assets/a-3.animation.svg)"
        );
    }
}
