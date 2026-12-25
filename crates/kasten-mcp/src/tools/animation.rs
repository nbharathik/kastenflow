//! The `animation` tool: make one and put it on a page or a slide, change it, look at it, and learn how one is written.
//!
//! A program is run and looked at by the app, out of sight, before anything is written, so its code, its still, its
//! steps and its place are one change. When the app is closed or does not answer the file is written with a plain
//! picture, noted in the list of `sent`, and drawn when the app opens next.

use std::time::Duration;

use kasten_core::agent::{AgentOp, Session};
use kasten_core::animation::{self, AnimationDoc, AnimationEdit, NewAnimation};
use kasten_core::bridge::{Answer, Call};
use kasten_core::latex::base64_decode;
use kasten_core::{Error, Kasten, Result};
use serde_json::{Map, Value, json};
use slides_core::agent::Image;

use super::Called;
use super::lookup::{Lookup, Staged, Writes, locked};
use super::write::agent_in;
use crate::bridge::mailbox_of;
use crate::decks::placing;
use crate::params_animation::{AnimationAction, AnimationArgs, CodeEdit};
use crate::sent;

/// How long the app gets to run a program and draw its pictures.
const CHECK_WAIT: Duration = Duration::from_secs(90);
/// A still larger than this is left out of the file: the plain picture stands in for it.
const MOST_STILL: usize = 1_000_000;

const HELP: &str = include_str!("../../../../packages/animation/short-help.md");

macro_rules! examples {
    ($($name:literal),* $(,)?) => {
        /// The finished animations an agent can start from, by name.
        const EXAMPLES: &[(&str, &str)] = &[$((
            $name,
            include_str!(concat!("../../../../packages/animation/gallery/", $name, ".animation.svg")),
        )),*];
    };
}
examples!(
    "bars-table",
    "before-after",
    "binary-search",
    "code-walk",
    "fourier",
    "function-slider",
    "gradient-descent",
    "matrix-vector",
    "network",
    "neural-net",
    "normal-distribution",
    "pendulum",
    "people-map",
    "pythagoras",
    "queue-stack",
    "sorting",
    "supply-demand",
    "timeline",
    "unit-circle",
    "water-cycle",
);

const APP_CLOSED: &str = "The app is closed, so the program was not run. It will be drawn and checked when KastenFlow opens this vault next; use look then to see mistakes and pictures.";
const NOT_CHECKED: &str = "The program was not checked. It will be drawn when KastenFlow opens this vault next; use look to try again.";
const WAITS_FOR_PLAY: &str = "Nobody here has run this program yet, so it is not run for you: a person has to press Play on it first. The picture is the one in the file.";
const LOOK_CLOSED: &str =
    "The app is closed, so there are no pictures. Open KastenFlow on this vault and ask again.";

fn invalid(message: impl Into<String>) -> Error {
    Error::Invalid(message.into())
}

fn given(text: Option<&str>) -> Option<&str> {
    text.map(str::trim).filter(|t| !t.is_empty())
}

pub(crate) fn animation(
    k: &Kasten,
    s: &Session,
    writes: Writes,
    a: AnimationArgs,
) -> Result<Called> {
    match a.action {
        AnimationAction::Help => help(given(a.example.as_deref())).map(Called::plain),
        AnimationAction::Make => make(k, s, writes, a),
        AnimationAction::Change => change(k, s, writes, a),
        AnimationAction::Look => look(k, s, writes, &a),
    }
}

fn help(example: Option<&str>) -> Result<Value> {
    let names: Vec<&str> = EXAMPLES.iter().map(|(name, _)| *name).collect();
    let Some(wanted) = example else {
        return Ok(json!({ "help": HELP, "examples": names }));
    };
    let (_, file) = EXAMPLES
        .iter()
        .find(|(name, _)| *name == wanted)
        .ok_or_else(|| {
            invalid(format!(
                "There is no example {wanted}. There are: {}",
                names.join(", ")
            ))
        })?;
    let file = animation::read(file)?;
    Ok(json!({
        "example": wanted,
        "title": file.title(),
        "inputs": file.settings.get("inputs"),
        "code": file.code,
    }))
}

/// What the app said of a program.
enum Checked {
    /// It ran, or it does not run and the answer says why.
    Ran(Value),
    /// The app runs it only after a person did; the answer has the picture of the file.
    Unknown(Value),
    Closed,
    /// It did not answer, or could not look at it now: why, in words.
    Silent(String),
}

