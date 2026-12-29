//! What is done to every page of a smart frame before it is served.
//!
//! It is given a script before its own code. The policy of each answer closes
//! peer connections (`webrtc 'block'`), but an engine that does not know the
//! directive would let a page open one; the kit's `lib/closed.js` takes the
//! constructors away from the page's world. A page never loads it: the app
//! writes it into every page it serves, as the first thing the parser meets,
//! so a comment, a doctype with quotes in it or a `<head>` in a script cannot
//! move it out of the way.
//!
//! And what makes a web view look a name up or open a connection before any
//! policy is asked is taken out of its HTML (`shut`): hints (`<link
//! rel="preconnect">`), a refresh, speculation rules, and frames inside the
//! page. The script does the same to what the page writes later, by the same
//! rules (`test-support/closing-cases.json` of the kit holds them together).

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

/// What a script that would load ahead says it is instead.
const GONE: &str = "gone";

/// What takes the place of an element without an end tag: one that does
/// nothing, has no end tag either and may stand in a page's head.
const NOTHING: &str = "basefont";

/// Elements whose attribute says what they do.
const SAYS: [(&str, &str); 3] = [("link", "rel"), ("meta", "http-equiv"), ("script", "type")];

/// Elements that show another page.
const FRAMES: [&str; 5] = ["iframe", "frameset", "object", "portal", "fencedframe"];

/// The same, without an end tag: they become another empty element, so what
/// follows them does not move into them.
const EMPTY_FRAMES: [&str; 2] = ["frame", "embed"];

/// What a `<link>` may be. `preload` and `modulepreload` are allowed for files
/// that are plainly the page's own.
const RELS: [&str; 19] = [
    "stylesheet",
    "alternate",
    "icon",
    "shortcut",
    "mask-icon",
    "apple-touch-icon",
    "canonical",
    "author",
    "license",
    "help",
    "me",
    "bookmark",
    "tag",
    "nofollow",
    "noopener",
    "noreferrer",
    "external",
    "preload",
    "modulepreload",
];

const EQUIVS: [&str; 5] = [
    "content-type",
    "content-security-policy",
    "content-language",
    "default-style",
    "x-ua-compatible",
];

fn is_blank(byte: u8) -> bool {
    matches!(byte, b' ' | b'\t' | b'\n' | b'\x0c' | b'\r')
}

fn ends_name(byte: u8) -> bool {
    is_blank(byte) || matches!(byte, b'/' | b'>')
}

/// HTML without what reaches out. It looks at every place where such a tag
/// could begin, also inside words, comments and scripts, so how the rest is
/// read cannot hide one. What is written in is never a blank, a quote or a
/// `>`, so no other tag is read differently because of it. An element is given
/// another name and not only another attribute, because a web view that reads
/// ahead takes the last of two.
pub(super) fn shut(html: &str) -> String {
    let bytes = html.as_bytes();
    let mut out = String::with_capacity(html.len());
    let mut copied = 0;
    for (at, _) in html.match_indices('<') {
        let closing = bytes.get(at + 1) == Some(&b'/');
        let start = at + if closing { 2 } else { 1 };
        // Where the name ends, when it is `name` and the tag goes on after it.
        let end_of = |name: &str| {
            let end = start + name.len();
            (bytes.get(start..end)?.eq_ignore_ascii_case(name.as_bytes())
                && ends_name(*bytes.get(end)?))
            .then_some(end)
        };
        if FRAMES.iter().any(|name| end_of(name).is_some()) {
            out.push_str(&html[copied..start]);
            out.push_str("x-");
            copied = start;
        } else if closing {
            continue;
        } else if let Some(end) = EMPTY_FRAMES.iter().find_map(|name| end_of(name)) {
            out.push_str(&html[copied..start]);
            out.push_str(NOTHING);
            copied = end;
        } else if let Some((name, says, end)) = SAYS
            .iter()
            .find_map(|(name, says)| Some((*name, *says, end_of(name)?)))
            && tag_reaches(html, end, name, says)
        {
            if name == "script" {
                // It needs its end tag; one that says it is something else first only holds words.
                out.push_str(&html[copied..end]);
                out.push_str("/type=");
                out.push_str(GONE);
            } else {
                out.push_str(&html[copied..start]);
                out.push_str(NOTHING);
            }
            copied = end;
        }
    }
    out.push_str(&html[copied..]);
    out
}

