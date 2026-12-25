//! Reads a finished page before it goes on the web, and refuses it when it
//! holds anything but plain content. Nothing is repaired here: the page was
//! made by the app's own renderer, so what is not on the lists below means
//! that something went wrong, and then nothing is sent.
//!
//! Every `<` in the file has to start a tag that is read and checked here.
//! Whatever a browser takes for a tag was therefore looked at, wherever it
//! stands (in a title, too).

use super::address::{Leads, leads};

/// What every page says it may load: nothing but the site's own files.
pub const POLICY: &str = "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'";

const ELEMENTS: &[&str] = &[
    // The page
    "html",
    "head",
    "meta",
    "title",
    "link",
    "body",
    // Its parts
    "main",
    "article",
    "section",
    "nav",
    "header",
    "footer",
    "aside",
    "address",
    "hgroup",
    "div",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "p",
    "hr",
    "br",
    "wbr",
    "blockquote",
    "pre",
    "ul",
    "ol",
    "li",
    "dl",
    "dt",
    "dd",
    "figure",
    "figcaption",
    "details",
    "summary",
    "input",
    "img",
    // Words
    "a",
    "span",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "del",
    "ins",
    "mark",
    "small",
    "sub",
    "sup",
    "abbr",
    "cite",
    "dfn",
    "q",
    "code",
    "kbd",
    "samp",
    "var",
    "bdi",
    "bdo",
    "ruby",
    "rt",
    "rp",
    // Tables
    "table",
    "caption",
    "colgroup",
    "col",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    // Small drawings of the page itself
    "svg",
    "g",
    "path",
    "circle",
    "ellipse",
    "rect",
    "line",
    "polyline",
    "polygon",
    // Formulas
    "math",
    "semantics",
    "annotation",
    "mrow",
    "mi",
    "mn",
    "mo",
    "ms",
    "mtext",
    "mspace",
    "mfrac",
    "msqrt",
    "mroot",
    "mstyle",
    "merror",
    "mpadded",
    "mphantom",
    "msub",
    "msup",
    "msubsup",
    "munder",
    "mover",
    "munderover",
    "mmultiscripts",
    "mprescripts",
    "none",
    "mtable",
    "mtr",
    "mlabeledtr",
    "mtd",
    "menclose",
];

/// Attributes any element may have, besides `aria-…`. None of them loads,
/// runs or sends anything.
const ATTRIBUTES: &[&str] = &[
    "id",
    "class",
    "lang",
    "dir",
    "title",
    "role",
    "hidden",
    "tabindex",
    "translate",
    "alt",
    "width",
    "height",
    "loading",
    "decoding",
    "start",
    "value",
    "reversed",
    "colspan",
    "rowspan",
    "scope",
    "span",
    "headers",
    "open",
    "checked",
    "disabled",
    "data-lang",
    "xmlns",
    // Drawings
    "viewbox",
    "fill",
    "fill-rule",
    "clip-rule",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "opacity",
    "focusable",
    "d",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "x",
    "y",
    "x1",
    "x2",
    "y1",
    "y2",
    "points",
    "transform",
    // Formulas
    "accent",
    "accentunder",
    "columnalign",
    "columnlines",
    "columnspacing",
    "columnspan",
    "depth",
    "display",
    "displaystyle",
    "encoding",
    "fence",
    "form",
    "frame",
    "framespacing",
    "largeop",
    "linebreak",
    "linethickness",
    "lspace",
    "mathbackground",
    "mathcolor",
    "mathsize",
    "mathvariant",
    "maxsize",
    "minsize",
    "movablelimits",
    "notation",
    "rowalign",
    "rowlines",
    "rowspacing",
    "rspace",
    "scriptlevel",
    "separator",
    "side",
    "stretchy",
    "symmetric",
    "valign",
    "voffset",
];

/// What a page may say of itself.
const META: &[&str] = &[
    "viewport",
    "description",
    "referrer",
    "robots",
    "color-scheme",
    "theme-color",
    "og:title",
    "og:description",
    "og:type",
    "og:site_name",
    "og:locale",
    "og:url",
    "og:image",
    "og:image:width",
    "og:image:height",
    "og:image:alt",
    "og:image:type",
    "twitter:card",
    "twitter:title",
    "twitter:description",
    "twitter:image",
    "twitter:image:alt",
];

/// A tag as it stands in the file.
struct Tag {
    name: String,
    /// `</name>`
    end: bool,
    /// Names in lower case, values with their entities read.
    attributes: Vec<(String, String)>,
    from: usize,
    to: usize,
}

impl Tag {
    fn get(&self, name: &str) -> Option<&str> {
        self.attributes
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, v)| v.as_str())
    }
}

/// Every tag of a page, or why it does not read as one.
fn tags(text: &str) -> Result<Vec<Tag>, String> {
    const START: &str = "<!doctype html>";
    let head = text.get(..START.len()).unwrap_or_default();
    if !head.eq_ignore_ascii_case(START) {
        return Err("it does not start as a web page".into());
    }
    if text.contains('\0') {
        return Err("it holds a character no page has".into());
    }
    let mut out = Vec::new();
    let mut at = START.len();
    while let Some(found) = text[at..].find('<') {
        let tag = tag(text, at + found)?;
        at = tag.to;
        out.push(tag);
    }
    Ok(out)
}

