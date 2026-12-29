//! Living animations for agents: `place_animation` takes a small program, has it run once where programs run safely
//! (KastenFlow's window; see `Store::run_animation`), and puts it on a slide. On the slide it is an ordinary picture whose
//! file holds the program and a still, with a small field for how it behaves there (model/animation.rs), so what an agent
//! does here is the same change a person makes. Its file is kept together with the change to the deck: a program that does
//! not run, or a place that is not there, leaves both as they were. Another program for an animation that is there is a new
//! file, as with a code picture: the old one may be shown elsewhere.

use serde_json::{Map, Value, json};

use super::animation_facts::{AnimationFacts, AnimationJob, AnimationRan, step_names};
use super::animation_use::{behaviour, names, side, turned, words, wrong};
use super::edit::apply_all;
use super::memory::MemoryStore;
use super::place;
use super::read::slide_id;
use super::session::Agent;
use super::store::Store;
use super::{Image, ToolError, ToolOutput, ToolResult};
use crate::model::{ANIMATION_KEY, AnimationUse, Deck, Element, ImageEl, Slide, is_animation_path};
use crate::resolve::{Rect, box_in};

/// The field that names what an animation was made in the place of. Those elements stay until a person decides.
const REPLACES: &str = "x-replaces";
/// The picture an animation draws on unless its file says another size.
const USUAL_SIZE: (u32, u32) = (960, 540);
/// How much the proportions may differ from the old ones before the box is refitted.
const REFIT_AFTER: f64 = 0.01;

/// The box round the elements an animation is made in the place of.
fn round(deck: &Deck, slide: &Slide, ids: &[String]) -> Result<Rect, ToolError> {
    let mut all: Option<Rect> = None;
    for id in ids {
        let element = slide.element(id).ok_or_else(|| {
            wrong(format!(
                "`replaces` names `{id}`, which is not on that slide."
            ))
        })?;
        let Some(r) = box_in(&deck.theme, &slide.layout, element) else {
            continue;
        };
        all = Some(match all {
            None => r,
            Some(a) => {
                let (x, y) = (a.x.min(r.x), a.y.min(r.y));
                Rect {
                    x,
                    y,
                    w: (a.x + a.w).max(r.x + r.w) - x,
                    h: (a.y + a.h).max(r.y + r.h) - y,
                }
            }
        });
    }
    all.ok_or_else(|| {
        wrong(
            "What `replaces` names has no box of its own. Say where the animation goes with `box`.",
        )
    })
}

/// Tries the place with an empty picture on a copy of the deck, so that a place that is not there is told before a program is run.
fn rehearse(args: &Value, name: &str, text: &str, (w, h): (u32, u32)) -> Result<(), ToolError> {
    let mut store = MemoryStore::new();
    store.put(name, text);
    let empty = format!("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{w}\" height=\"{h}\"/>");
    let mut args = args.clone();
    args["src"] = json!(store.add_asset("rehearsal.svg", empty.as_bytes())?);
    place::place_image(&mut Agent::new(), &mut store, &args).map(|_| ())
}

/// What the tool says of the animation it placed, and the sheet for the agent to look at.
fn tell(
    out: &mut ToolOutput,
    path: &str,
    facts: &AnimationFacts,
    how: &AnimationUse,
    ran: Option<AnimationRan>,
) {
    let mut note = json!({
        "file": path,
        "title": facts.title,
        "description": facts.description,
        "steps": step_names(facts),
        "onTheSlide": how,
    });
    if let Some(ran) = &ran {
        note["check"] = json!(ran.said);
    }
    if let Some(Value::Object(map)) = out.data.as_mut() {
        map.insert("animation".to_owned(), note);
        out.text = serde_json::to_string_pretty(&Value::Object(map.clone())).unwrap_or_default();
    }
    if let Some(bytes) = ran.and_then(|ran| ran.sheet) {
        out.images.push(Image {
            mime: "image/png".to_owned(),
            bytes,
        });
    }
}

