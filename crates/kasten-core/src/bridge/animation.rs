//! What a request to check an animation carries, and the limits on it and on
//! what comes back. The program runs in the same closed frame of the app's
//! window as a code picture's (no network, no vault, messages alone out), so
//! the request carries everything it may see: the file, and the values of the
//! inputs that are files of the vault, already read by the asker. Nothing
//! here is about a deck or a page: whoever has an animation's text can ask.

use serde::{Deserialize, Serialize};

use super::generator::GeneratorInputText;
use crate::animation::{self, limits};
use crate::error::{Error, Result};

/// The most one input's value may weigh, and all of them together.
const MAX_VALUE: usize = 7 * 1024 * 1024;
const MAX_VALUES: usize = 10 * 1024 * 1024;
/// The most the answer may hold of each part, so that all of it fits in a
/// reply: the words of the check, the still as SVG and the sheet as a PNG.
pub const MAX_ANIMATION_SAID: usize = 16 * 1024;
pub const MAX_ANIMATION_STILL: usize = 1_400_000;
pub const MAX_ANIMATION_SHEET: usize = 900_000;

/// The animation and what its program is given.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnimationPayload {
    /// The whole text of the file.
    pub text: String,
    /// The value of each input that is a file of the vault: a table as its
    /// text, a picture as a `data:` address. The others stand in the file.
    #[serde(default)]
    pub inputs: Vec<GeneratorInputText>,
}

impl AnimationPayload {
    /// Whether it is an animation within the limits; why not, in a sentence.
    pub fn check(&self) -> Result<()> {
        let file = animation::read(&self.text)?;
        if file.code.trim().is_empty() {
            return Err(Error::Invalid("The code is empty".to_owned()));
        }
        if self.inputs.len() > limits::INPUTS {
            return Err(Error::Invalid(
                "An animation has at most 30 inputs".to_owned(),
            ));
        }
        let mut total = 0;
        for input in &self.inputs {
            if input.text.len() > MAX_VALUE {
                return Err(Error::Invalid(format!(
                    "The input {} is too large for an animation",
                    input.name.chars().take(60).collect::<String>()
                )));
            }
            total += input.text.len();
        }
        if total > MAX_VALUES {
            return Err(Error::Invalid(
                "The inputs together are too large for an animation".to_owned(),
            ));
        }
        Ok(())
    }
}
