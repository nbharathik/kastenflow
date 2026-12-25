//! A tag's name changed in the texts that hold it, and nothing beside it: a
//! note's `tags`, a search's query, the grants of a Studio's page and the
//! links to the tag's database.

use crate::frontmatter::{Front, set_key_raw, yaml_flow_scalar, yaml_list};
use crate::links::scan::link_spans;

pub(super) fn same(a: &str, b: &str) -> bool {
    a.trim()
        .trim_start_matches('#')
        .eq_ignore_ascii_case(b.trim())
}

/// `tags` with `from` called `to`, each tag once.
fn renamed(tags: &[String], from: &str, to: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(tags.len());
    for tag in tags {
        let tag = if tag.eq_ignore_ascii_case(from) {
            to
        } else {
            tag
        };
        if !out.iter().any(|t| t.eq_ignore_ascii_case(tag)) {
            out.push(tag.to_owned());
        }
    }
    out
}

/// Whether `c` can stand beside a tag in a YAML list.
fn edge(c: Option<char>) -> bool {
    c.is_none_or(|c| c.is_whitespace() || matches!(c, ',' | '[' | ']' | '"' | '\''))
}

/// The place of `word` in `text`, in any case, standing alone.
fn alone(text: &str, word: &str) -> Option<(usize, usize)> {
    text.char_indices().find_map(|(at, _)| {
        let found = text.get(at..at + word.len())?;
        (found.eq_ignore_ascii_case(word)
            && edge(text[..at].chars().next_back())
            && edge(text[at + word.len()..].chars().next()))
        .then_some((at, at + word.len()))
    })
}

/// A note's frontmatter with the tag `from` called `to`: the word itself
/// where it stands, or the list written again where that does not give the
/// right tags (the note had both, or writes them oddly). None without the tag.
pub(super) fn in_frontmatter(prefix: &str, from: &str, to: &str, eol: &str) -> Option<String> {
    let tags = Front::read(prefix).tags?.0;
    if !tags.iter().any(|t| t.eq_ignore_ascii_case(from)) {
        return None;
    }
    let wanted = renamed(&tags, from, to);
    let mut at = 0;
    for line in prefix.split_inclusive('\n') {
        let start = at;
        at += line.len();
        let value = line.strip_prefix("tags").map(|rest| rest.trim_start());
        if !value.is_some_and(|v| v.starts_with(':')) {
            continue;
        }
        // The name is on the key's line or in the list below it.
        let from_at = start + line.find(':').unwrap_or(0) + 1;
        if let Some((a, b)) = alone(&prefix[from_at..], from) {
            let (a, b) = (from_at + a, from_at + b);
            let quoted = prefix[..a].ends_with(['"', '\'']);
            let word = if quoted {
                to.to_owned()
            } else {
                yaml_flow_scalar(to)
            };
            let out = format!("{}{word}{}", &prefix[..a], &prefix[b..]);
            if Front::read(&out).tags.is_some_and(|t| t.0 == wanted) {
                return Some(out);
            }
        }
        break;
    }
    Some(set_key_raw(prefix, "tags", Some(&yaml_list(&wanted)), eol))
}

/// A search's query with `#from` and `tag:from` naming `to`; none without them.
pub(super) fn in_query(query: &str, from: &str, to: &str) -> Option<String> {
    let mut out = String::with_capacity(query.len() + to.len());
    let mut quoted = false;
    let mut changed = false;
    for part in query.split_inclusive(char::is_whitespace) {
        let word = part.trim_end();
        let named = ["tag:#", "tag:", "#"].iter().find_map(|lead| {
            let tag = word.strip_prefix(lead)?;
            tag.eq_ignore_ascii_case(from).then_some(*lead)
        });
        match named.filter(|_| !quoted) {
            Some(lead) => {
                changed = true;
                out.push_str(lead);
                out.push_str(to);
                out.push_str(&part[word.len()..]);
            }
            None => out.push_str(part),
        }
        quoted ^= word.matches('"').count() % 2 == 1;
    }
    changed.then_some(out)
}

/// A Studio's `manifest.json` with its grants for the tag naming `to`; none
/// without one. Only the text between the quotes changes.
pub(super) fn in_manifest(json: &str, from: &str, to: &str) -> Option<String> {
    let mut out = String::with_capacity(json.len());
    let mut last = 0;
    for (at, key) in json.match_indices("\"tag\"") {
        let rest = &json[at + key.len()..];
        let value = rest.trim_start();
        let Some(value) = value.strip_prefix(':').map(str::trim_start) else {
            continue;
        };
        let Some(text) = value.strip_prefix('"') else {
            continue;
        };
        let start = json.len() - text.len();
        let Some(end) = text.find('"') else { continue };
        if !same(&text[..end], from) {
            continue;
        }
        let hash = if text.trim_start().starts_with('#') {
            "#"
        } else {
            ""
        };
        out.push_str(&json[last..start]);
        out.push_str(hash);
        out.push_str(to);
        last = start + end;
    }
    (last > 0).then(|| {
        out.push_str(&json[last..]);
        out
    })
}