pub(super) fn place_animation(
    agent: &mut Agent,
    store: &mut dyn Store,
    args: &Value,
) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let (text, deck) = agent.read(store, &name)?;
    let slide_key = slide_id(&deck, args.get("slide").unwrap_or(&Value::Null))?;
    let slide = deck
        .slide(&slide_key)
        .ok_or_else(|| wrong("That slide is not in the deck."))?;
    let id = words(args, "id");
    let element = match &id {
        Some(id) => match slide.element(id) {
            Some(Element::Image(image)) => Some(image),
            Some(other) => {
                return Err(wrong(format!(
                    "`{id}` is a {}, not a picture. To put an animation in its place, name it in `replaces`.",
                    other.kind()
                )));
            }
            None => return Err(wrong(format!("There is no element `{id}` on that slide."))),
        },
        None => None,
    };
    // One whose file is gone or cannot be read is a picture to put another in the place of.
    let was = element
        .filter(|image| image.is_animation())
        .and_then(|image| store.animation(&image.src));
    let old = element.filter(|_| was.is_some());

    let job = AnimationJob {
        deck: name.clone(),
        from: old.map(|image| image.src.clone()),
        title: words(args, "title"),
        description: words(args, "description"),
        code: args
            .get("code")
            .and_then(Value::as_str)
            .filter(|code| !code.trim().is_empty())
            .map(str::to_owned),
        inputs: match args.get("inputs") {
            None | Some(Value::Null) => None,
            Some(Value::Array(list)) => Some(list.clone()),
            Some(_) => return Err(wrong("`inputs` is a list of {name, kind, value or asset}.")),
        },
        width: side(args, "width")?,
        height: side(args, "height")?,
    };
    if old.is_none() {
        if job.code.is_none() {
            return Err(wrong("`code` is the program of the animation."));
        }
        if job.title.is_none() {
            return Err(wrong("`title` names the animation in a few words."));
        }
    }

    let mut place_args = args.clone();
    place_args["deck"] = json!(name);
    let given = |key: &str| args.get(key).is_some_and(|value| !value.is_null());
    let placed = given("box") || given("placeholder") || args["auto"] == json!(true);
    let replaces = names(args, "replaces")?;
    if !replaces.is_empty() {
        let area = round(&deck, slide, &replaces)?;
        if !placed && id.is_none() {
            place_args["box"] = json!({ "x": area.x, "y": area.y, "w": area.w, "h": area.h });
        }
    }
    // One that is there keeps its box unless it is given another; anything else goes where a picture would.
    let stays = old.is_some() && !placed;
    if !stays {
        let (w, h) = was
            .as_ref()
            .map_or(USUAL_SIZE, |facts| (facts.width, facts.height));
        let size = (job.width.unwrap_or(w), job.height.unwrap_or(h));
        rehearse(&place_args, &name, &text.text, size)?;
    }
    if let Some(facts) = &was {
        // What can be told already is told before the program is run.
        if job.code.is_none() && job.inputs.is_none() {
            behaviour(args, old.and_then(ImageEl::animation), facts, false)?;
        }
    }

    let changed = job.code.is_some()
        || job.inputs.is_some()
        || job.title.is_some()
        || job.description.is_some()
        || job.width.is_some()
        || job.height.is_some();
    let ran = if changed || was.is_none() {
        Some(store.run_animation(&job)?)
    } else {
        None
    };
    let facts = match (&ran, &was) {
        (Some(ran), _) => ran.facts.clone(),
        (None, Some(facts)) => facts.clone(),
        (None, None) => return Err(wrong("`code` is the program of the animation.")),
    };
    let how = behaviour(
        args,
        old.and_then(ImageEl::animation),
        &facts,
        job.code.is_some(),
    )?;
    let src = match (&ran, old) {
        (Some(ran), _) => store.hold_asset(&ran.name, ran.text.as_bytes())?,
        (None, Some(image)) => image.src.clone(),
        (None, None) => String::new(),
    };

    let extra = |key: &str| element.and_then(|image| image.extra.get(key));
    let how_value = serde_json::to_value(&how).map_err(|e| wrong(e.to_string()))?;
    let mut fields = vec![(ANIMATION_KEY, turned(extra(ANIMATION_KEY), &how_value))];
    if !replaces.is_empty() {
        fields.push((REPLACES, json!(replaces)));
    }
    if extra("generator").is_some() {
        fields.push(("generator", Value::Null));
    }
    // Its description is its words for people who cannot see it, unless somebody wrote other ones for this slide.
    let has_words = element.is_some_and(|image| {
        image
            .base
            .alt
            .as_deref()
            .is_some_and(|alt| !alt.trim().is_empty())
    });
    let alt = job.description.clone().or_else(|| {
        facts
            .description
            .clone()
            .filter(|_| old.is_none() || !has_words)
    });

    let mut out = if let (true, Some(image)) = (stays, old) {
        let was_size = was
            .as_ref()
            .map_or(USUAL_SIZE, |facts| (facts.width, facts.height));
        change(
            agent,
            store,
            &name,
            &slide_key,
            image,
            (&src, alt, fields),
            (was_size, &facts),
        )?
    } else {
        place_args["src"] = json!(src);
        if let Some(alt) = alt {
            place_args["alt"] = json!(alt);
        }
        place::place_image_with(agent, store, &place_args, &fields)?
    };
    // A store may have kept the file under another name than it was held by.
    let element = out
        .data
        .as_ref()
        .and_then(|data| data["result"]["element"].as_str().map(str::to_owned));
    let (_, saved) = agent.read(store, &name)?;
    let path = saved
        .slide(&slide_key)
        .and_then(|slide| slide.element(element.as_deref()?))
        .and_then(|element| match element {
            Element::Image(image) => Some(image.src.clone()),
            _ => None,
        })
        .filter(|src| is_animation_path(src))
        .unwrap_or(src);
    tell(&mut out, &path, &facts, &how, ran);
    Ok(out)
}

