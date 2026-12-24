//! An Evernote export (`.enex`), read for `pages`: each note with its text,
//! dates, tags and the files in it. With several notebooks, each is a folder.

use std::collections::{HashMap, HashSet};

use super::base64;
use super::enml::{Around, markdown};
use super::evernote_tasks::{groups, with_places, without_tasks};
use super::evernote_xml::{each, millis, moment, value, within};
use super::folder::attachment;
use super::load::Loaded;
use super::markdown::link_path;
use super::md5::md5_hex;
use super::outline_text::{tag_of, typed};
use super::plan::{Attachment, Bytes, Gathered, Note, last_part};
use super::resolve::is_image;
use super::roam::flat;
use super::walk::SourceFile;
use super::warnings::{Warn, Warnings};
use crate::clip::decode;
use crate::error::{Error, Result};
use crate::frontmatter::set_key;
use crate::note::content_hash;

/// A file name's ending, by what kind of file it is.
fn ending(mime: &str) -> &str {
    match mime {
        "image/jpeg" => "jpg",
        "image/svg+xml" => "svg",
        "audio/mpeg" => "mp3",
        "text/plain" => "txt",
        _ => mime
            .rsplit('/')
            .next()
            .filter(|e| e.len() <= 5 && e.chars().all(|c| c.is_ascii_alphanumeric()))
            .unwrap_or("bin"),
    }
}

/// What a note says of itself beside its text, and the property it becomes.
const VALUES: [(&str, &str); 7] = [
    ("author", "author"),
    ("source-url", "url"),
    ("latitude", "latitude"),
    ("longitude", "longitude"),
    ("place-name", "place"),
    ("reminder-time", "reminder"),
    ("reminder-done-time", "reminder done"),
];

pub(crate) fn gather(loaded: Vec<Loaded>, warnings: &mut Warnings) -> Result<Gathered> {
    let mut out = Gathered::default();
    let several = loaded.iter().filter(|l| l.text.is_some()).count() > 1;
    let mut keys = Keys::of(&loaded);
    for Loaded { file, text } in loaded {
        let Some(text) = text else {
            out.files.push(attachment(&file));
            continue;
        };
        if !text.contains("<en-export") {
            return Err(Error::Invalid(format!(
                "{} is not an Evernote export",
                file.rel
            )));
        }
        let folder = if several {
            format!("{}/", &file.rel[..file.rel.len() - ".enex".len()])
        } else {
            String::new()
        };
        let titles: HashSet<String> = each(&text, "note")
            .map(|(_, raw)| Parts::of(raw).title().to_lowercase())
            .collect();
        for (at, raw) in each(&text, "note") {
            let parts = Parts::of(raw);
            let title = parts.title();
            let key = keys.take(&parts);
            warnings.call(&key, &title);
            let read = Raw {
                parts,
                at,
                key: &key,
                title: &title,
                file: &file,
            };
            let mut note = read.note(&titles, &mut out.files, warnings);
            note.place = format!("{folder}{}", flat(&title));
            out.notes.push(note);
        }
    }
    Ok(out)
}

/// A note as the export writes it: what is before its text, the text, and
/// what follows, which may hold files as big as they like.
struct Parts<'a> {
    head: &'a str,
    content: &'a str,
    rest: &'a str,
}

impl<'a> Parts<'a> {
    fn of(raw: &'a str) -> Parts<'a> {
        let (start, content) = within(raw, "content", 0).unwrap_or((0, ""));
        Parts {
            head: &raw[..start],
            content,
            rest: &raw[start + content.len()..],
        }
    }

    fn title(&self) -> String {
        self.said("title").unwrap_or_else(|| "Untitled".to_owned())
    }

    /// What it says of itself after the text, without its tasks, which have
    /// titles and dates of their own.
    fn about(&self) -> String {
        let about = self.rest.split("<resource>").next().unwrap_or("");
        without_tasks(about)
    }

    /// A value of the note. Exports differ in whether they come before or
    /// after the text.
    fn said(&self, name: &str) -> Option<String> {
        value(&without_tasks(self.head), name).or_else(|| value(&self.about(), name))
    }

    fn hash(&self) -> String {
        let tasks: String = each(self.rest, "task").map(|(_, task)| task).collect();
        let Parts { head, content, .. } = self;
        content_hash(&format!("{head}{content}{}{tasks}", self.about()))
    }
}

/// What each note is known by, the same in every export of it wherever it
/// stands: its title and when it was made. Two that share both are told apart
/// by what they hold.
struct Keys {
    count: HashMap<String, usize>,
    taken: HashSet<String>,
}

fn title_and_time(parts: &Parts) -> String {
    let made = parts.said("created").unwrap_or_default();
    format!("{} {made}", flat(&parts.title())).trim().to_owned()
}

impl Keys {
    fn of(loaded: &[Loaded]) -> Keys {
        let mut count = HashMap::new();
        for text in loaded.iter().filter_map(|l| l.text.as_ref()) {
            for (_, raw) in each(text, "note") {
                let key = title_and_time(&Parts::of(raw)).to_lowercase();
                *count.entry(key).or_default() += 1;
            }
        }
        Keys {
            count,
            taken: HashSet::new(),
        }
    }