fn tag(text: &str, from: usize) -> Result<Tag, String> {
    let bytes = text.as_bytes();
    if text[from..].starts_with("<!--") {
        return Err("it holds a comment".into());
    }
    let mut at = from + 1;
    let end = bytes.get(at) == Some(&b'/');
    if end {
        at += 1;
    }
    let word = |mut at: usize, more: &[u8]| {
        let start = at;
        while bytes
            .get(at)
            .is_some_and(|b| b.is_ascii_alphanumeric() || more.contains(b))
        {
            at += 1;
        }
        (text[start..at].to_ascii_lowercase(), at)
    };
    let space = |mut at: usize| {
        while bytes
            .get(at)
            .is_some_and(|b| matches!(b, b' ' | b'\n' | b'\t'))
        {
            at += 1;
        }
        at
    };
    let odd = || "it holds a tag that cannot be read".to_owned();
    let (name, next) = word(at, b"-");
    at = next;
    if !name.starts_with(|c: char| c.is_ascii_alphabetic()) {
        return Err(odd());
    }
    let mut attributes: Vec<(String, String)> = Vec::new();
    loop {
        let after = space(at);
        match bytes.get(after) {
            Some(b'>') => {
                at = after + 1;
                break;
            }
            Some(b'/') if !end && bytes.get(after + 1) == Some(&b'>') => {
                at = after + 2;
                break;
            }
            // An attribute stands after a space, and never in an end tag.
            Some(_) if !end && after > at => {}
            _ => return Err(odd()),
        }
        let (name, next) = word(after, b"-:_");
        if name.is_empty() || attributes.iter().any(|(n, _)| *n == name) {
            return Err(odd());
        }
        at = next;
        let mut value = String::new();
        if bytes.get(at) == Some(&b'=') {
            let quote = match bytes.get(at + 1) {
                Some(b'"') => '"',
                Some(b'\'') => '\'',
                _ => return Err(odd()),
            };
            let start = at + 2;
            let len = text[start..].find(quote).ok_or_else(odd)?;
            let raw = &text[start..start + len];
            if raw.contains('<') {
                return Err(odd());
            }
            value = entities(raw).ok_or_else(odd)?;
            at = start + len + 1;
        }
        attributes.push((name, value));
    }
    Ok(Tag {
        name,
        end,
        attributes,
        from,
        to: at,
    })
}

/// A value with its entities read. Only the few the renderer writes are
/// known; any other named one makes the value unreadable.
fn entities(raw: &str) -> Option<String> {
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        rest = &rest[at + 1..];
        let len = rest
            .bytes()
            .take_while(|b| b.is_ascii_alphanumeric() || *b == b'#')
            .count();
        let (name, closed) = (&rest[..len], rest[len..].starts_with(';'));
        if let Some(number) = name.strip_prefix('#') {
            let code = match number.strip_prefix(['x', 'X']) {
                Some(hex) => u32::from_str_radix(hex, 16),
                None => number.parse(),
            };
            out.push(char::from_u32(code.ok().filter(|_| closed)?)?);
        } else if closed {
            out.push(match name {
                "amp" => '&',
                "lt" => '<',
                "gt" => '>',
                "quot" => '"',
                "apos" => '\'',
                "nbsp" => '\u{a0}',
                _ => return None,
            });
        } else {
            // A plain "&" between the parts of an address.
            out.push('&');
            continue;
        }
        rest = &rest[len + 1..];
    }
    out.push_str(rest);
    Some(out)
}

/// What a page is checked against.
pub struct About<'a> {
    /// Its place on the site: `my-page/index.html`.
    pub path: &'a str,
    /// The site's address, ending in a slash.
    pub site: &'a str,
    /// Search engines may list it.
    pub listed: bool,
}