/// Where a tag's database went: its file, and the views with another name.
pub(super) struct Moved<'a> {
    pub from: &'a str,
    pub to: &'a str,
    pub tag_from: &'a str,
    pub tag_to: &'a str,
    pub views: &'a [(String, String)],
}

/// A page's body with its links to the tag's file (`![[tags/film.yaml#Board]]`)
/// going where it is now; none without one.
pub(super) fn in_links(body: &str, moved: &Moved) -> Option<String> {
    let mut out = String::with_capacity(body.len() + 16);
    let mut last = 0;
    for span in link_spans(body) {
        let inner = &body[span.clone()];
        let (head, alias) = match inner.split_once('|') {
            Some((head, alias)) => (head, Some(alias)),
            None => (inner, None),
        };
        // In a table the bar before the alias is written `\|`.
        let (head, bar) = match head.strip_suffix('\\').filter(|_| alias.is_some()) {
            Some(head) => (head, "\\|"),
            None => (head, "|"),
        };
        let (target, view) = match head.split_once('#') {
            Some((target, view)) => (target, Some(view)),
            None => (head, None),
        };
        let bare = |path: &str| path.trim_end_matches(".yaml").to_owned();
        let named = target.trim();
        let new = if named.eq_ignore_ascii_case(moved.from) {
            moved.to.to_owned()
        } else if named.eq_ignore_ascii_case(&bare(moved.from)) {
            bare(moved.to)
        } else {
            continue;
        };
        out.push_str(&body[last..span.start]);
        out.push_str(&target.replace(named, &new));
        if let Some(view) = view {
            let now = moved
                .views
                .iter()
                .find(|(old, _)| old.to_lowercase() == view.trim().to_lowercase());
            out.push('#');
            out.push_str(now.map_or(view, |(_, new)| new));
        }
        if let Some(alias) = alias {
            out.push_str(bar);
            if alias.trim().starts_with('#') && same(alias, moved.tag_from) {
                out.push('#');
                out.push_str(moved.tag_to);
            } else {
                out.push_str(alias);
            }
        }
        last = span.end;
    }
    if last == 0 {
        return None;
    }
    out.push_str(&body[last..]);
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_tag_itself_changes_in_the_frontmatter() {
        let cases = [
            (
                "tags: [film,  Film-noir, x] # film",
                "tags: [movie,  Film-noir, x] # film",
            ),
            ("tags: Film", "tags: movie"),
            (
                "tags:\r\n- a\r\n- \"film\" # one\r\nx: film",
                "tags:\r\n- a\r\n- \"movie\" # one\r\nx: film",
            ),
            // It had both: the one that is there stays.
            ("tags: [film, movie, x]", "tags: [movie, x]"),
        ];
        for (before, after) in cases {
            let text = format!("---\r\ntitle: film\r\n{before}\r\n---\r\n");
            assert_eq!(
                in_frontmatter(&text, "film", "movie", "\r\n").unwrap(),
                format!("---\r\ntitle: film\r\n{after}\r\n---\r\n")
            );
        }
        assert_eq!(
            in_frontmatter("---\ntags: [films]\n---\n", "film", "x", "\n"),
            None
        );
        // A tag YAML would read as something else is quoted.
        assert_eq!(
            in_frontmatter("---\ntags: [a, film]\n---\n", "film", "2026", "\n").unwrap(),
            "---\ntags: [a, \"2026\"]\n---\n"
        );
    }

    #[test]
    fn queries_grants_and_links_follow() {
        assert_eq!(
            in_query("#Film  ana tag:film \"a #film b\" #films", "film", "movie").unwrap(),
            "#movie  ana tag:movie \"a #film b\" #films"
        );
        assert_eq!(in_query("film", "film", "movie"), None);
        assert_eq!(
            in_manifest(
                "{\"tag\": \"x\", \"reads\": [{ \"tag\" : \"#film\" }, {\"tag\":\"film\"}]}",
                "film",
                "movie"
            )
            .unwrap(),
            "{\"tag\": \"x\", \"reads\": [{ \"tag\" : \"#movie\" }, {\"tag\":\"movie\"}]}"
        );
        let views = [("Board".to_owned(), "Board 2".to_owned())];
        let moved = Moved {
            from: "tags/film.yaml",
            to: "tags/movie.yaml",
            tag_from: "film",
            tag_to: "movie",
            views: &views,
        };
        assert_eq!(
            in_links("![[tags/film.yaml#board]] [[tags/film|#film]] `[[tags/film.yaml]]` [[film]] [[tags/film.yaml|My films]]", &moved).unwrap(),
            "![[tags/movie.yaml#Board 2]] [[tags/movie|#movie]] `[[tags/film.yaml]]` [[film]] [[tags/movie.yaml|My films]]"
        );
        assert_eq!(
            in_links("| [[tags/film.yaml\\|My films]] |", &moved).unwrap(),
            "| [[tags/movie.yaml\\|My films]] |"
        );
        assert_eq!(in_links("[[film]]", &moved), None);
    }
}
