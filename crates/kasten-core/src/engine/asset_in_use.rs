//! Whether anything in the vault still uses a file of `assets/` or
//! `sources/`, looked at when it matters: before the file goes to the trash, and when an export
//! says what it leaves behind. It looks wider than the "used in" of the
//! gallery (`asset_usage`), which lists pictures that are shown: a link to a
//! file, a cover in a page's head, a brand kit's logo and the input of an
//! animation are uses too. In doubt a file counts as used.

use std::collections::{BTreeMap, HashMap};
use std::fs;

use super::Kasten;
use super::ops::title_of;
use crate::assets::refs::{Ref, image_refs, resolve_link};
use crate::error::Result;
use crate::import::{Link, rewrite_links};
use crate::note_name::{ends_in, is_note};
use crate::sources::sidecar_of;

/// The files that can name one of these.
const TEXTS: [&str; 16] = [
    ".md", ".canvas", ".deck", ".yaml", ".yml", ".json", ".html", ".htm", ".css", ".js", ".mjs",
    ".svg", ".drawio", ".tex", ".txt", ".csv",
];

const ASSETS: &str = "assets/";
const FOLDERS: [&str; 2] = [ASSETS, "sources/"];

fn name_of(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// The path as an address writes it: spaces and every byte past ASCII escaped.
fn escaped(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for byte in path.bytes() {
        if byte.is_ascii_graphic() {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02x}"));
        }
    }
    out
}

/// The files that are asked about, by all the ways a text can name them. All in small letters.
struct Wanted<'a> {
    /// Its path, and which file it is.
    whole: Vec<(String, &'a str)>,
    /// The same without the ending, which LaTeX leaves out.
    stems: Vec<(String, &'a str)>,
    by_name: HashMap<String, Vec<&'a str>>,
}

impl<'a> Wanted<'a> {
    fn new(paths: &'a [String]) -> Wanted<'a> {
        let mut wanted = Wanted {
            whole: Vec::new(),
            stems: Vec::new(),
            by_name: HashMap::new(),
        };
        for path in paths {
            let lower = path.to_lowercase();
            let other = escaped(&lower);
            if other != lower {
                wanted.whole.push((other, path));
            }
            if let Some((stem, _)) = lower.rsplit_once('.') {
                wanted.stems.push((stem.to_owned(), path));
            }
            wanted
                .by_name
                .entry(name_of(&lower).to_owned())
                .or_default()
                .push(path);
            wanted.whole.push((lower, path));
        }
        wanted
    }

    /// The files that the text of the file at `at` names.
    fn named_in(&self, at: &str, text: &str) -> Vec<&'a str> {
        let mut found = Vec::new();
        let lower = text.to_lowercase();
        let latex = ends_in(at, ".tex");
        for (start, _) in FOLDERS.iter().flat_map(|dir| lower.match_indices(dir)) {
            let after = &lower[start..];
            let ways = self.whole.iter().chain(self.stems.iter().filter(|_| latex));
            found.extend(
                ways.filter(|(way, _)| after.starts_with(way.as_str()))
                    .map(|(_, path)| *path),
            );
        }
        // A file in `assets/` names its neighbours without the folder.
        if at.starts_with(ASSETS) {
            for (name, paths) in &self.by_name {
                if lower.contains(name.as_str()) {
                    found.extend(paths);
                }
            }
        }
        if is_note(at) {
            self.linked_in(at, text, &mut found);
        }
        found
    }

    /// The files a note shows or links to, by a path or by the name alone.
    fn linked_in(&self, at: &str, text: &str, found: &mut Vec<&'a str>) {
        let mut name = |target: &str| {
            if let Some(paths) = self.by_name.get(&name_of(target.trim()).to_lowercase()) {
                found.extend(paths);
            }
        };
        for shown in image_refs(at, text) {
            if let Ref::Name(target) = shown {
                name(&target);
            }
        }
        let mut linked = Vec::new();
        rewrite_links(text, |link| {
            match link {
                Link::Markdown { destination, .. } => linked.extend(resolve_link(at, destination)),
                Link::Wiki { target, .. } => name(target),
            }
            None
        });
        for path in linked {
            let lower = path.to_lowercase();
            let same = self.whole.iter().filter(|(way, _)| *way == lower);
            found.extend(same.map(|(_, path)| *path));
        }
    }
}

impl Kasten {
    /// Which of the files at `paths` something in the vault uses, and the
    /// title of the first that does. The files themselves are not asked, nor
    /// what describes them, the trash and the other hidden folders. `also`
    /// names more kinds of files to ask.
    pub(super) fn files_in_use(
        &self,
        paths: &[String],
        also: &[&str],
    ) -> Result<BTreeMap<String, String>> {
        let mut used: BTreeMap<String, String> = BTreeMap::new();
        if paths.is_empty() {
            return Ok(used);
        }
        let wanted = Wanted::new(paths);
        for file in self.vault.files_among(&[&TEXTS, also].concat())? {
            let Ok(bytes) = fs::read(self.vault.root().join(&file.path)) else {
                continue;
            };
            let text = String::from_utf8_lossy(&bytes);
            for path in wanted.named_in(&file.path, &text) {
                let own = file.path == path || sidecar_of(path).is_ok_and(|card| card == file.path);
                if !own && !used.contains_key(path) {
                    let by = title_of(&self.vault, &file.path);
                    used.insert(path.to_owned(), by);
                }
            }
        }
        Ok(used)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn named(at: &str, text: &str) -> usize {
        let paths = vec!["assets/trip/My Käse.png".to_owned()];
        Wanted::new(&paths).named_in(at, text).len()
    }

    #[test]
    fn a_file_is_found_however_it_is_named() {
        for (at, text) in [
            ("a.md", "---\ncover: assets/trip/My Käse.png\n---\n"),
            ("a/b.md", "[x](../assets/trip/My%20K%C3%A4se.png)"),
            ("a.md", "![[my käse.png|300]]"),
            ("a.md", "[[My Käse.png]]"),
            ("a.deck", "{\"src\": \"assets/trip/My Käse.png\"}"),
            ("a.tex", "\\includegraphics{../assets/trip/My Käse}"),
            ("assets/trip/site.html", "<img src=\"My Käse.png\">"),
        ] {
            assert!(named(at, text) > 0, "{at}: {text}");
        }
        for (at, text) in [
            ("a.md", "My Käse.png is a nice name"),
            ("a.md", "![x](assets/other/My Käse.png)"),
            ("a.deck", "{\"src\": \"assets/trip/My Käse\"}"),
        ] {
            assert_eq!(named(at, text), 0, "{at}: {text}");
        }
    }
}