    fn take(&mut self, parts: &Parts) -> String {
        let mut key = title_and_time(parts);
        if self.count.get(&key.to_lowercase()).is_some_and(|n| *n > 1) {
            key = format!("{key} {}", parts.hash());
        }
        (1..)
            .map(|n| match n {
                1 => key.clone(),
                n => format!("{key} {n}"),
            })
            .find(|key| self.taken.insert(key.to_lowercase()))
            .unwrap_or_default()
    }
}

/// One note of the export, and what it is called.
struct Raw<'a> {
    parts: Parts<'a>,
    /// Where it starts in the file.
    at: usize,
    /// What it is known by next time.
    key: &'a str,
    title: &'a str,
    file: &'a SourceFile,
}

impl Raw<'_> {
    fn note(
        &self,
        titles: &HashSet<String>,
        files: &mut Vec<Attachment>,
        warnings: &mut Warnings,
    ) -> Note {
        let resources = self.resources(files, warnings);
        let tasks = groups(self.parts.head, self.parts.rest);
        let content = with_places(
            &self
                .parts
                .content
                .trim()
                .trim_start_matches("<![CDATA[")
                .trim_end_matches("]]>")
                .replace("]]]]><![CDATA[>", "]]>"),
            &tasks,
        );
        let find = |hash: &str| resources.get(hash).cloned();
        let group = |id: &str| tasks.get(id).cloned();
        let around = Around {
            file: Some(&find),
            tasks: Some(&group),
            titles: Some(titles),
        };
        let shown = markdown(&content, &around);
        warnings.add_many(Warn::MissingFiles, self.key, shown.missing);
        warnings.add_many(Warn::Encrypted, self.key, shown.encrypted);
        let mut body = shown.text;
        // A picture the text does not show stands at its end, a file is linked there.
        let mut unseen: Vec<&String> = resources
            .iter()
            .filter(|(hash, _)| !shown.files.contains(hash))
            .map(|(_, rel)| rel)
            .collect();
        unseen.sort();
        for rel in unseen {
            let bang = if is_image(rel) { "!" } else { "" };
            let name = last_part(rel);
            body.push_str(&format!("\n{bang}[{name}]({})\n", link_path(rel)));
        }
        let said = |name: &str| self.parts.said(name);
        let mut text = String::new();
        if self.title.contains('/') {
            text = set_key(&text, "title", Some(self.title), "\n");
        }
        let mut note = Note {
            key: self.key.to_owned(),
            created: said("created").and_then(|t| millis(&t)),
            updated: said("updated").and_then(|t| millis(&t)),
            hash: self.parts.hash(),
            ..Note::default()
        };
        for (theirs, ours) in VALUES {
            let Some(value) = said(theirs) else {
                continue;
            };
            if ours == "url" {
                text = set_key(&text, "url", Some(&value), "\n");
                continue;
            }
            let value = match moment(&value).filter(|_| theirs.starts_with("reminder")) {
                Some((day, hour)) => {
                    let words = format!("{}: {ours} {day} {hour}", self.title);
                    warnings.add_words(Warn::DateDetails, self.key, words);
                    day
                }
                None => value,
            };
            note.props.insert(ours.to_owned(), typed(&value));
        }
        note.tags = [&without_tasks(self.parts.head), &self.parts.about()]
            .iter()
            .flat_map(|part| each(part, "tag").map(|(_, tag)| tag_of(&decode(tag))))
            .filter(|tag| !tag.is_empty())
            .collect();
        note.text = format!("{text}{body}");
        note
    }

    /// The note's files, each by the MD5 of its bytes.
    fn resources(
        &self,
        files: &mut Vec<Attachment>,
        warnings: &mut Warnings,
    ) -> HashMap<String, String> {
        let Parts {
            head,
            content,
            rest,
        } = self.parts;
        let offset = head.len() + content.len();
        let mut out = HashMap::new();
        let mut names: HashSet<String> = HashSet::new();
        for (from, raw) in each(rest, "resource") {
            let Some((start, data)) = within(raw, "data", 0) else {
                continue;
            };
            let after = &raw[start + data.len()..];
            let hash = md5_hex(&base64::decode(data));
            if out.contains_key(&hash) {
                continue;
            }
            let mime = value(after, "mime").unwrap_or_default();
            let given = value(after, "file-name").map(|name| flat(&name));
            let given = given.unwrap_or_else(|| format!("{}.{}", flat(self.title), ending(&mime)));
            let (stem, ext) = given.rsplit_once('.').unwrap_or((&given, ending(&mime)));
            let name = (1..)
                .map(|n| match n {
                    1 => format!("{stem}.{ext}"),
                    n => format!("{stem} {n}.{ext}"),
                })
                .find(|name| names.insert(name.to_lowercase()))
                .unwrap_or_default();
            let rel = format!("{}/{name}", self.key);
            warnings.call(&rel, &format!("{}: {name}", self.title));
            let begin = self.at + offset + from + start;
            files.push(Attachment {
                rel: rel.clone(),
                from: Bytes::Base64 {
                    file: self.file.abs.clone(),
                    start: begin,
                    end: begin + data.len(),
                },
            });
            out.insert(hash, rel);
        }
        out
    }
}