/// Whether the tag `name`, whose name ends at `at`, would reach out. A tag that
/// never ends is no tag. Of two attributes of one name the page has the first,
/// and what a web view reads ahead of the page may be the last: each counts.
fn tag_reaches(html: &str, mut at: usize, name: &str, says: &str) -> bool {
    let bytes = html.as_bytes();
    let until = |from: usize, stop: &dyn Fn(u8) -> bool| {
        bytes[from..]
            .iter()
            .position(|b| stop(*b))
            .map_or(bytes.len(), |n| from + n)
    };
    let (mut said, mut hrefs) = (Vec::new(), Vec::new());
    loop {
        at = until(at, &|b| !is_blank(b) && b != b'/');
        match bytes.get(at) {
            None => return false,
            Some(b'>') => break,
            Some(_) => {}
        }
        // A name may begin with `=`.
        let end = until(at + 1, &|b| ends_name(b) || b == b'=');
        let attribute = &bytes[at..end];
        let mut value = "";
        at = until(end, &|b| !is_blank(b));
        if bytes.get(at) == Some(&b'=') {
            at = until(at + 1, &|b| !is_blank(b));
            if let Some(quote @ (b'"' | b'\'')) = bytes.get(at).copied() {
                let close = until(at + 1, &|b| b == quote);
                if close == bytes.len() {
                    return false;
                }
                value = &html[at + 1..close];
                at = close + 1;
            } else {
                let close = until(at, &|b| is_blank(b) || b == b'>');
                value = &html[at..close];
                at = close;
            }
        }
        if attribute.eq_ignore_ascii_case(says.as_bytes()) {
            // Nothing reads the words of a script ahead: for one the first counts alone.
            if name != "script" || said.is_empty() {
                said.push(value);
            }
        } else if attribute.eq_ignore_ascii_case(b"href") {
            hrefs.push(value);
        }
    }
    // The policy holds what is loaded ahead, but only a file that is plainly the page's own is asked for at all.
    let near = !hrefs.is_empty() && hrefs.iter().all(|href| is_near(href));
    said.iter().any(|said| reaches(name, said, near))
}

/// Whether an element `name` that says `said` would reach out. A character
/// reference in it could be any letter, so that counts as one that does. `near`:
/// its address is a file of the page.
fn reaches(name: &str, said: &str, near: bool) -> bool {
    if said.contains('&') {
        return true;
    }
    let said = said.to_ascii_lowercase();
    let blank = |c: char| u8::try_from(c).is_ok_and(is_blank);
    let whole = said.trim_matches(blank);
    match name {
        "script" => whole == "speculationrules",
        "meta" => !whole.is_empty() && !EQUIVS.contains(&whole),
        _ => whole.split(blank).filter(|w| !w.is_empty()).any(|word| {
            !RELS.contains(&word) || (matches!(word, "preload" | "modulepreload") && !near)
        }),
    }
}

/// Whether an address is plainly a file of the page or of the kit: a relative
/// path of plain letters.
fn is_near(href: &str) -> bool {
    let path = href.strip_prefix("smart://kit/").unwrap_or(href);
    !path.is_empty()
        && !path.starts_with('/')
        && path
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'/' | b'_'))
}

#[cfg(test)]
mod tests {
    use super::shut;

    #[test]
    fn a_page_is_shut_by_the_rules_its_own_script_goes_by() {
        let cases: Vec<serde_json::Value> = serde_json::from_str(include_str!(
            "../../../src/smart-kit/test-support/closing-cases.json"
        ))
        .unwrap();
        assert!(cases.len() > 10);
        for case in cases {
            let (what, html, wanted) = (&case["what"], &case["html"], &case["shut"]);
            let made = shut(html.as_str().unwrap());
            assert_eq!(made, wanted.as_str().unwrap(), "{what}");
            // What came out holds nothing more to take away.
            assert_eq!(shut(&made), made, "{what}");
        }
    }

    #[test]
    fn letters_beyond_the_plain_ones_do_not_move_anything() {
        let page = "<p>İ é 漢 <lin\u{212a} rel=preconnect></p><link rel=\"İ\">";
        assert_eq!(
            shut(page),
            "<p>İ é 漢 <lin\u{212a} rel=preconnect></p><basefont rel=\"İ\">"
        );
    }
}
