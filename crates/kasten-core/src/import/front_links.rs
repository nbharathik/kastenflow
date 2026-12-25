//! Links in a note's properties (`related: "[[Ideas]]"`, `cover: my plan.png`)
//! follow what they point at, as those in its text do. A line whose link
//! cannot be written there stays as it is, and is told of.

use std::borrow::Cow;

use serde_json::Value;

use super::markdown::{Link, relative, rewrite_links, wiki_link};
use super::plan::{Note, last_part};
use super::resolve::{Resolver, Target, is_image};
use super::warnings::{Warn, Warnings};
use crate::frontmatter::{split, yaml_ok};

/// Keys whose value names the note itself, not another one.
const NAMES: [&str; 4] = ["title", "aliases", "alias", "tags"];

/// `note`, which will be at vault path `at`, with the links in its properties
/// pointing where things went.
pub(super) fn with_links<'a>(
    note: &'a Note,
    at: &str,
    resolver: &Resolver,
    warnings: &mut Warnings,
) -> Cow<'a, Note> {
    let parts = split(&note.text);
    let linked = |value: &Value| value.to_string().contains("[[");
    let front =
        (parts.prefix.contains("[[") || parts.prefix.contains("cover:")) && yaml_ok(parts.prefix);
    if !front && !note.props.values().any(linked) {
        return Cow::Borrowed(note);
    }
    let there = Place {
        at,
        folder: &note.folder,
        resolver,
    };
    let mut out = note.clone();
    if front {
        let (prefix, left) = there.front(parts.prefix);
        out.text = format!("{prefix}{}", parts.body);
        warnings.add_many(Warn::PropertyLinks, &note.key, left);
    }
    for value in out.props.values_mut() {
        there.value(value);
    }
    Cow::Owned(out)
}

/// Where a note's links are read from, and where the note goes.
struct Place<'a> {
    at: &'a str,
    folder: &'a str,
    resolver: &'a Resolver,
}

impl Place<'_> {
    /// The frontmatter with its links followed, and how many lines could not be.
    fn front(&self, prefix: &str) -> (String, usize) {
        let mut lines: Vec<String> = prefix.split_inclusive('\n').map(str::to_owned).collect();
        let mut left = 0;
        let mut key = String::new();
        for i in 1..lines.len() {
            let old = lines[i].clone();
            if let Some(name) = key_of(&old) {
                key = name.to_lowercase();
            }
            if NAMES.contains(&key.as_str()) {
                continue;
            }
            let new = self.line(&old, &key);
            if new == old {
                continue;
            }
            lines[i] = new;
            if !yaml_ok(&lines.concat()) {
                lines[i] = old;
                left += 1;
            }
        }
        (lines.concat(), left)
    }

    fn line(&self, line: &str, key: &str) -> String {
        if key == "cover"
            && let Some(new) = self.cover(line)
        {
            return new;
        }
        if !line.contains("[[") {
            return line.to_owned();
        }
        let quote = line.chars().find(|c| matches!(c, '"' | '\''));
        let alone = value_of(line).starts_with("[[") && value_of(line).ends_with("]]");
        rewrite_links(line, |link| {
            let new = self.link(link)?;
            Some(match quote {
                Some('"') => new.replace('\\', "\\\\").replace('"', "\\\""),
                Some(_) => new.replace('\'', "''"),
                // Without quotes YAML reads a link as a list in a list.
                None if alone => format!("\"{}\"", new.replace('\\', "\\\\").replace('"', "\\\"")),
                None => new,
            })
        })
    }

    /// A cover's picture, by link or by its path, as a page keeps it.
    fn cover(&self, line: &str) -> Option<String> {
        let value = value_of(line);
        let bare = value.trim_matches(['"', '\'']);
        let named = bare.trim_start_matches('!');
        let found = match named.strip_prefix("[[").and_then(|n| n.strip_suffix("]]")) {
            Some(name) => self
                .resolver
                .wiki(name.split('|').next().unwrap_or(name), self.folder),
            None => self.resolver.markdown(bare, self.folder),
        };
        match found? {
            Target::File(path) if is_image(path) => {
                Some(line.replacen(value, &format!("\"{}\"", relative(self.at, path)), 1))
            }
            _ => None,
        }
    }

    fn link(&self, link: &Link) -> Option<String> {
        let Link::Wiki {
            embed,
            target,
            heading,
            alias,
            ..
        } = link
        else {
            return None;
        };
        match self.resolver.wiki(target, self.folder)? {
            Target::Note(title) => Some(wiki_link(
                *embed,
                title,
                heading.as_deref(),
                alias.as_deref(),
                false,
            )),
            Target::File(path) | Target::Board(path) => {
                let name = alias.as_deref().unwrap_or(last_part(target.trim()));
                Some(format!("[{name}]({})", relative(self.at, path)))
            }
        }
    }

    fn value(&self, value: &mut Value) {
        match value {
            Value::String(text) if text.contains("[[") => {
                *text = rewrite_links(text, |link| self.link(link));
            }
            Value::Array(all) => all.iter_mut().for_each(|one| self.value(one)),
            _ => {}
        }
    }
}

/// The key a line of frontmatter starts, if it starts one.
fn key_of(line: &str) -> Option<&str> {
    let (key, rest) = line.split_once(':')?;
    let plain = !key.is_empty() && !key.starts_with([' ', '\t', '-', '#', '"', '\'']);
    (plain && rest.starts_with(char::is_whitespace)).then_some(key)
}

/// What a line holds after its key or its dash.
fn value_of(line: &str) -> &str {
    let rest = match key_of(line) {
        Some(key) => &line[key.len() + 1..],
        None => line.trim_start().strip_prefix("- ").unwrap_or(line),
    };
    rest.trim()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn front(yaml: &str) -> (String, usize) {
        let mut resolver = Resolver::default();
        resolver.add_note("Notes/Ideas", "Ideas (Notes)");
        resolver.add_note("Said", "The \"best\" one");
        resolver.add_file("Files/my plan.png", "assets/x/my-plan.png");
        let place = Place {
            at: "projects/x/pages/a.md",
            folder: "",
            resolver: &resolver,
        };
        let (text, left) = place.front(&format!("---\n{yaml}---\n"));
        let text = text.trim_start_matches("---\n").trim_end_matches("---\n");
        (text.to_owned(), left)
    }

    #[test]
    fn links_in_properties_follow_where_things_went() {
        for (before, after) in [
            (
                "related: \"[[Notes/Ideas]]\" # mine\n",
                "related: \"[[Ideas (Notes)]]\" # mine\n",
            ),
            (
                "up:\n  - \"[[Ideas|the idea]]\"\n  - [[Said]]\n",
                "up:\n  - \"[[Ideas (Notes)|the idea]]\"\n  - \"[[The \\\"best\\\" one]]\"\n",
            ),
            (
                "cover: \"[[Files/my plan.png]]\"\n",
                "cover: \"../../../assets/x/my-plan.png\"\n",
            ),
            (
                "cover: Files/my plan.png\n",
                "cover: \"../../../assets/x/my-plan.png\"\n",
            ),
            (
                "plan: '[[my plan.png]]'\n",
                "plan: '[my plan.png](../../../assets/x/my-plan.png)'\n",
            ),
        ] {
            assert_eq!(front(before), (after.to_owned(), 0));
        }
        for same in [
            "related: \"[[Nowhere]]\"\n",
            "cover: https://example.com/a.png\n",
            "title: \"[[Notes/Ideas]]\"\n",
        ] {
            assert_eq!(front(same), (same.to_owned(), 0));
        }
    }
}
