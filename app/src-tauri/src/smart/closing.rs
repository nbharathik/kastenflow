//! The script every page of a smart frame is given before its own code. The
//! policy of each answer closes peer connections (`webrtc 'block'`), but an
//! engine that does not know the directive would let a page open one; the
//! kit's `lib/closed.js` takes the constructors away from the page's world.
//! A page never loads it: the app writes it into every page it serves, as the
//! first thing the parser meets, so a comment, a doctype with quotes in it or
//! a `<head>` in a script cannot move it out of the way.

/// `html` with a script tag for `src` in front of everything the page itself
/// says: after a plain `<!doctype html>` (a page keeps its mode), else at the
/// very start.
pub(super) fn inject(html: &str, src: &str) -> String {
    let lead = html.len()
        - html
            .trim_start_matches(|c: char| c == '\u{feff}' || c.is_ascii_whitespace())
            .len();
    let at = doctype_end(&html[lead..]).map_or(0, |end| lead + end);
    format!(
        "{}<script src=\"{src}\"></script>{}",
        &html[..at],
        &html[at..]
    )
}

/// Where a leading `<!doctype html>` ends, when `rest` begins with exactly that
/// (any case, spaces before the `>`); nothing for a doctype with more in it.
fn doctype_end(rest: &str) -> Option<usize> {
    const OPEN: &str = "<!doctype";
    if !rest.get(..OPEN.len())?.eq_ignore_ascii_case(OPEN) {
        return None;
    }
    let after = &rest[OPEN.len()..];
    let close = after.find('>')?;
    after[..close]
        .trim_matches(|c: char| c.is_ascii_whitespace())
        .eq_ignore_ascii_case("html")
        .then_some(OPEN.len() + close + 1)
}
