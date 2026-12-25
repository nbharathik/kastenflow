//! The stand-ins an AI reads for the names of hidden pages. A page that links
//! a hidden one shows it as `[[hidden page 3]]`. When an AI writes that text
//! back, the number is turned into the link again, so nothing a person wrote
//! is lost, and the name is never given away.

use std::collections::HashMap;

use crate::error::{Error, Result};

/// What a stand-in starts with; its number follows.
pub const STAND_IN: &str = "hidden page ";

/// The names given out so far, while the program runs.
#[derive(Debug, Default)]
pub struct Names {
    numbers: HashMap<String, usize>,
    texts: Vec<String>,
}

impl Names {
    /// The stand-in for `text`: the same one each time.
    pub fn stand_in(&mut self, text: &str) -> String {
        let number = match self.numbers.get(text) {
            Some(number) => *number,
            None => {
                self.texts.push(text.to_owned());
                self.numbers.insert(text.to_owned(), self.texts.len());
                self.texts.len()
            }
        };
        format!("{STAND_IN}{number}")
    }

    /// `text` with each stand-in turned back into what it stands for. A link
    /// to a number that was never given out (it is from before a restart) is
    /// refused: writing it would lose the person's link.
    pub fn restore(&self, text: &str) -> Result<String> {
        if !text.contains(STAND_IN) {
            return Ok(text.to_owned());
        }
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while let Some(at) = rest.find(STAND_IN) {
            let after = &rest[at + STAND_IN.len()..];
            let digits = after.len() - after.trim_start_matches(|c: char| c.is_ascii_digit()).len();
            let known = after[..digits]
                .parse::<usize>()
                .ok()
                .and_then(|number| self.texts.get(number.checked_sub(1)?));
            out.push_str(&rest[..at]);
            match known {
                Some(name) => out.push_str(name),
                None if digits > 0 && rest[..at].ends_with("[[") => {
                    return Err(Error::Invalid(format!(
                        "“{STAND_IN}{}” is not known any more. Read the page again, then write it with the links it shows now",
                        &after[..digits]
                    )));
                }
                None => out.push_str(&rest[at..at + STAND_IN.len() + digits]),
            }
            rest = &after[digits..];
        }
        out.push_str(rest);
        Ok(out)
    }
}
