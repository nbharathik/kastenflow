//! An Evernote export (`.enex`), read for `pages`: each note with its text,
//! dates, tags and the files in it. With several notebooks, each is a folder.

use std::collections::{HashMap, HashSet};

use super::base64;
use super::enml::{Around, markdown};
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

/// What stands between `<name …>` and `</name>` from `from` on, and where it starts.
fn within<'a>(text: &'a str, name: &str, from: usize) -> Option<(usize, &'a str)> {
    let open = format!("<{name}");
    let mut at = from;
    loop {
        at += text.get(at..)?.find(&open)?;
        let after = &text[at + open.len()..];
        if after.starts_with(['>', ' ', '\n', '\r', '\t']) {
            break;
        }
        at += open.len();
    }
    let start = at + text[at..].find('>')? + 1;
    if text[..start].ends_with("/>") {
        return Some((start, ""));
    }
    let end = start + text[start..].find(&format!("</{name}>"))?;
    Some((start, &text[start..end]))
}

/// Everything between `<name>` and `</name>`, with where each starts.
fn each<'a>(text: &'a str, name: &'a str) -> impl Iterator<Item = (usize, &'a str)> {
    let mut from = 0;
    std::iter::from_fn(move || {
        let (start, inner) = within(text, name, from)?;
        from = start + inner.len();
        Some((start, inner))
    })
}

fn value(text: &str, name: &str) -> Option<String> {
    let (_, inner) = within(text, name, 0)?;
    let inner = decode(inner).trim().to_owned();
    (!inner.is_empty()).then_some(inner)
}

/// `20261002T091500Z` as milliseconds since 1970.
fn millis(stamp: &str) -> Option<u64> {
    let part = |from: usize, to: usize| stamp.get(from..to)?.parse::<i64>().ok();
    let (y, m, d) = (part(0, 4)?, part(4, 6)?, part(6, 8)?);
    let (h, min, s) = (part(9, 11)?, part(11, 13)?, part(13, 15)?);
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    // Days since 1970, counting years from March so leap days come last.
    let y = if m <= 2 { y - 1 } else { y };
    let year_day = (153 * ((m + 9) % 12) + 2) / 5 + d - 1;
    let days = 365 * y + y / 4 - y / 100 + y / 400 + year_day - 719_468;
    u64::try_from((days * 86_400 + h * 3_600 + min * 60 + s) * 1_000).ok()
}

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
    let books = loaded.iter().filter(|l| l.text.is_some()).count();
    let mut taken: HashSet<String> = HashSet::new();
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
        let folder = if books > 1 {
            format!("{}/", &file.rel[..file.rel.len() - ".enex".len()])
        } else {
            String::new()
        };
        let titles: HashSet<String> = each(&text, "note")
            .filter_map(|(_, note)| value(note, "title"))
            .map(|title| title.to_lowercase())
            .collect();
        for (at, raw) in each(&text, "note") {
            let title = value(raw, "title").unwrap_or_else(|| "Untitled".to_owned());
            let mut place = format!("{folder}{}", flat(&title));
            let base = place.clone();
            let created = value(raw, "created");
            if !taken.insert(place.to_lowercase()) {
                let when = created.clone().unwrap_or_default();
                place = (2..)
                    .map(|n| format!("{base} {when} {n}").replace("  ", " "))
                    .find(|key| taken.insert(key.to_lowercase()))
                    .unwrap_or_default();
            }
            let read = Raw {
                raw,
                at,
                place: &place,
                title: &title,
                file: &file,
            };
            let mut note = read.note(&titles, &mut out.files, warnings);
            note.place = base;
            out.notes.push(note);
        }
    }
    Ok(out)
}

/// One note of the export, as it is written there.
struct Raw<'a> {
    raw: &'a str,
    /// Where it starts in the file.
    at: usize,
    /// Its name among all the notes, by which it is known next time.
    place: &'a str,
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
        // The text comes first: what follows it may hold a file as big as it likes.
        let (start, content) = within(self.raw, "content", 0).unwrap_or((0, ""));
        let rest = &self.raw[start + content.len()..];
        let head = &self.raw[..start];
        let resources = self.resources(rest, start + content.len(), files);
        let content = content
            .trim()
            .trim_start_matches("<![CDATA[")
            .trim_end_matches("]]>")
            .replace("]]]]><![CDATA[>", "]]>");
        let find = |hash: &str| resources.get(hash).cloned();
        let around = Around {
            file: Some(&find),
            titles: Some(titles),
        };
        let shown = markdown(&content, &around);
        warnings.add_many(Warn::MissingFiles, self.place, shown.missing);
        warnings.add_many(Warn::Encrypted, self.place, shown.encrypted);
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
        // Exports differ in whether dates and tags come before or after the text.
        let about = rest.split("<resource>").next().unwrap_or("");
        let said = |name: &str| value(head, name).or_else(|| value(about, name));
        let mut text = String::new();
        if self.title.contains('/') {
            text = set_key(&text, "title", Some(self.title), "\n");
        }
        let mut note = Note {
            key: self.place.to_owned(),
            created: said("created").and_then(|t| millis(&t)),
            updated: said("updated").and_then(|t| millis(&t)),
            hash: content_hash(&format!("{head}{content}{about}")),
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
            let day = theirs.starts_with("reminder").then(|| {
                let digits = value
                    .get(..8)
                    .filter(|d| d.bytes().all(|b| b.is_ascii_digit()))?;
                Some(format!(
                    "{}-{}-{}",
                    &digits[..4],
                    &digits[4..6],
                    &digits[6..]
                ))
            });
            note.props
                .insert(ours.to_owned(), typed(&day.flatten().unwrap_or(value)));
        }
        note.tags = [head, about]
            .iter()
            .flat_map(|part| each(part, "tag"))
            .map(|(_, tag)| tag_of(&decode(tag)))
            .filter(|tag| !tag.is_empty())
            .collect();
        note.text = format!("{text}{body}");
        note
    }

    /// The note's files, each by the MD5 of its bytes.
    fn resources(
        &self,
        rest: &str,
        offset: usize,
        files: &mut Vec<Attachment>,
    ) -> HashMap<String, String> {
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
            let given =
                given.unwrap_or_else(|| format!("{}.{}", last_part(self.place), ending(&mime)));
            let (stem, ext) = given.rsplit_once('.').unwrap_or((&given, ending(&mime)));
            let name = (1..)
                .map(|n| match n {
                    1 => format!("{stem}.{ext}"),
                    n => format!("{stem} {n}.{ext}"),
                })
                .find(|name| names.insert(name.to_lowercase()))
                .unwrap_or_default();
            let rel = format!("{}/{name}", self.place);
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_evernotes_times() {
        assert_eq!(millis("19700102T000001Z"), Some(86_401_000));
        assert_eq!(millis("20240229T120000Z"), Some(1_709_208_000_000));
        assert_eq!(millis("soon"), None);
    }

    #[test]
    fn finds_what_is_between_tags() {
        let text =
            "<notes/><note><title>A</title></note><note a=\"1\"><title>B &amp; C</title></note>";
        let titles: Vec<_> = each(text, "note")
            .filter_map(|(_, n)| value(n, "title"))
            .collect();
        assert_eq!(titles, ["A", "B & C"]);
    }
}
