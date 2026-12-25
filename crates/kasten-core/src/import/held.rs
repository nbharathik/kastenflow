//! Pictures written inside a note's own text (`data:image/png;base64,…`),
//! as Apple Notes' exporters keep them: each becomes a file beside the note.

use super::markdown::link_path;
use super::plan::{Attachment, Bytes, last_part};
use super::walk::{SourceFile, stem_of};

const START: &str = "data:image/";
const MARK: &str = ";base64,";
/// The longest kind of picture (`svg+xml`), with room to spare, in bytes.
const LONGEST_KIND: usize = 11;

fn extension(kind: &str) -> &str {
    match kind {
        "jpeg" => "jpg",
        "svg+xml" => "svg",
        other => other,
    }
}

/// `text` with its pictures as links to files of their own, and those files.
pub(crate) fn pictures(file: &SourceFile, text: String) -> (String, Vec<Attachment>) {
    // The places are those of the file's bytes, so the text must be the file as it is.
    if !text.contains(START) || file.size != text.len() as u64 {
        return (text, Vec::new());
    }
    let mut out = String::with_capacity(text.len() / 4);
    let mut files = Vec::new();
    let mut from = 0;
    while let Some(found) = text[from..].find(START) {
        let at = from + found;
        let after = &text[at + START.len()..];
        // The kind is a short word: the rest of a long text is not looked through for each start.
        let near = &after[..after.floor_char_boundary(LONGEST_KIND + MARK.len())];
        let head = near.find(MARK).filter(|&end| {
            let kind = &after[..end];
            kind.chars().all(|c| c.is_ascii_alphanumeric() || c == '+')
        });
        let Some(head) = head else {
            out.push_str(&text[from..at + START.len()]);
            from = at + START.len();
            continue;
        };
        let start = at + START.len() + head + MARK.len();
        let held = text[start..]
            .bytes()
            .take_while(|b| b.is_ascii_alphanumeric() || b"+/=\r\n".contains(b))
            .count();
        let stem = stem_of(last_part(&file.rel));
        let name = format!("{stem} {}.{}", files.len() + 1, extension(&after[..head]));
        out.push_str(&text[from..at]);
        out.push_str(&link_path(&name));
        let rel = match file.folder() {
            "" => name,
            folder => format!("{folder}/{name}"),
        };
        files.push(Attachment {
            rel,
            from: Bytes::Base64 {
                file: file.abs.clone(),
                start,
                end: start + held,
            },
        });
        from = start + held;
    }
    out.push_str(&text[from..]);
    (out, files)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picture_in_the_text_becomes_a_file_beside_it() {
        let text = "a ![x](data:image/jpeg;base64,AAAA) data:image/ and <img src=\"data:image/png;base64,BB\n==\">";
        let file = SourceFile {
            rel: "Trips/Lake (1).md".into(),
            size: text.len() as u64,
            ..SourceFile::default()
        };
        let (out, files) = pictures(&file, text.to_owned());
        assert_eq!(
            out,
            "a ![x](Lake%20%281%29%201.jpg) data:image/ and <img src=\"Lake%20%281%29%202.png\">"
        );
        let held = |i: usize| match &files[i].from {
            Bytes::Base64 { start, end, .. } => &text[*start..*end],
            Bytes::File(_) => "",
        };
        assert_eq!((held(0), held(1)), ("AAAA", "BB\n=="));
        assert_eq!(files[0].rel, "Trips/Lake (1) 1.jpg");
    }

    #[test]
    fn many_starts_of_pictures_that_are_none_are_passed_over_quickly() {
        let text = "data:image/".repeat(40_000);
        let file = SourceFile {
            rel: "a.md".into(),
            size: text.len() as u64,
            ..SourceFile::default()
        };
        let started = std::time::Instant::now();
        let (out, files) = pictures(&file, text.clone());
        assert!(out == text && files.is_empty());
        assert!(started.elapsed().as_secs() < 5, "{:?}", started.elapsed());
    }
}