fn check(
    k: &Kasten,
    s: &Session,
    file: &str,
    from: Option<String>,
    moment: (Option<u32>, Option<u32>),
) -> Result<Checked> {
    let call = Call::AnimationCheck {
        from,
        step: moment.0,
        time_ms: moment.1,
    };
    let answer = mailbox_of(k)?.ask_with(&call, Some(s), CHECK_WAIT, Some(file.as_bytes()))?;
    Ok(match answer {
        Answer::AppClosed => Checked::Closed,
        Answer::TimedOut => Checked::Silent("The app did not answer in time.".to_owned()),
        Answer::Reply(reply) if reply.ok && reply.result["known"] == json!(false) => {
            Checked::Unknown(reply.result)
        }
        Answer::Reply(reply) if reply.ok => Checked::Ran(reply.result),
        Answer::Reply(reply) => Checked::Silent(
            reply
                .error
                .unwrap_or_else(|| "The app could not run it.".to_owned()),
        ),
    })
}

/// The still and the settings of a run that belong into the file, when the program ran.
fn drawn_of(checked: &Checked) -> Option<(String, Map<String, Value>)> {
    let Checked::Ran(said) = checked else {
        return None;
    };
    let still = said["still"].as_str().filter(|s| s.len() <= MOST_STILL)?;
    Some((still.to_owned(), said["settings"].as_object()?.clone()))
}

/// The picture of an answer, for the agent to look at.
fn picture(said: &Value) -> Option<Image> {
    let bytes = base64_decode(said["png_base64"].as_str()?).ok()?;
    Some(Image {
        bytes,
        mime: "image/png".to_owned(),
    })
}

/// Puts what the app said into the answer: mistakes with their lines, what to put right, the steps.
fn say(out: &mut Value, said: &Value) {
    for key in ["error", "warnings", "steps", "seconds", "controls", "logs"] {
        let empty = said[key].is_null() || said[key].as_array().is_some_and(Vec::is_empty);
        if !empty {
            out[key] = said[key].clone();
        }
    }
}

/// The answer of a make or a change, with what the check said of it.
fn answered(mut out: Value, checked: &Checked, drawn: bool) -> Called {
    out["drawn"] = json!(drawn);
    let mut images = Vec::new();
    match checked {
        Checked::Ran(said) => {
            say(&mut out, said);
            images.extend(picture(said));
        }
        Checked::Unknown(_) => out["check"] = json!(WAITS_FOR_PLAY),
        Checked::Closed => out["check"] = json!(APP_CLOSED),
        Checked::Silent(why) => out["check"] = json!(format!("{why} {NOT_CHECKED}")),
    }
    Called { value: out, images }
}

/// `settings` of the arguments: only those that are given.
fn settings_of(a: &AnimationArgs) -> Map<String, Value> {
    let mut settings = Map::new();
    if let Some(title) = given(a.title.as_deref()) {
        settings.insert("title".to_owned(), json!(title));
    }
    if let Some(description) = &a.description {
        settings.insert("description".to_owned(), json!(description.trim()));
    }
    if let Some(inputs) = &a.inputs {
        settings.insert("inputs".to_owned(), json!(inputs));
    }
    settings
}

/// `settings` with what a run found; the words that were given stay.
fn with_found(mut settings: Map<String, Value>, found: Map<String, Value>) -> Map<String, Value> {
    for (key, value) in found {
        if ["still", "steps"].contains(&key.as_str()) || !settings.contains_key(&key) {
            settings.insert(key, value);
        }
    }
    settings
}

/// The op that puts the picture `file` at `path` where the arguments say.
fn place_of(
    k: &Kasten,
    s: &Session,
    writes: Writes,
    a: &AnimationArgs,
    title: &str,
    (path, file): (&str, &str),
) -> Result<Option<Box<AgentOp>>> {
    match (given(a.page.as_deref()), given(a.deck.as_deref())) {
        (Some(_), Some(_)) => Err(invalid("Give a page or a deck, not both")),
        (None, None) if given(a.under.as_deref()).is_some() => {
            Err(invalid("`under` is a heading of a `page`: say which page"))
        }
        (None, None) => Ok(None),
        (Some(page), None) => {
            let page = match writes {
                Writes::Direct => k.resolve(page)?,
                Writes::Staged(set) => Staged {
                    kasten: k,
                    set: &locked(set),
                }
                .resolve(page)?,
            };
            Ok(Some(Box::new(AgentOp::Append {
                markdown: animation::markdown_for(Some(&page), title, path),
                path: page,
                heading: given(a.under.as_deref()).map(str::to_owned),
            })))
        }
        (None, Some(deck)) => {
            let slide = given(a.slide.as_deref())
                .ok_or_else(|| invalid("Say which `slide` of the deck: its id or its number"))?;
            let slide = match slide.parse::<u32>() {
                Ok(number) => json!(number),
                Err(_) => json!(slide),
            };
            let alt = given(a.description.as_deref()).unwrap_or(title);
            let args = json!({ "deck": deck, "slide": slide, "alt": alt, "auto": true });
            placing(k, s, writes, (path, file.as_bytes()), args)
                .map(|op| Some(Box::new(op)))
                .map_err(invalid)
        }
    }
}

