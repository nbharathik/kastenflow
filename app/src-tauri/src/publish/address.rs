//! Where an address in a page of the site leads.

use super::check::plain_path;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Leads {
    /// To a place in the same page.
    Here,
    /// To a file of the site, by its path from the root.
    Inside(String),
    /// To another site, by mail or by phone.
    Away,
}

/// Where `value`, in the page at `path` of the site at `site`, leads. None
/// for an address no page may have: one that runs something, one that goes
/// up out of the site, one a browser might read in another way.
pub fn leads(value: &str, path: &str, site: &str) -> Option<Leads> {
    if value.is_empty() || value.contains(|c: char| c.is_control() || c == '\\') {
        return None;
    }
    if value.starts_with('#') {
        return Some(Leads::Here);
    }
    // The site's own whole address, up to where it is one of its files.
    if let Some(rest) = value.strip_prefix(site).filter(|_| !site.is_empty()) {
        return Some(from(&[], rest).unwrap_or(Leads::Away));
    }
    let scheme = value
        .split(['/', '?', '#'])
        .next()
        .and_then(|first| first.split_once(':'));
    if let Some((scheme, _)) = scheme {
        let known = match scheme.to_ascii_lowercase().as_str() {
            "https" => web(value, 8),
            "http" => web(value, 7),
            "mailto" | "tel" => true,
            _ => false,
        };
        return known.then_some(Leads::Away);
    }
    // From the root of the host, as the page for a wrong address has to say
    // it: it is shown at any depth. Only below the site's own root.
    if value.starts_with('/') {
        let root = reqwest::Url::parse(site).ok()?;
        return from(&[], value.strip_prefix(root.path())?);
    }
    let folder: Vec<&str> = path.split('/').collect();
    from(&folder[..folder.len() - 1], value)
}

/// `scheme://` and then a host.
fn web(value: &str, len: usize) -> bool {
    value.get(..len).is_some_and(|s| s.ends_with("://"))
        && value[len..].starts_with(|c: char| c.is_alphanumeric() || c == '[')
}

/// The file `relative` names, seen from `folder`.
fn from(folder: &[&str], relative: &str) -> Option<Leads> {
    let relative = relative.split('#').next().unwrap_or_default();
    let relative = crate::commands::assets::percent_decode(relative)?;
    if relative.starts_with('/') {
        return None;
    }
    let mut parts: Vec<&str> = folder.to_vec();
    let mut pieces = relative.split('/').peekable();
    let mut to_folder = relative.is_empty();
    while let Some(piece) = pieces.next() {
        let last = pieces.peek().is_none();
        match piece {
            "" if last => to_folder = true,
            "." => to_folder = last,
            ".." => {
                parts.pop()?;
                to_folder = last;
            }
            _ => parts.push(piece),
        }
    }
    if to_folder {
        parts.push("index.html");
    }
    let path = parts.join("/");
    plain_path(&path).then_some(Leads::Inside(path))
}
