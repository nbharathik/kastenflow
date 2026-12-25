//! What a page of HTML holds that a page here cannot show: forms and what was
//! typed into them, drawings, videos, scripts, and parts it hides. The page is
//! made from its text, and then the original is kept too.

/// Elements that are left out of a page made from HTML.
const MORE: [&str; 22] = [
    "aside", "script", "noscript", "template", "form", "select", "textarea", "button", "input",
    "svg", "math", "canvas", "iframe", "frame", "video", "audio", "object", "embed", "applet",
    "dialog", "nav", "menu",
];

/// Whether `html` has any of them.
pub(crate) fn more_than_text(html: &str) -> bool {
    let mut rest = html;
    while let Some(at) = rest.find('<') {
        rest = &rest[at + 1..];
        if let Some(after) = rest.strip_prefix("!--") {
            rest = after.find("-->").map_or("", |end| &after[end..]);
            continue;
        }
        let end = rest.find('>').unwrap_or(rest.len());
        let tag = rest[..end].to_ascii_lowercase();
        let name = tag
            .split(|c: char| c.is_whitespace() || c == '/')
            .next()
            .unwrap_or("");
        if more(name, &tag[name.len()..]) {
            return true;
        }
    }
    false
}

fn more(name: &str, attributes: &str) -> bool {
    let has = |said: &str| attributes.split_whitespace().any(|a| a == said);
    let kind = |of: &str| {
        attributes.contains(&format!("type=\"{of}\"")) || attributes.contains(&format!("type={of}"))
    };
    match name {
        // A box to tick is a to-do, and one that is hidden shows nothing.
        "input" => !kind("checkbox") && !kind("hidden"),
        _ => MORE.contains(&name) || has("hidden") || attributes.contains("aria-hidden=\"true\""),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_a_page_of_text_from_one_that_holds_more() {
        for text in [
            "<html><head><style>p{}</style><title>A</title></head><p>1 < 2 <b>b</b></p>",
            "<!-- <script> --><input type=\"checkbox\" checked> Milk",
        ] {
            assert!(!more_than_text(text), "{text}");
        }
        for more in [
            "<p>a</p><SCRIPT>x</SCRIPT>",
            "<input value=\"42\">",
            "<svg viewBox=\"0 0 1 1\"><text>words</text></svg>",
            "<div hidden>secret</div>",
            "<iframe src=\"a\"></iframe>",
        ] {
            assert!(more_than_text(more), "{more}");
        }
    }
}