fn make(k: &Kasten, s: &Session, writes: Writes, a: AnimationArgs) -> Result<Called> {
    let title = given(a.title.as_deref())
        .ok_or_else(|| invalid("A new animation needs a title"))?
        .to_owned();
    let code = a
        .code
        .clone()
        .filter(|code| !code.trim().is_empty())
        .ok_or_else(|| {
            invalid("A new animation needs its code. Ask with action help how it is written")
        })?;
    let settings = settings_of(&a);
    let file = animation::write(&NewAnimation {
        settings: settings.clone(),
        code: code.clone(),
        still: Some(animation::undrawn_still(&settings)?),
    })?;
    let asset = match writes {
        Writes::Direct => k.new_animation_path(&title, None)?,
        Writes::Staged(set) => k.new_animation_path(&title, Some(&locked(set)))?,
    };
    let place = place_of(k, s, writes, &a, &title, (&asset, &file))?;
    let checked = check(k, s, &file, None, (None, None))?;
    let found = drawn_of(&checked);
    let drawn = found.is_some();
    let (still, settings) = match found {
        Some((still, found)) => (Some(still), with_found(settings, found)),
        None => (None, settings),
    };
    let hash = animation::code_hash(&code);
    let op = AgentOp::MakeAnimation {
        settings,
        code,
        still,
        asset: asset.clone(),
        place,
        reason: a.reason,
    };
    let out = agent_in(k, s, writes, |_| Ok(op))?;
    let path = out["result"]["path"].as_str().unwrap_or(&asset).to_owned();
    // What was run and has a mistake is not run again by itself.
    sent::note(k, &path, &hash, !matches!(checked, Checked::Ran(_)));
    Ok(answered(out, &checked, drawn))
}

/// The code with each edit made: every `old` must be there exactly once.
fn with_edits(code: &str, edits: &[CodeEdit]) -> Result<String> {
    let mut code = code.to_owned();
    for (n, edit) in edits.iter().enumerate() {
        let found = if edit.old.is_empty() {
            0
        } else {
            code.matches(edit.old.as_str()).count()
        };
        if found != 1 {
            let start: String = edit.old.chars().take(60).collect();
            let how = match found {
                0 => "is not in the code".to_owned(),
                n => format!("is in the code {n} times; give more of the text around it"),
            };
            return Err(invalid(format!(
                "Edit {} was not made, and none of the others: “{start}” {how}",
                n + 1
            )));
        }
        code = code.replacen(edit.old.as_str(), &edit.new, 1);
    }
    Ok(code)
}

/// The animation the arguments name, as the chat's staged changes leave it.
fn read(k: &Kasten, writes: Writes, a: &AnimationArgs) -> Result<AnimationDoc> {
    let path =
        given(a.path.as_deref()).ok_or_else(|| invalid("Say which one: `path`, its file"))?;
    match writes {
        Writes::Direct => k.animation(path),
        Writes::Staged(set) => k.animation_in(&locked(set), path),
    }
}

