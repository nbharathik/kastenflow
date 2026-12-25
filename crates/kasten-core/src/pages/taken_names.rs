//! The names of blocks (`^name`, read by `names`) when text goes to another
//! page: where they stand, and another name for one that page already has.

use std::collections::{HashMap, HashSet};
use std::ops::Range;

use super::names::{names_in, split_name};

/// Whether `text` is a name and nothing else: that of the block above it.
pub(super) fn only_name(text: &str) -> bool {
    !text.trim().contains('\n') && split_name(text).is_some_and(|(words, _)| words.is_empty())
}

/// The names in `body`, in order, each with where it stands (without its `^`).
pub(crate) fn names_at(body: &str) -> Vec<(String, Range<usize>)> {
    names_in(body)
        .into_iter()
        .map(|name| {
            // Each is a piece of `body` itself.
            let start = name.as_ptr() as usize - body.as_ptr() as usize;
            (name.to_owned(), start..start + name.len())
        })
        .collect()
}

/// `text`, about to go on a page that reads `there`, with each name that page
/// has already given a number: what each such name (lowercase) is now.
pub(crate) fn renamed(text: &str, there: &str) -> (String, HashMap<String, String>) {
    let key = |name: &str| name.to_ascii_lowercase();
    let taken: HashSet<String> = names_in(there).into_iter().map(key).collect();
    let own = names_at(text);
    let mut used: HashSet<String> = own.iter().map(|(n, _)| key(n)).collect();
    used.extend(taken.iter().cloned());
    let mut now = HashMap::new();
    let mut out = String::with_capacity(text.len() + 8);
    let mut last = 0;
    for (name, at) in own.iter().filter(|(n, _)| taken.contains(&key(n))) {
        let new = (2..)
            .map(|n| format!("{name}-{n}"))
            .find(|new| !used.contains(&key(new)))
            .unwrap_or_else(|| name.clone());
        used.insert(key(&new));
        out.push_str(&text[last..at.start]);
        out.push_str(&new);
        last = at.end;
        // A link goes to the first block of a name.
        now.entry(key(name)).or_insert(new);
    }
    out.push_str(&text[last..]);
    (out, now)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_that_is_taken_gets_a_number_that_is_not() {
        let (text, now) = renamed("x ^a\n\ny ^b\n\nz ^A-2\n", "t ^A\n\nu ^a-3\n");
        assert_eq!(text, "x ^a-4\n\ny ^b\n\nz ^A-2\n");
        assert_eq!(now, HashMap::from([("a".to_owned(), "a-4".to_owned())]));
        assert_eq!(names_at("é ^b\n")[0].1, 4..5);
        assert!(only_name("^T9") && !only_name("x ^T9") && !only_name("a\n^b"));
    }
}
