//! A clip that is sent twice: the browser never heard the answer (it was closed,
//! or the answer took too long), so it sends the clip once more. Each comes with
//! an id of its own; the second one gets the answer of the first, and nothing is
//! kept twice. Remembered while the app runs.

use std::collections::VecDeque;

use serde_json::Value;

/// How many clips are remembered: several times what a browser keeps waiting.
const MOST: usize = 100;
/// The longest id that is taken for one.
const LONGEST: usize = 64;

/// What is known of a clip when it comes in.
#[derive(Debug, PartialEq)]
pub(super) enum Seen {
    /// Nothing: it is noted as being kept now.
    New,
    /// It is being kept this moment.
    Now,
    /// It was kept, with this answer.
    Kept(Value),
}

#[derive(Default)]
pub(super) struct Repeats(VecDeque<(String, Option<Value>)>);

impl Repeats {
    /// Whether `id` is one: a short run of letters, digits and dashes.
    pub fn is_id(id: &str) -> bool {
        !id.is_empty()
            && id.len() <= LONGEST
            && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    }

    /// Notes that the clip `id` came in, and says what is known of it.
    pub fn begin(&mut self, id: &str) -> Seen {
        if let Some((_, answer)) = self.0.iter().find(|(known, _)| known == id) {
            return answer.clone().map_or(Seen::Now, Seen::Kept);
        }
        if self.0.len() >= MOST {
            self.0.pop_front();
        }
        self.0.push_back((id.to_owned(), None));
        Seen::New
    }

    /// Notes how the clip `id` ended: with this answer, or not kept, so that it can be sent again.
    pub fn end(&mut self, id: &str, answer: Option<Value>) {
        let Some(at) = self.0.iter().position(|(known, _)| known == id) else {
            return;
        };
        match answer {
            Some(answer) => self.0[at].1 = Some(answer),
            None => {
                self.0.remove(at);
            }
        }
    }
}