fn change(k: &Kasten, s: &Session, writes: Writes, a: AnimationArgs) -> Result<Called> {
    let doc = read(k, writes, &a)?;
    let old = animation::read(&doc.text)?;
    let base = animation::version(&doc.text)?;
    if a.code.is_some() && !a.edits.is_empty() {
        return Err(invalid("Give `edits` or the whole `code`, not both"));
    }
    match given(a.base.as_deref()) {
        Some(read) if read != base => {
            return Err(invalid(
                "This animation changed since you read it, so nothing was changed. Look at it again and make the change on what it says now",
            ));
        }
        None if a.code.is_some() => {
            return Err(invalid(
                "To write the whole code anew give `base`, the hash that look told you",
            ));
        }
        _ => {}
    }
    let whole = a.code.is_some();
    let code = match &a.code {
        Some(code) => Some(code.clone()),
        None if a.edits.is_empty() => None,
        None => Some(with_edits(&old.code, &a.edits)?),
    };
    let settings = settings_of(&a);
    if code.is_none() && settings.is_empty() {
        return Err(invalid(
            "Say what to change: `edits`, `code`, `title`, `description` or `inputs`",
        ));
    }
    let candidate = animation::edit(
        &doc.text,
        &AnimationEdit {
            code: code.clone(),
            settings: Some(settings.clone()),
            still: None,
        },
    )?;
    let old_hash = animation::code_hash(&old.code);
    let from = (!whole).then(|| old_hash.clone());
    let checked = check(k, s, &candidate, from, (None, None))?;
    // A program that came from elsewhere stays a stranger's, whatever small edit was made to it.
    let known =
        whole || matches!(checked, Checked::Ran(_)) || sent::wrote_here(k.root(), &old_hash);
    let found = drawn_of(&checked);
    let drawn = found.is_some();
    let (still, settings) = match found {
        Some((still, mut found)) => {
            // The words that are in the file already are somebody's: a run does not replace them.
            if old.settings.contains_key("description") {
                found.remove("description");
            }
            (Some(still), with_found(settings, found))
        }
        None => (None, settings),
    };
    let hash = animation::code_hash(code.as_deref().unwrap_or(&old.code));
    let op = AgentOp::EditAnimation {
        path: doc.path.clone(),
        base,
        code,
        settings: (!settings.is_empty()).then_some(settings),
        still,
        reason: a.reason,
    };
    let out = agent_in(k, s, writes, |_| Ok(op))?;
    if known {
        sent::note(k, &doc.path, &hash, !matches!(checked, Checked::Ran(_)));
    }
    let mut called = answered(out, &checked, drawn);
    if !known && !drawn {
        called.value["check"] = json!(WAITS_FOR_PLAY);
    }
    Ok(called)
}

/// A moment of `look`: the step counted from 0, and how far into it.
fn moment(a: &AnimationArgs) -> Result<(Option<u32>, Option<u32>)> {
    let step = match a.step {
        Some(0) => return Err(invalid("The steps are counted from 1")),
        Some(n) => Some(n - 1),
        None => a.time.map(|_| 0),
    };
    let time = match a.time {
        Some(t) if !(0.0..=3600.0).contains(&t) => {
            return Err(invalid("`time` is in seconds, from 0"));
        }
        Some(t) => Some((t * 1000.0).round() as u32),
        None => None,
    };
    Ok((step, time))
}

fn look(k: &Kasten, s: &Session, writes: Writes, a: &AnimationArgs) -> Result<Called> {
    let doc = read(k, writes, a)?;
    let file = animation::read(&doc.text)?;
    let mut out = json!({
        "path": doc.path,
        "title": file.title(),
        "description": file.settings.get("description"),
        "inputs": file.settings.get("inputs"),
        "hash": animation::version(&doc.text)?,
        "drawn": file.is_drawn(),
        "code": file.code,
    });
    let from = Some(animation::code_hash(&file.code));
    let mut images = Vec::new();
    match check(k, s, &doc.text, from, moment(a)?)? {
        Checked::Ran(said) => {
            say(&mut out, &said);
            images.extend(picture(&said));
        }
        Checked::Unknown(said) => {
            out["check"] = json!(WAITS_FOR_PLAY);
            images.extend(picture(&said));
        }
        Checked::Closed => out["check"] = json!(LOOK_CLOSED),
        Checked::Silent(why) => out["check"] = json!(why),
    }
    Ok(Called { value: out, images })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn edit(old: &str, new: &str) -> CodeEdit {
        CodeEdit {
            old: old.into(),
            new: new.into(),
        }
    }

    #[test]
    fn an_edit_is_made_only_where_its_text_stands_once() {
        let code = "a(1);\nb(1);\n";
        assert_eq!(
            with_edits(code, &[edit("a(1)", "a(2)"), edit("b(1)", "b(3)")]).unwrap(),
            "a(2);\nb(3);\n"
        );
        for (edits, says) in [
            (
                vec![edit("(1)", "(2)")],
                "Edit 1 was not made, and none of the others: “(1)” is in the code 2 times",
            ),
            (
                vec![edit("a(1)", "a(2)"), edit("c", "d")],
                "Edit 2 was not made, and none of the others: “c” is not",
            ),
            (vec![edit("", "d")], "Edit 1"),
        ] {
            let why = with_edits(code, &edits).unwrap_err().to_string();
            assert!(why.contains(says), "{why}");
        }
    }

    #[test]
    fn every_example_can_be_read() {
        for (name, _) in EXAMPLES {
            let told = help(Some(name)).unwrap();
            assert!(!told["code"].as_str().unwrap().is_empty(), "{name}");
        }
        assert!(
            help(Some("nothing"))
                .unwrap_err()
                .to_string()
                .contains("sorting")
        );
        assert!(
            help(None).unwrap()["help"]
                .as_str()
                .unwrap()
                .contains("step(")
        );
    }
}