/// Refuses a page that holds anything it must not, and answers the files of
/// the site it leads to or shows. The error finishes "The page cannot go out: ".
pub fn check(text: &str, about: &About) -> Result<Vec<String>, String> {
    let tags = tags(text)?;
    opening(text, &tags)?;
    let mut inside = Vec::new();
    let mut hidden_from_search = false;
    for (i, tag) in tags.iter().enumerate() {
        let name = tag.name.as_str();
        if !ELEMENTS.contains(&name) {
            return Err(format!("it holds a “{name}” element"));
        }
        if tag.end {
            continue;
        }
        for (attribute, value) in &tag.attributes {
            let attribute = attribute.as_str();
            match (name, attribute) {
                ("a" | "link", "href") | ("img", "src") => {
                    match leads(value, about.path, about.site) {
                        Some(Leads::Here) if name == "a" => {}
                        // A whole address of the site was typed by the person, as any other.
                        Some(_) if name == "a" && value.starts_with(about.site) => {}
                        Some(Leads::Inside(path)) => inside.push(path),
                        Some(Leads::Away) if name == "a" => {}
                        _ => return Err(format!("it has an address that is not allowed: {value}")),
                    }
                }
                ("a", "rel" | "target") | ("details", "name") | ("meta", _) => {}
                ("link", "rel" | "type" | "media" | "as" | "sizes" | "crossorigin") => {}
                ("input", "type") => {}
                _ if ATTRIBUTES.contains(&attribute) => {
                    if value.to_ascii_lowercase().contains("url(")
                        && attribute != "title"
                        && attribute != "alt"
                    {
                        return Err(format!("its “{attribute}” loads something"));
                    }
                }
                _ if plain_aria(attribute) => {}
                _ => return Err(format!("it holds a “{attribute}” on a “{name}”")),
            }
        }
        match name {
            // What the page is written in and may load was read by `opening`.
            "meta" if i > 3 => {
                if let Some(robots) = meta(tag, about, &mut inside)? {
                    hidden_from_search |= robots.contains("noindex");
                }
            }
            "link" => {
                let rel = tag.get("rel").unwrap_or_default();
                if !matches!(rel, "stylesheet" | "icon" | "preload") || tag.get("href").is_none() {
                    return Err(format!("it holds a link of the kind “{rel}”"));
                }
            }
            // The box of a to-do, which nobody can tick there.
            "input" if tag.get("type") != Some("checkbox") || tag.get("disabled").is_none() => {
                return Err("it holds a field to fill in".into());
            }
            _ => {}
        }
    }
    if !about.listed && !hidden_from_search {
        return Err("it does not tell search engines to stay away".into());
    }
    Ok(inside)
}

fn plain_aria(name: &str) -> bool {
    name.strip_prefix("aria-")
        .is_some_and(|rest| !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_lowercase()))
}

/// The page opens with what it is written in and what it may load, before
/// anything that could load something.
fn opening(text: &str, tags: &[Tag]) -> Result<(), String> {
    let wrong = || "it does not say first what it may load".to_owned();
    let [html, head, charset, policy, ..] = tags else {
        return Err(wrong());
    };
    let starts = |tag: &Tag, name: &str| tag.name == name && !tag.end;
    let only = |tag: &Tag, names: &[&str]| {
        tag.attributes.len() == names.len() && names.iter().all(|n| tag.get(n).is_some())
    };
    let between = text["<!doctype html>".len()..html.from].trim().is_empty()
        && [(html, head), (head, charset), (charset, policy)]
            .iter()
            .all(|(a, b)| text[a.to..b.from].trim().is_empty());
    let right = between
        && starts(html, "html")
        && starts(head, "head")
        && starts(charset, "meta")
        && only(charset, &["charset"])
        && charset
            .get("charset")
            .is_some_and(|c| c.eq_ignore_ascii_case("utf-8"))
        && starts(policy, "meta")
        && only(policy, &["http-equiv", "content"])
        && policy
            .get("http-equiv")
            .is_some_and(|h| h.eq_ignore_ascii_case("content-security-policy"))
        && policy.get("content") == Some(POLICY);
    if right { Ok(()) } else { Err(wrong()) }
}

/// Checks one thing the page says of itself; answers what it says to search
/// engines, if it is that.
fn meta<'a>(
    tag: &'a Tag,
    about: &About,
    inside: &mut Vec<String>,
) -> Result<Option<&'a str>, String> {
    let name = match (tag.get("name"), tag.get("property")) {
        (Some(name), None) | (None, Some(name)) => name,
        _ => return Err("it says something of itself that is not allowed".into()),
    };
    let content = tag.get("content").unwrap_or_default();
    if !META.contains(&name) || tag.attributes.len() != 2 {
        return Err(format!(
            "it says something of itself that is not allowed: {name}"
        ));
    }
    if matches!(name, "og:url" | "og:image" | "twitter:image") {
        // Read by other sites, so it is a whole address, and only of this one.
        match leads(content, about.path, about.site) {
            Some(Leads::Inside(path)) if content.starts_with(about.site) => inside.push(path),
            _ => return Err(format!("it has an address that is not allowed: {content}")),
        }
    }
    Ok((name == "robots").then_some(content))
}

/// The page at `path` with its links to files that are `gone` turned into
/// plain words; none when it has no such link, or does not read as a page.
pub fn without_links(
    text: &str,
    path: &str,
    site: &str,
    gone: &dyn Fn(&str) -> bool,
) -> Option<String> {
    let tags = tags(text).ok()?;
    let mut out = String::with_capacity(text.len());
    let (mut at, mut open) = (0, false);
    for tag in tags.iter().filter(|t| t.name == "a") {
        let to = if tag.end {
            if !std::mem::take(&mut open) {
                continue;
            }
            "</span>"
        } else {
            match leads(tag.get("href").unwrap_or_default(), path, site) {
                Some(Leads::Inside(target)) if gone(&target) => {
                    open = true;
                    "<span>"
                }
                _ => continue,
            }
        };
        out.push_str(&text[at..tag.from]);
        out.push_str(to);
        at = tag.to;
    }
    if at == 0 {
        return None;
    }
    out.push_str(&text[at..]);
    Some(out)
}
