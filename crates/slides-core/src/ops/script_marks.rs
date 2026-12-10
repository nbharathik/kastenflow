//! Marking the slides a saved script made, so a later run replaces those and only those.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::util::slide_mut;
use super::{Cx, Op, Scope, op_types};
use crate::error::{Error, Result};
use crate::marks::stamp_script;
use crate::model::Deck;

/// The most characters a script's name has (it is a file's name too).
const MOST_NAME: usize = 48;

op_types! {
    /// Marks slides as made by the saved script `script`, as they are now.
    pub struct MarkScript {
        /// The script's name, without `.js`.
        pub script: String,
        /// The slides it made.
        pub slides: Vec<String>,
        /// When it ran, in milliseconds since 1970.
        #[serde(default)]
        pub at: u64,
    }
}

impl Op for MarkScript {
    type Output = ();
    const NAME: &'static str = "mark_script";
    const ABOUT: &'static str = "Marks slides as made by a saved script, so that running the script again replaces those slides and no others. It is the editor's and a script run's own: nothing else changes, and a mark stops counting as soon as the slide is changed by hand.";

    fn scope(&self, _: &Deck) -> Scope {
        Scope::slides(self.slides.iter())
    }

    fn run(self, cx: &mut Cx) -> Result<()> {
        let name = self.script.trim();
        if name.is_empty() || name.chars().count() > MOST_NAME || name.chars().any(char::is_control)
        {
            return Err(Error::bad_input(
                Self::NAME,
                "`script` is the script's name: 1 to 48 characters",
            ));
        }
        for id in &self.slides {
            let slide = slide_mut(cx.deck, id)?;
            stamp_script(slide, name, self.at);
        }
        Ok(())
    }
}
