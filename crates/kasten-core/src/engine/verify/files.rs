//! The files a page names, for `verify`: a picture or a PDF that a wiki link
//! names is found by its path or by its file name alone, as the page shows
//! it, and a picture that is not there any more is reported.

use std::collections::HashSet;

use super::{Kasten, Problem, problem};
use crate::assets::refs::Ref;
use crate::error::Result;

/// The endings of files a page names by a wiki link, beside pictures.
const FILES: [&str; 12] = [
    ".pdf", ".txt", ".csv", ".docx", ".xlsx", ".pptx", ".zip", ".mp3", ".m4a", ".wav", ".mp4",
    ".mov",
];

/// Every file of the vault, to look one up as links do: whatever the case.
pub(super) struct Files {
    paths: HashSet<String>,
    names: HashSet<String>,
}

impl Files {
    pub(super) fn new(every: &[String]) -> Files {
        let paths: HashSet<String> = every.iter().map(|path| path.to_lowercase()).collect();
        let names = paths
            .iter()
            .map(|path| path.rsplit('/').next().unwrap_or(path).to_owned())
            .collect();
        Files { paths, names }
    }

    /// Whether a wiki link to `target` names one of them.
    pub(super) fn has(&self, target: &str) -> bool {
        let target = target.trim().trim_start_matches('/').to_lowercase();
        self.paths.contains(&target) || self.names.contains(&target)
    }
}

/// Whether `target` is the name of a file, not the title of a note.
pub(super) fn names_a_file(target: &str) -> bool {
    let target = target.trim().to_lowercase();
    slides_assets::is_picture_name(&target) || FILES.iter().any(|end| target.ends_with(end))
}

impl Kasten {
    /// The pictures that notes show by their path (`![](…)`, `<img>`) and
    /// that are not there. Those of a wiki link are in the links already.
    pub(super) fn missing_pictures(&self, files: &Files) -> Result<Vec<Problem>> {
        let mut out = Vec::new();
        for (file, note) in self.note_refs()? {
            if crate::vault::in_templates(&file.path) {
                continue;
            }
            let mut said = HashSet::new();
            for found in &note.refs {
                let Ref::Path(path) = found else { continue };
                // A picture from the web has no path in the vault.
                if path.is_empty() || files.has(path) || !said.insert(path) {
                    continue;
                }
                out.push(problem(
                    "note-image",
                    Some(&file.path),
                    format!("Picture is missing: {path}"),
                ));
            }
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_a_file_by_its_path_or_its_name() {
        let files = Files::new(&["assets/Pic.png".to_owned(), "sources/p.pdf".to_owned()]);
        for there in ["pic.PNG", "assets/pic.png", "/assets/Pic.png", "p.pdf"] {
            assert!(files.has(there), "{there}");
        }
        assert!(!files.has("other/pic.png"));
        assert!(names_a_file("Scan.PDF") && names_a_file("a.webp"));
        assert!(!names_a_file("Version 1.2") && !names_a_file("Mr. Smith"));
    }
}
