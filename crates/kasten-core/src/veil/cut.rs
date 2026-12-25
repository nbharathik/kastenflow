//! Names cut in two. A snippet or an excerpt ends (or starts) in the middle
//! of a text, so it may hold the first half of a hidden title or path, which
//! no longer reads as one.

use super::Veil;

/// Shorter pieces say nothing, and are in too many names.
const LEAST: usize = 4;
/// How far from a cut a name is looked for, in characters.
const REACH: usize = 160;

impl Veil {
    /// `text` without the halves of hidden names beside each `…`, and at its
    /// end when it `ends_cut`.
    pub(super) fn clean_cuts(&self, text: &str, ends_cut: bool) -> String {
        if self.is_empty() || !(ends_cut || text.contains('…')) {
            return text.to_owned();
        }
        let pieces: Vec<&str> = text.split('…').collect();
        let last = pieces.len() - 1;
        let mut out = String::with_capacity(text.len());
        for (at, piece) in pieces.into_iter().enumerate() {
            let mut piece = piece;
            if at > 0 {
                out.push('…');
                if let Some(length) = self.end_of_a_name(piece) {
                    out.push_str(&self.stand_in(&piece[..length]));
                    piece = &piece[length..];
                }
            }
            match (at < last || ends_cut)
                .then(|| self.start_of_a_name(piece))
                .flatten()
            {
                Some(start) => {
                    out.push_str(&piece[..start]);
                    out.push_str(&self.stand_in(&piece[start..]));
                }
                None => out.push_str(piece),
            }
        }
        out
    }

    /// Where in `text` its last words begin to be a hidden name: the longest such piece.
    fn start_of_a_name(&self, text: &str) -> Option<usize> {
        let places: Vec<(usize, char)> = text.char_indices().collect();
        let from = places.len().saturating_sub(REACH);
        (from..places.len().saturating_sub(LEAST - 1))
            .filter(|&at| {
                places[at].1.is_alphanumeric() && (at == 0 || !places[at - 1].1.is_alphanumeric())
            })
            .map(|at| places[at].0)
            .find(|&start| {
                let piece = text[start..].trim_end().to_lowercase();
                piece.chars().count() >= LEAST && self.whole.iter().any(|n| n.starts_with(&piece))
            })
    }

    /// How much of the beginning of `text` is the end of a hidden name.
    fn end_of_a_name(&self, text: &str) -> Option<usize> {
        let places: Vec<(usize, char)> = text.char_indices().take(REACH).collect();
        (LEAST..=places.len())
            .rev()
            .filter(|&count| {
                let next = text[places[count - 1].0..].chars().nth(1);
                places[count - 1].1.is_alphanumeric() && !next.is_some_and(char::is_alphanumeric)
            })
            .map(|count| places[count - 1].0 + places[count - 1].1.len_utf8())
            .find(|&end| {
                let piece = text[..end].trim_start().to_lowercase();
                piece.chars().count() >= LEAST && self.whole.iter().any(|n| n.ends_with(&piece))
            })
    }
}
