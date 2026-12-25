//! An Obsidian vault, or any folder of Markdown, read for `pages`: its notes
//! under their folders, its daily notes as days, its canvases and files.
//! Outside Obsidian, notes kept as plain text, as HTML (Apple Notes) or as a
//! TextBundle (Bear: a folder with `text.md` and its pictures) are notes too.

use std::path::Path;

use super::ImportKind;
use super::days::DailyNotes;
use super::enml::html_markdown;
use super::held::pictures;
use super::html_more::more_than_text;
use super::load::Loaded;
use super::markdown::link_path;
use super::mend::mended;
use super::plan::{Attachment, Board, Bytes, Gathered, Note, last_part, parent_folder};
use super::walk::SourceFile;
use super::warnings::{Warn, Warnings};
use crate::frontmatter::split;
use crate::note::content_hash;

/// A TextBundle's folder, if the file is in one.
fn bundle_of(rel: &str) -> Option<&str> {
    let folder = parent_folder(rel);
    let mut at = folder;
    while !at.is_empty() {
        if last_part(at).to_lowercase().ends_with(".textbundle") {
            return Some(at);
        }
        at = parent_folder(at);
    }
    None
}

/// Files that only the other app reads, kept but named.
fn foreign(ext: &str) -> bool {
    matches!(ext, "base" | "excalidraw" | "edn" | "org")
}

/// An Excalidraw drawing is a note only in name.
fn is_drawing(file: &SourceFile, text: &str) -> bool {
    file.rel.to_lowercase().ends_with(".excalidraw.md")
        || split(text).prefix.contains("excalidraw-plugin:")
}

/// A hashtag of several words, as Bear writes it: `#two words#`.
fn wide_tags(body: &str) -> Vec<String> {
    let mut out = Vec::new();
    super::prose::map_prose(body, |text| {
        let mut rest = text;
        while let Some(at) = rest.find('#') {
            let starts = at == 0 || rest[..at].ends_with(char::is_whitespace);
            let after = &rest[at + 1..];
            let end = after.find('#').filter(|&end| {
                let tag = &after[..end];
                starts
                    && tag.contains(' ')
                    && tag.trim() == tag
                    && tag.starts_with(char::is_alphanumeric)
                    && after[end + 1..]
                        .chars()
                        .next()
                        .is_none_or(char::is_whitespace)
            });
            match end {
                Some(end) => {
                    out.push(
                        after[..end]
                            .split_whitespace()
                            .collect::<Vec<_>>()
                            .join("-"),
                    );
                    rest = &after[end + 1..];
                }
                None => rest = after,
            }
        }
        text.to_owned()
    });
    out
}

pub(crate) fn gather(
    root: &Path,
    kind: ImportKind,
    loaded: Vec<Loaded>,
    warnings: &mut Warnings,
) -> Gathered {
    let daily = DailyNotes::read(root);
    let mut out = Gathered::default();
    for Loaded { file, text } in loaded {
        let bundle = bundle_of(&file.rel).map(str::to_owned);
        let ext = file.ext();
        let Some(text) = text else {
            // A TextBundle's own description of itself.
            if bundle.is_some() && last_part(&file.rel) == "info.json" {
                continue;
            }
            if foreign(&ext) {
                warnings.add(Warn::OtherFormats, &file.rel);
            }
            out.files.push(attachment(&file));
            continue;
        };
        if ext == "canvas" {
            out.boards.push(Board {
                rel: file.rel,
                text,
            });
            continue;
        }
        if is_drawing(&file, &text) {
            warnings.add(Warn::OtherFormats, &file.rel);
            out.files.push(attachment(&file));
            continue;
        }
        let hash = content_hash(&text);
        let (text, held) = pictures(&file, text);
        out.files.extend(held);
        let html = matches!(ext.as_str(), "html" | "htm");
        let text = if html {
            let mut page = html_markdown(&text);
            if more_than_text(&text) {
                if page.trim().is_empty() {
                    out.files.push(attachment(&file));
                    continue;
                }
                let kept = original(&file, warnings);
                let name = last_part(&kept.rel);
                page.push_str(&format!("\n[{name}]({})\n", link_path(name)));
                out.files.push(kept);
            }
            page
        } else {
            text
        };
        let parts = split(&text);
        let body = mended(parts.body, &file.rel, warnings);
        let tags = if bundle.is_some() {
            wide_tags(&body)
        } else {
            Vec::new()
        };
        let folder = file.folder().to_owned();
        let place = match &bundle {
            Some(bundle) => {
                let name = last_part(bundle);
                let name = &name[..name.len() - ".textbundle".len()];
                match parent_folder(bundle) {
                    "" => name.to_owned(),
                    folder => format!("{folder}/{name}"),
                }
            }
            None => file.rel[..file.rel.len() - ext.len() - 1].to_owned(),
        };
        out.notes.push(Note {
            day: (kind != ImportKind::Markdown || !html)
                .then(|| daily.date_of(&file.rel))
                .flatten(),
            place,
            folder,
            text: format!("{}{body}", parts.prefix),
            updated: file.modified,
            key: file.rel,
            tags,
            hash,
            ..Note::default()
        });
    }
    out
}

/// A page of HTML as the file it is, beside the page made of it.
fn original(file: &SourceFile, warnings: &mut Warnings) -> Attachment {
    warnings.add(Warn::MoreThanText, &file.rel);
    let at = file.rel.len() - file.ext().len() - 1;
    Attachment {
        rel: format!("{} (original){}", &file.rel[..at], &file.rel[at..]),
        from: Bytes::File(file.abs.clone()),
    }
}

pub(crate) fn attachment(file: &SourceFile) -> Attachment {
    Attachment {
        rel: file.rel.clone(),
        from: Bytes::File(file.abs.clone()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_bears_tags_of_several_words() {
        assert_eq!(
            wide_tags("#garden plans# and #one, a # b# and #work\n# Head #\n"),
            ["garden-plans"]
        );
        assert_eq!(
            bundle_of("Bear/Trip.textbundle/assets/a.png"),
            Some("Bear/Trip.textbundle")
        );
        assert_eq!(bundle_of("Bear/a.png"), None);
    }
}
