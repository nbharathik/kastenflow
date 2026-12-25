//! Stand-ins and names: "hidden page 3" turned back into the link it stands
//! for when the person reads an answer, also when it comes in pieces.

use std::sync::Mutex;

use kasten_core::veil::Veil;
use serde_json::Value;

/// How a stand-in starts; its number follows. (The core's own word: a test
/// holds the two together.)
pub(crate) const STAND_IN: &str = "hidden page ";

/// `text` with every stand-in (its digits given to `turn`) turned into something else.
fn each(text: &str, turn: impl Fn(&str) -> String) -> String {
    if !text.contains(STAND_IN) {
        return text.to_owned();
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find(STAND_IN) {
        out.push_str(&rest[..at]);
        let after = &rest[at + STAND_IN.len()..];
        let digits = after.len() - after.trim_start_matches(|c: char| c.is_ascii_digit()).len();
        if digits == 0 {
            out.push_str(STAND_IN);
        } else {
            out.push_str(&turn(&after[..digits]));
        }
        rest = &after[digits..];
    }
    out.push_str(rest);
    out
}

/// `text` as the person reads it. A number that is not known stays as it is.
pub(crate) fn shown(veil: &Veil, text: &str) -> String {
    each(text, |number| {
        let one = format!("{STAND_IN}{number}");
        veil.restore(&one).unwrap_or(one)
    })
}

/// `shown` for every text in `value`.
pub(crate) fn shown_in(veil: &Veil, value: Value) -> Value {
    match value {
        Value::String(text) => Value::String(shown(veil, &text)),
        Value::Array(items) => items.into_iter().map(|v| shown_in(veil, v)).collect(),
        Value::Object(map) => map
            .into_iter()
            .map(|(k, v)| (k, shown_in(veil, v)))
            .collect(),
        other => other,
    }
}

/// `text` with numbers that name no page. Numbers hold for one run of one
/// program: anywhere else they could name another page, and a link written
/// back with one would go to the wrong place. Number 0 is refused instead.
pub(crate) fn unnumbered(text: &str) -> String {
    each(text, |_| format!("{STAND_IN}0"))
}

/// Streams an answer to the person, stand-ins turned back. The end of a piece
/// that may be the start of a stand-in waits for the next one.
pub(crate) struct Shown<'a> {
    veil: &'a Veil,
    out: &'a (dyn Fn(&str) + Sync),
    held: Mutex<String>,
}

impl<'a> Shown<'a> {
    pub(crate) fn new(veil: &'a Veil, out: &'a (dyn Fn(&str) + Sync)) -> Shown<'a> {
        Shown {
            veil,
            out,
            held: Mutex::default(),
        }
    }

    pub(crate) fn push(&self, piece: &str) {
        let mut held = self.held.lock().unwrap_or_else(|p| p.into_inner());
        held.push_str(piece);
        let ready = ready(&held);
        if ready > 0 {
            (self.out)(&shown(self.veil, &held[..ready]));
            held.drain(..ready);
        }
    }

    pub(crate) fn flush(&self) {
        let mut held = self.held.lock().unwrap_or_else(|p| p.into_inner());
        if !held.is_empty() {
            (self.out)(&shown(self.veil, &held));
            held.clear();
        }
    }
}

/// How much of `text` cannot be the start of a stand-in that is still coming.
fn ready(text: &str) -> usize {
    // The word holds one "h", its first letter, so only the last one can start it.
    let Some(at) = text.rfind('h') else {
        return text.len();
    };
    let tail = &text[at..];
    let waits = STAND_IN.starts_with(tail)
        || tail
            .strip_prefix(STAND_IN)
            .is_some_and(|number| number.bytes().all(|b| b.is_ascii_digit()));
    if waits { at } else { text.len() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_start_of_a_stand_in_waits() {
        assert_eq!(ready("the end"), 7);
        assert_eq!(ready("see hid"), 4);
        assert_eq!(ready("see hidden page 1"), 4);
        assert_eq!(ready("see hidden page 1."), 18);
        assert_eq!(ready("enough"), 5);
        assert_eq!(ready("with him"), 8);
    }

    #[test]
    fn a_number_of_another_run_names_no_page() {
        assert_eq!(
            unnumbered("[[hidden page 12]] and hidden page 3."),
            "[[hidden page 0]] and hidden page 0."
        );
        assert_eq!(unnumbered("a hidden page here"), "a hidden page here");
    }
}
