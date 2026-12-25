//! The page an animation runs in, put together from the files of
//! `packages/animation/runner` as `packages/animation/src/runner-source.ts`
//! does it for a browser: one outer page, which holds the inner one as data
//! and shows it in a frame that no program can leave. It is one file, so the
//! scheme answers once and the pages can ask for nothing more. The page of code
//! pictures comes in the same two frames (`behind_the_door`).

use std::sync::LazyLock;

macro_rules! part {
    ($name:literal) => {
        include_str!(concat!("../../../../packages/animation/runner/", $name))
    };
}

const DOOR: &str = part!("door.html");
const FRAME: &str = part!("frame.html");
const CSS: &str = part!("frame.css");
/// Shared with the page of code pictures.
pub const SEAL: &str = part!("seal.js");

const PAGE_SLOT: &str = "<script id=\"page\" type=\"application/json\">";

/// Each script the two pages name, by its name there.
const SCRIPTS: [(&str, &str); 20] = [
    ("base", part!("base.js")),
    ("charts", part!("charts.js")),
    ("clock", part!("clock.js")),
    ("controls", part!("controls.js")),
    ("door", part!("door.js")),
    ("engine", part!("engine.js")),
    ("faults", part!("faults.js")),
    ("keys", part!("keys.js")),
    ("look", part!("look.js")),
    ("moves", part!("moves.js")),
    ("names", part!("names.js")),
    ("paint", part!("paint.js")),
    ("people", part!("people.js")),
    ("place", part!("place.js")),
    ("runner", part!("runner.js")),
    ("seal", SEAL),
    ("shapes", part!("shapes.js")),
    ("story", part!("story.js")),
    ("text", part!("text.js")),
    ("things", part!("things.js")),
];

/// The page with its style and its scripts written into it. The files are the
/// app's own, and none holds the words that would end a script element.
fn whole(page: &str, scripts: &[(&str, &str)]) -> String {
    let styled = page.replace(
        "<link rel=\"stylesheet\" href=\"frame.css\" />",
        &format!("<style>{CSS}</style>"),
    );
    scripts.iter().fold(styled, |page, (name, code)| {
        page.replace(
            &format!(" src=\"{name}.js\"></script>"),
            &format!(">{code}</script>"),
        )
    })
}

/// The outer page with `page` in it, still with `generator::NONCE` where its
/// word goes. A frame may lead itself to any address, with words in it; the
/// one inside another only to where the outer one's policy lets it, and that
/// is nowhere. No `<` is left in the data that could end its element.
pub fn behind_the_door(page: &str, scripts: &[(&str, &str)]) -> String {
    let inner = serde_json::Value::String(whole(page, scripts))
        .to_string()
        .replace('<', "\\u003c");
    whole(DOOR, &SCRIPTS).replace(PAGE_SLOT, &format!("{PAGE_SLOT}{inner}"))
}

/// The page of an animation.
pub fn page() -> &'static str {
    static PAGE: LazyLock<String> = LazyLock::new(|| behind_the_door(FRAME, &SCRIPTS));
    &PAGE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_is_whole_and_asks_for_nothing() {
        for (name, code) in SCRIPTS {
            let small = code.to_ascii_lowercase();
            assert!(
                !small.contains("</script") && !small.contains("<!--"),
                "{name}"
            );
        }
        let page = page();
        assert!(!page.contains("src=\"") && !page.contains("href=\""));
        let (_, rest) = page.split_once(PAGE_SLOT).unwrap();
        let (data, _) = rest.split_once("</script>").unwrap();
        let inner: String = serde_json::from_str(data).unwrap();
        assert_eq!(inner, whole(FRAME, &SCRIPTS));
        assert!(!inner.contains("rel=\"stylesheet\""));
        // No script runs without the word, and no code holds the place for it.
        for page in [page, inner.as_str()] {
            assert!(page.contains("script-src 'nonce-{nonce}'"));
            assert!(!page.contains("script-src 'unsafe-inline'"));
        }
        // Counted in the page as written: the code of a script may speak of one.
        let scripts = FRAME.matches("<script").count();
        assert_eq!(FRAME.matches("<script nonce=\"{nonce}\"").count(), scripts);
        assert_eq!(inner.matches("<script nonce=\"{nonce}\">").count(), scripts);
        for (name, code) in SCRIPTS {
            assert!(!code.contains("{nonce}"), "{name}");
        }
        // Neither page may show another, whatever runs in it.
        assert!(page.contains("frame-src 'none'") && inner.contains("frame-src 'none'"));
    }
}
