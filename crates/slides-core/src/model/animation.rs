//! A living animation on a slide: an ordinary picture element whose `src` is an `….animation.svg`, with a small
//! `animation` field for how it behaves here. The file in the image store holds the program and its still, so an
//! export and an older build see a picture. As with a code picture's program the field is kept in the element's
//! `extra`, so every build keeps it and no format version changes; [`ImageEl::animation`] reads it and
//! [`ImageEl::set_animation`] writes it.

use std::collections::BTreeMap;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{Base, Extra, ImageEl, StepState};

/// The field of an image element that holds its [`AnimationUse`].
pub const ANIMATION_KEY: &str = "animation";
/// What the file of an animation ends with.
pub const ANIMATION_FILE: &str = ".animation.svg";
/// The most steps an animation has, and the most values a slide may give it.
pub const MOST_ANIMATION_STEPS: u32 = 60;
pub const MOST_ANIMATION_VALUES: usize = 30;

model! {
    /// When an animation starts on its slide.
    #[derive(Copy, Eq, Default)]
    #[serde(rename_all = "camelCase")]
    pub enum AnimationStart {
        /// As the slide comes.
        #[default]
        Auto,
        /// With a click of its own.
        Click,
        /// Never by itself: it is a picture until somebody plays it.
        Never,
    }

    /// How an animation behaves on its slide.
    #[derive(Default)]
    #[serde(rename_all = "camelCase")]
    pub struct AnimationUse {
        #[serde(default, skip_serializing_if = "is_auto")]
        pub start: AnimationStart,
        /// The slide's step at which it begins: 0 as the slide comes (the usual), 1 with the first click (the usual for `click`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub at: Option<u32>,
        /// The animation's own steps the slide goes through, counted from 0, one for each click. Left out, it plays through by itself.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        pub steps: Vec<u32>,
        /// Begins again when it has come to its end; as the file says when left out.
        #[serde(default, rename = "loop", skip_serializing_if = "Option::is_none")]
        pub looped: Option<bool>,
        /// Values that differ from the file's, by the name of the input.
        #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
        pub values: BTreeMap<String, String>,
        #[serde(flatten, default, skip_serializing_if = "Extra::is_empty")]
        #[ts(skip)]
        #[schemars(skip)]
        pub extra: Extra,
    }
}

fn is_auto(start: &AnimationStart) -> bool {
    *start == AnimationStart::Auto
}

/// Whether a picture's path names an animation.
pub fn is_animation_path(path: &str) -> bool {
    path.split(['?', '#'])
        .next()
        .is_some_and(|p| p.to_ascii_lowercase().ends_with(ANIMATION_FILE))
}

impl AnimationUse {
    /// What is wrong with it, said as what to change; None when it is fine.
    pub fn problem(&self) -> Option<String> {
        if self.steps.iter().any(|s| *s >= MOST_ANIMATION_STEPS) {
            return Some(format!(
                "An animation has at most {MOST_ANIMATION_STEPS} steps, counted from 0."
            ));
        }
        if self.steps.windows(2).any(|pair| pair[0] >= pair[1]) {
            return Some("`steps` lists the animation's steps in order, each once.".to_owned());
        }
        if self.at.is_some_and(|at| at > 50) {
            return Some("`at` is a step of the slide, from 0 to 50.".to_owned());
        }
        if self.values.len() > MOST_ANIMATION_VALUES {
            return Some(format!(
                "A slide gives an animation at most {MOST_ANIMATION_VALUES} values."
            ));
        }
        None
    }

    /// The slide's step at which it begins, given the element it is on: never before the element is seen.
    pub fn begins(&self, base: &Base) -> u32 {
        let usual = u32::from(self.start == AnimationStart::Click);
        let seen = (0..=50)
            .find(|step| base.state_at(*step) != StepState::Hidden)
            .unwrap_or(0);
        self.at.unwrap_or(usual).max(seen)
    }

    /// How many steps the slide has to have for all of it.
    pub fn slide_steps(&self, base: &Base) -> u32 {
        if self.start == AnimationStart::Never {
            return 0;
        }
        let more = u32::try_from(self.steps.len().saturating_sub(1)).unwrap_or(u32::MAX);
        self.begins(base).saturating_add(more)
    }
}

impl ImageEl {
    /// Whether the picture is an animation.
    pub fn is_animation(&self) -> bool {
        is_animation_path(&self.src)
    }

    /// How the animation behaves here; None for any other picture. A field that cannot be read counts as left out.
    pub fn animation(&self) -> Option<AnimationUse> {
        if !self.is_animation() {
            return None;
        }
        Some(
            self.extra
                .get(ANIMATION_KEY)
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default(),
        )
    }

    /// Says how the animation behaves here, or takes the field away.
    pub fn set_animation(&mut self, how: Option<&AnimationUse>) {
        match how.and_then(|how| serde_json::to_value(how).ok()) {
            Some(value) => {
                self.extra.insert(ANIMATION_KEY.to_owned(), value);
            }
            None => {
                self.extra.remove(ANIMATION_KEY);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::composites::steps_needed;
    use crate::model::Element;
    use serde_json::{Value, json};

    fn element(more: Value) -> Element {
        let mut value = json!({ "type": "image", "id": "e-1", "x": 0.0, "y": 0.0, "w": 960.0, "h": 540.0, "src": "assets/sorting.animation.svg" });
        if let (Some(target), Value::Object(more)) = (value.as_object_mut(), more) {
            target.extend(more);
        }
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn the_field_is_written_back_as_it_was_read() {
        let how = json!({ "start": "click", "at": 2, "steps": [0, 1, 3], "loop": true, "values": { "n": "5" }, "x-later": [1] });
        let read = element(json!({ "animation": how }));
        assert_eq!(serde_json::to_value(&read).unwrap()["animation"], how);
        let Element::Image(image) = read else {
            panic!("an image")
        };
        let animation = image.animation().unwrap();
        assert_eq!(serde_json::to_value(&animation).unwrap(), how);
        assert_eq!(animation.problem(), None);
    }

    #[test]
    fn the_steps_of_the_animation_are_steps_of_the_slide() {
        let need = |more| steps_needed(&element(more));
        assert_eq!(need(json!({})), 0);
        assert_eq!(need(json!({ "animation": { "steps": [0, 1, 2] } })), 2);
        assert_eq!(
            need(json!({ "animation": { "start": "click", "steps": [0, 1, 2] } })),
            3
        );
        assert_eq!(
            need(json!({ "animation": { "start": "never", "steps": [0, 1, 2] } })),
            0
        );
        // It cannot begin before it is seen.
        assert_eq!(
            need(
                json!({ "stepStates": { "0": "hidden", "2": "normal" }, "animation": { "steps": [0, 1] } })
            ),
            3
        );
    }

    #[test]
    fn an_ordinary_picture_is_no_animation() {
        assert!(is_animation_path("assets/A.Animation.SVG"));
        assert!(!is_animation_path("assets/animation.svg"));
        let picture =
            element(json!({ "src": "assets/a.png", "animation": { "steps": [0, 1, 2] } }));
        assert_eq!(steps_needed(&picture), 0);
    }
}