/// Changes the animation that is on the slide and leaves it where it is; one of other proportions is fitted into its box.
fn change(
    agent: &mut Agent,
    store: &mut dyn Store,
    name: &str,
    slide: &str,
    image: &ImageEl,
    (src, alt, fields): (&str, Option<String>, Vec<(&str, Value)>),
    (was, facts): ((u32, u32), &AnimationFacts),
) -> ToolResult {
    let id = &image.base.id;
    let mut patch = Map::from_iter([("src".to_owned(), json!(src))]);
    patch.extend(
        fields
            .into_iter()
            .map(|(key, value)| (key.to_owned(), value)),
    );
    if let Some(alt) = alt {
        patch.insert("alt".to_owned(), json!(alt));
    }
    let mut ops = vec![(
        "patch_elements".to_owned(),
        json!({ "slide": slide, "patches": [{ "id": id, "patch": patch }] }),
    )];
    let aspect = |(w, h): (u32, u32)| f64::from(w) / f64::from(h.max(1));
    let (before, now) = (aspect(was), aspect((facts.width, facts.height)));
    if (before - now).abs() / now > REFIT_AFTER
        && let Some((x, y, w, h)) = image.base.rect()
    {
        let b = place::fit(now, Rect { x, y, w, h });
        ops.push((
            "transform_elements".to_owned(),
            json!({ "slide": slide, "items": [{ "id": id, "x": b.x, "y": b.y, "w": b.w, "h": b.h }] }),
        ));
    }
    let edited = agent.edit(store, name, None, |engine| {
        apply_all(engine, ops)?;
        Ok(json!({ "element": id }))
    })?;
    agent.answer(store, &edited, json!({}))
}
