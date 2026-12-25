//! Rewriting the text of files that come in from a bundle, so that what refers to a note,
//! a file or a key keeps referring to it after a name that was taken was settled. Each
//! function changes only what it is given. Paths in pages, boards and decks that come in
//! follow by the rules of `trash::naming`, which leave web addresses and code alone.

/// `text` with every `old` id written as its `new` one.
pub fn ids(text: &str, pairs: &[(String, String)]) -> String {
    let mut out = text.to_owned();
    for (old, new) in pairs {
        if out.contains(old.as_str()) {
            out = out.replace(old.as_str(), new);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_are_replaced_wherever_they_stand() {
        let pairs = vec![("01AAAA".to_owned(), "01BBBB".to_owned())];
        assert_eq!(
            ids("id: 01AAAA\nparent: 01AAAA\n", &pairs),
            "id: 01BBBB\nparent: 01BBBB\n"
        );
        assert_eq!(ids("nothing", &pairs), "nothing");
    }
}
