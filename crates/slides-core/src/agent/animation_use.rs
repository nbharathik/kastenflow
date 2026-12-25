//! How an animation is to behave on its slide, read from what an agent gives and held to what the animation has.

use std::collections::BTreeMap;

use serde_json::Value;

use super::ToolError;
use super::animation_facts::AnimationFacts;
use crate::model::{AnimationStart, AnimationUse};

/// The width and height the picture of an animation may have.
const SIDES: std::ops::RangeInclusive<u64> = 100..=4096;

pub(super) fn wrong(message: impl Into<String>) -> ToolError {
    ToolError::new(message)
}

pub(super) fn words(args: &Value, key: &str) -> Option<String> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
}

/// A list of texts, or nothing when it was not given.
pub(super) fn names(args: &Value, key: &str) -> Result<Vec<String>, ToolError> {
    match args.get(key) {
        None | Some(Value::Null) => Ok(Vec::new()),
        Some(Value::Array(list)) => list
            .iter()
            .map(|item| item.as_str().map(str::to_owned))
            .collect::<Option<Vec<_>>>()
            .ok_or_else(|| wrong(format!("`{key}` is a list of element ids."))),
        Some(_) => Err(wrong(format!("`{key}` is a list of element ids."))),
    }
}

/// One side of the picture, when it is given.
pub(super) fn side(args: &Value, key: &str) -> Result<Option<u32>, ToolError> {
    match args.get(key) {
        None | Some(Value::Null) => Ok(None),
        // The size of a place is seldom whole: a part of a unit is rounded.
        Some(value) => value
            .as_f64()
            .map(|n| n.round() as u64)
            .filter(|n| SIDES.contains(n))
            .and_then(|n| u32::try_from(n).ok())
            .map(Some)
            .ok_or_else(|| wrong(format!("`{key}` is a whole number from 100 to 4096."))),
    }
}

/// The steps that wait for a click, when there is more than one; otherwise none, and it plays through.
fn click_steps(facts: &AnimationFacts) -> Vec<u32> {
    let steps: Vec<u32> = (0..facts.steps.len())
        .filter(|i| *i == 0 || !facts.steps[i - 1].auto)
        .filter_map(|i| u32::try_from(i).ok())
        .collect();
    if steps.len() > 1 { steps } else { Vec::new() }
}

/// How the animation is to behave on the slide: what is given, over what it was. With another program (`anew`) its steps
/// are the program's unless they are given.
pub(super) fn behaviour(
    args: &Value,
    old: Option<AnimationUse>,
    facts: &AnimationFacts,
    anew: bool,
) -> Result<AnimationUse, ToolError> {
    let mut how = old.unwrap_or_default();
    let given = |key: &str| args.get(key).filter(|value| !value.is_null());
    if let Some(start) = given("start") {
        how.start = match start.as_str() {
            Some("auto") => AnimationStart::Auto,
            Some("click") => AnimationStart::Click,
            Some("never") => AnimationStart::Never,
            _ => return Err(wrong("`start` is auto, click or never.")),
        };
    }
    if let Some(at) = given("at") {
        let at = at.as_u64().and_then(|n| u32::try_from(n).ok());
        how.at = Some(at.ok_or_else(|| wrong("`at` is a step of the slide, from 0."))?);
    }
    if let Some(looped) = given("loop") {
        let looped = looped.as_bool();
        how.looped = Some(looped.ok_or_else(|| wrong("`loop` is true or false."))?);
    }
    if let Some(steps) = given("steps") {
        how.steps = serde_json::from_value(steps.clone())
            .map_err(|_| wrong("`steps` is a list of the animation's steps, counted from 0."))?;
    } else if anew {
        how.steps = click_steps(facts);
    }
    if let Some(values) = given("values") {
        let values = values
            .as_object()
            .ok_or_else(|| wrong("`values` is an object: a text by the name of an input."))?;
        how.values = values
            .iter()
            .map(|(name, value)| match value {
                Value::String(text) => Ok((name.clone(), text.clone())),
                Value::Number(number) => Ok((name.clone(), number.to_string())),
                _ => Err(wrong(format!("The value of `{name}` is written as text."))),
            })
            .collect::<Result<BTreeMap<_, _>, _>>()?;
    }
    let inputs: Vec<&str> = facts
        .inputs
        .iter()
        .filter_map(|input| input["name"].as_str())
        .collect();
    if let Some(name) = how
        .values
        .keys()
        .find(|name| !inputs.contains(&name.as_str()))
    {
        return Err(wrong(if inputs.is_empty() {
            format!("`values` names `{name}`, and the animation has no inputs.")
        } else {
            format!(
                "`values` names `{name}`; the animation's inputs are {}.",
                inputs.join(", ")
            )
        }));
    }
    let count = facts.steps.len();
    if count > 0 && how.steps.iter().any(|step| *step as usize >= count) {
        return Err(wrong(format!(
            "The animation has {count} step{}, counted from 0 to {}.",
            if count == 1 { "" } else { "s" },
            count - 1
        )));
    }
    if let Some(problem) = how.problem() {
        return Err(wrong(problem));
    }
    Ok(how)
}

/// The merge patch that makes `old` into `new`: a key that is gone is null.
pub(super) fn turned(old: Option<&Value>, new: &Value) -> Value {
    let (Some(Value::Object(old)), Value::Object(new)) = (old, new) else {
        return new.clone();
    };
    let gone = old
        .keys()
        .filter(|key| !new.contains_key(*key))
        .map(|key| (key.clone(), Value::Null));
    let kept = new
        .iter()
        .map(|(key, value)| (key.clone(), turned(old.get(key), value)));
    Value::Object(gone.chain(kept).collect())
}
