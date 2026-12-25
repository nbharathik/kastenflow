//! Animations in a `batch`: made in one change with the pages that show them. A change after it shows one by its title,
//! `![words](animation:Its title)`, since its file has no name before it is made. Everything is looked up first, then the
//! app runs each program, and only then is anything written.

use std::sync::atomic::{AtomicBool, Ordering};

use kasten_core::agent::{AgentOp, Session};
use kasten_core::{Error, Kasten, Result};
use serde_json::{Value, json};

use super::animation::{Prepared, is_on_slide, prepared, undrawn};
use super::batch::batch_op;
use super::write::agent_in;
use super::{Called, Writes};
use crate::params::BatchArgs;
use crate::params_animation::{AnimationAction, AnimationArgs};

const TOOL: &str = "animation";
/// How a change says which animation of the batch it shows.
const LINK: &str = "](animation:";
/// The most animations in one batch: the app runs them one after the other, and a person may be asked about each.
const MOST: usize = 5;

fn invalid(message: impl Into<String>) -> Error {
    Error::Invalid(message.into())
}

/// `text` with each `](animation:Title)` as a link to the file that title gets.
fn linked(text: &str, made: &[(String, String)]) -> Result<String> {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find(LINK) {
        let after = &rest[at + LINK.len()..];
        // The title itself may have brackets: the longest one that fits is meant.
        let found = made
            .iter()
            .filter(|(title, _)| {
                after
                    .strip_prefix(title.as_str())
                    .is_some_and(|rest| rest.starts_with(')'))
            })
            .max_by_key(|(title, _)| title.len());
        let Some((title, path)) = found else {
            let wanted: String = after.chars().take_while(|c| !")\n".contains(*c)).collect();
            return Err(invalid(format!(
                "No earlier change of this batch makes an animation called “{wanted}”. Put the change that makes it first, with that title"
            )));
        };
        out.push_str(&rest[..at]);
        out.push_str(&format!("](/{path}"));
        rest = &after[title.len()..];
    }
    out.push_str(rest);
    Ok(out)
}

fn link_all(value: &mut Value, made: &[(String, String)]) -> Result<()> {
    match value {
        Value::String(text) if text.contains(LINK) => *text = linked(text, made)?,
        Value::Array(list) => {
            for one in list {
                link_all(one, made)?;
            }
        }
        Value::Object(map) => {
            for one in map.values_mut() {
                link_all(one, made)?;
            }
        }
        _ => {}
    }
    Ok(())
}

/// The changes that make the batch's animations, in order; the other changes get their links to them.
fn made_in(k: &Kasten, writes: Writes, a: &mut BatchArgs) -> Result<Vec<AgentOp>> {
    let total = a.ops.len();
    let mut ops = Vec::new();
    let mut made: Vec<(String, String)> = Vec::new();
    for (index, item) in a.ops.iter_mut().enumerate() {
        let told = |err: Error| {
            invalid(format!(
                "Change {} of {total} ({}): {err}. Nothing in the batch was changed.",
                index + 1,
                item.tool
            ))
        };
        if item.tool != TOOL {
            link_all(&mut item.args, &made).map_err(told)?;
            continue;
        }
        let args: AnimationArgs = serde_json::from_value(item.args.clone())
            .map_err(|e| told(invalid(format!("failed to deserialize parameters: {e}"))))?;
        if args.action != AnimationAction::Make || is_on_slide(&args) {
            return Err(told(invalid(
                "a batch makes new animations, for pages. Look at one, change one or put one on a slide in a call of its own",
            )));
        }
        if ops.len() == MOST {
            return Err(told(invalid(format!(
                "a batch makes at most {MOST} animations"
            ))));
        }
        let op = undrawn(k, writes, &args).map_err(told)?;
        let AgentOp::MakeAnimation { asset, .. } = &op else {
            continue;
        };
        if made.iter().any(|(_, path)| path == asset) {
            return Err(told(invalid(
                "another animation of this batch has the same title. Give each its own",
            )));
        }
        let title = args.title.as_deref().unwrap_or_default().trim().to_owned();
        made.push((title, asset.clone()));
        ops.push(op);
    }
    Ok(ops)
}

/// Runs a batch, with the animations it makes checked and drawn first.
pub(crate) fn batch(
    k: &Kasten,
    s: &Session,
    writes: Writes,
    cancel: Option<&AtomicBool>,
    mut a: BatchArgs,
) -> Result<Called> {
    if !a.ops.iter().any(|item| item.tool == TOOL) {
        return agent_in(k, s, writes, |l| batch_op(l, a, Vec::new())).map(Called::plain);
    }
    // The size and the kinds are held to their limits before a program is run.
    let reason = a.reason.clone();
    let undrawn = made_in(k, writes, &mut a)?;
    let again = BatchArgs {
        ops: a.ops.clone(),
        reason,
    };
    super::batch::looked_up(k, writes, again, undrawn.clone())?;
    let mut made: Vec<Prepared> = Vec::new();
    for op in undrawn {
        if cancel.is_some_and(|c| c.load(Ordering::SeqCst)) {
            return Err(invalid("The call was withdrawn, so nothing was changed"));
        }
        made.push(prepared(k, s, op)?);
    }
    let places: Vec<usize> = (0..a.ops.len())
        .filter(|&i| a.ops[i].tool == TOOL)
        .collect();
    let ops = made.iter().map(|one| one.op.clone()).collect();
    let mut out = agent_in(k, s, writes, |l| batch_op(l, a, ops))?;
    let mut told = Vec::new();
    let mut images = Vec::new();
    for (one, place) in made.iter().zip(places) {
        let result = out["result"]["results"][place].clone();
        let said = one.written(k, &result, json!({ "change": place + 1 }));
        told.push(said.value);
        images.extend(said.images);
    }
    out["animations"] = json!(told);
    Ok(Called { value: out, images })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_change_shows_an_animation_by_its_title() {
        let made = [
            (
                "Search".to_owned(),
                "assets/search.animation.svg".to_owned(),
            ),
            (
                "f(x) (big)".to_owned(),
                "assets/f-x-big.animation.svg".to_owned(),
            ),
        ];
        let mut args = json!({ "body": "![Look](animation:Search), ![f](animation:f(x) (big)).", "tags": ["a"] });
        link_all(&mut args, &made).unwrap();
        assert_eq!(
            args["body"],
            "![Look](/assets/search.animation.svg), ![f](/assets/f-x-big.animation.svg)."
        );
        let why = linked("![x](animation:Other)", &made)
            .unwrap_err()
            .to_string();
        assert!(why.contains("“Other”"), "{why}");
        assert_eq!(
            linked("[a](b) animation:x", &made).unwrap(),
            "[a](b) animation:x"
        );
    }
}
