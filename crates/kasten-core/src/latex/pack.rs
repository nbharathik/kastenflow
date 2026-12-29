//! Packing a paper to hand in: which files of its folder it uses, the works
//! it cites, and what a publisher would send back (a citation without a work,
//! a reference to nothing, a picture that is not there). It reads the text as
//! `map` does and does not run TeX: a file named by a macro is found by its
//! name anywhere in the text, so the pack holds a file too many sooner than
//! one too few. Nothing here writes; the copies are made in memory.

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use serde::Serialize;

use super::map::{commands, is_cite, is_ref, tex_name, uncommented};
use crate::bib::copy::pick;

/// What is looked at before a paper is handed in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Matter {
    /// A file the text asks for that is not there.
    MissingFile,
    /// A citation without a work.
    Citation,
    /// A reference to a label nothing has.
    Reference,
    /// A note to oneself (`TODO`, `\todo`).
    Todo,
    /// A font of this computer.
    Font,
}

/// Something to look at, and where.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    pub matter: Matter,
    /// What it is about: the key, the label, the file, the words of the note.
    pub what: String,
    pub file: String,
    pub line: usize,
}

/// A file of the pack.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Inside {
    pub name: String,
    pub bytes: u64,
}

/// What a pack holds and what there is to say of it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackReport {
    pub files: Vec<Inside>,
    /// Files of the folder that stay out: nothing asks for them.
    pub left_out: Vec<String>,
    pub findings: Vec<Finding>,
    /// Lines with a comment in the texts that go in.
    pub comments: usize,
    /// Works cited, and works in the bibliography.
    pub cited: usize,
    pub works: usize,
}

/// A file of the pack as it is to be written.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Content {
    /// The file of the folder, byte for byte.
    AsItIs,
    /// Another text: a bibliography cut to the works cited, a text without its comments.
    Text(String),
}

/// What packing starts from.
pub struct PackSource<'a> {
    /// The root file, relative to the folder.
    pub main: &'a str,
    /// The files of the folder with their sizes.
    pub files: &'a BTreeMap<String, u64>,
    /// The text of a file, none for one that is not text or not there.
    pub text: &'a dyn Fn(&str) -> Option<String>,
    /// Files the last build read, when a record of it is there.
    pub used: &'a BTreeSet<String>,
    /// Leave the comments out of the copies.
    pub without_comments: bool,
}

/// The files of a pack by name, and the report.
#[derive(Debug, Default)]
pub struct Pack {
    pub files: BTreeMap<String, Content>,
    pub report: PackReport,
}

const PICTURES: [&str; 6] = ["pdf", "png", "jpg", "jpeg", "eps", "svg"];
/// Texts that may ask for more files.
const READ: [&str; 6] = [".tex", ".sty", ".cls", ".ltx", ".tikz", ".pgf"];
/// Parts whose words are shown as they are.
const AS_WRITTEN: [&str; 5] = [
    "verbatim",
    "Verbatim",
    "lstlisting",
    "minted",
    "filecontents",
];
/// Files that are never part of a paper.
const NEVER: [&str; 2] = [super::CONFIG_FILE, ".DS_Store"];

/// The environment `line` opens in which a `%` is a letter.
fn opens(line: &str) -> Option<&'static str> {
    AS_WRITTEN
        .into_iter()
        .find(|name| line.contains(&format!("\\begin{{{name}")))
}

/// Each line of `text` with whether it is shown as written.
fn lines_of(text: &str) -> Vec<(&str, bool)> {
    let mut within: Option<&'static str> = None;
    text.split_inclusive('\n')
        .map(|line| {
            if let Some(name) = within {
                if line.contains(&format!("\\end{{{name}")) {
                    within = None;
                }
                return (line, true);
            }
            within = opens(line);
            if within.is_some_and(|name| line.contains(&format!("\\end{{{name}"))) {
                within = None;
            }
            (line, false)
        })
        .collect()
}

/// The text TeX reads commands from: no comments, and nothing that is shown as written. Lines stay where they are.
fn bare(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for (line, written) in lines_of(text) {
        if !written {
            out.push_str(uncommented(line).trim_end_matches(['\n', '\r']));
        }
        out.push('\n');
    }
    out
}

/// Whether the comment of `line` (with its `%` at `at`) is one: a `%` in a web address is part of it.
fn is_comment(line: &str, at: usize) -> bool {
    let before = &line[..at];
    !["\\url{", "\\href{", "\\path{"].iter().any(|open| {
        before
            .rfind(open)
            .is_some_and(|i| !before[i..].contains('}'))
    })
}

/// The comment of a line, when it has one with words that are not for a program.
fn comment_of(line: &str) -> Option<&str> {
    let at = uncommented(line).len();
    let said = line.get(at + 1..)?.trim();
    let magic = said
        .trim_start_matches(['!', ' '])
        .to_ascii_lowercase()
        .starts_with("tex ");
    (is_comment(line, at) && !magic && said.contains(char::is_alphanumeric)).then_some(said)
}

/// `text` without its comments. The `%` at the end of a line of text stays: it keeps the line's end from being a space.
pub fn without_comments(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for (line, written) in lines_of(text) {
        let kept = uncommented(line);
        if written || comment_of(line).is_none() {
            out.push_str(line);
        } else if !kept.trim().is_empty() {
            out.push_str(kept);
            out.push('%');
            out.push_str(if line.ends_with("\r\n") { "\r\n" } else { "\n" });
        }
    }
    out
}

/// A note to oneself in a comment.
fn is_todo(words: &str) -> bool {
    words
        .split(|c: char| !c.is_ascii_alphabetic())
        .any(|w| matches!(w, "TODO" | "FIXME" | "XXX"))
}

/// The folders of `\graphicspath{{a/}{b/}}`.
fn picture_folders(text: &str) -> Vec<String> {
    let mut found = vec![String::new()];
    for (_, rest) in text
        .match_indices("\\graphicspath")
        .map(|(i, m)| (i, &text[i + m.len()..]))
    {
        let Some(list) = rest.trim_start().strip_prefix('{') else {
            continue;
        };
        for part in list.split("}}").next().unwrap_or("").split('{').skip(1) {
            let folder = part.trim_end_matches('}').trim().trim_start_matches("./");
            found.push(folder.to_owned());
        }
    }
    found
}

/// What is asked for by the texts read so far.
#[derive(Default)]
struct Asked {
    keys: BTreeMap<String, (String, usize)>,
    every_work: bool,
    labels: BTreeSet<String>,
    referred: BTreeMap<String, (String, usize)>,
    works: BTreeSet<String>,
    bibs: BTreeSet<String>,
    items: bool,
}

struct Packer<'a> {
    from: &'a PackSource<'a>,
    asked: Asked,
    pack: Pack,
    todo: VecDeque<String>,
    folders: Vec<String>,
    /// The texts that were read, for names a macro builds a path from.
    read: String,
}

impl Packer<'_> {
    fn has(&self, name: &str) -> bool {
        self.from.files.contains_key(name)
    }

    fn take(&mut self, name: &str) {
        if self
            .pack
            .files
            .insert(name.to_owned(), Content::AsItIs)
            .is_none()
            && READ.iter().any(|ending| name.ends_with(ending))
        {
            self.todo.push_back(name.to_owned());
        }
    }

    /// Takes the first of `names` that is there; false when none is.
    fn take_first(&mut self, names: &[String]) -> bool {
        let found = names.iter().find(|name| self.has(name)).cloned();
        if let Some(name) = &found {
            self.take(name);
        }
        found.is_some()
    }

    fn find(&mut self, matter: Matter, what: &str, file: &str, line: usize) {
        let finding = Finding {
            matter,
            what: what.to_owned(),
            file: file.to_owned(),
            line,
        };
        if !self.pack.report.findings.contains(&finding) {
            self.pack.report.findings.push(finding);
        }
    }

    fn picture(&mut self, name: &str, file: &str, line: usize) {
        let name = name.trim().trim_matches('"').trim_start_matches("./");
        // A name that is built by a macro is found by the search over all texts, if at all.
        if name.is_empty() || name.contains(['#', '\\']) || name.starts_with("example-") {
            return;
        }
        let mut names = Vec::new();
        for folder in &self.folders {
            names.push(format!("{folder}{name}"));
            names.extend(
                PICTURES
                    .iter()
                    .map(|ending| format!("{folder}{name}.{ending}")),
            );
        }
        if !self.take_first(&names) {
            self.find(Matter::MissingFile, name, file, line);
        }
    }

    fn command(&mut self, name: &str, arg: &str, file: &str, line: usize) {
        let each = || arg.split(',').map(str::trim).filter(|s| !s.is_empty());
        match name {
            "input" | "include" | "subfile" | "InputIfFileExists" => {
                let wanted = tex_name(arg);
                let there =
                    self.take_first(&[wanted, arg.trim().trim_start_matches("./").to_owned()]);
                if !there && name != "InputIfFileExists" && !arg.contains(['#', '\\']) {
                    self.find(Matter::MissingFile, arg.trim(), file, line);
                }
            }
            "includegraphics" | "includesvg" | "includepdf" => self.picture(arg, file, line),
            "documentclass" | "LoadClass" => _ = self.take_first(&[format!("{}.cls", arg.trim())]),
            "usepackage" | "RequirePackage" => {
                for package in each() {
                    self.take_first(&[format!("{package}.sty")]);
                }
            }
            "bibliographystyle" => _ = self.take_first(&[format!("{}.bst", arg.trim())]),
            "bibliography" | "addbibresource" => {
                for bib in each() {
                    let bib = format!(
                        "{}.bib",
                        bib.trim_end_matches(".bib").trim_start_matches("./")
                    );
                    if self.has(&bib) {
                        self.asked.bibs.insert(bib);
                    } else {
                        self.find(Matter::MissingFile, &bib, file, line);
                    }
                }
            }
            "bibitem" => {
                self.asked.items = true;
                self.asked.works.insert(arg.trim().to_owned());
            }
            "label" => _ = self.asked.labels.insert(arg.trim().to_owned()),
            "todo" => self.find(Matter::Todo, arg.trim(), file, line),
            "setmainfont" | "setsansfont" | "setmonofont" | "setmathfont" | "fontspec" => {
                let font = arg.trim();
                let own = [
                    font.to_owned(),
                    format!("{font}.ttf"),
                    format!("{font}.otf"),
                ];
                if !font.is_empty() && !self.take_first(&own) {
                    self.find(Matter::Font, font, file, line);
                }
            }
            _ if is_ref(name) => {
                for label in each() {
                    let at = (file.to_owned(), line);
                    self.asked.referred.entry(label.to_owned()).or_insert(at);
                }
            }
            _ if is_cite(name) => {
                for key in each() {
                    if key == "*" {
                        self.asked.every_work = true;
                    } else if !key.contains(['#', '\\']) {
                        let at = (file.to_owned(), line);
                        self.asked.keys.entry(key.to_owned()).or_insert(at);
                    }
                }
            }
            _ => {}
        }
    }

    fn read_text(&mut self, name: &str) {
        let Some(text) = (self.from.text)(name) else {
            return;
        };
        let plain = bare(&text);
        self.folders.extend(picture_folders(&plain));
        let line_at = |part: &str| {
            let offset = part.as_ptr() as usize - plain.as_ptr() as usize;
            plain[..offset].matches('\n').count() + 1
        };
        for (command, arg) in commands(&plain) {
            self.command(command, arg, name, line_at(command));
        }
        // The comments of the paper's own texts; those of a class or a package are its author's.
        if name.ends_with(".tex") {
            for (i, (line, written)) in lines_of(&text).into_iter().enumerate() {
                if let Some(words) = comment_of(line).filter(|_| !written) {
                    self.pack.report.comments += 1;
                    if is_todo(words) {
                        self.find(Matter::Todo, words, name, i + 1);
                    }
                }
            }
            if self.from.without_comments {
                let kept = without_comments(&text);
                if kept != text {
                    self.pack.files.insert(name.to_owned(), Content::Text(kept));
                }
            }
        }
        self.read.push_str(&plain);
    }

    fn read_all(&mut self) {
        while let Some(name) = self.todo.pop_front() {
            self.read_text(&name);
        }
    }

    /// Files no command asks for by itself, but whose name is in the text: a table of numbers, a listing, a part a macro reads.
    fn take_named(&mut self) {
        loop {
            let named: Vec<String> = self
                .from
                .files
                .keys()
                .filter(|name| !self.pack.files.contains_key(*name) && !name.ends_with(".bib"))
                .filter(|name| !NEVER.iter().any(|never| name.ends_with(never)))
                .filter(|name| self.from.used.contains(*name) || self.read.contains(name.as_str()))
                .cloned()
                .collect();
            if named.is_empty() {
                return;
            }
            for name in &named {
                self.take(name);
            }
            self.read_all();
        }
    }

    /// The works cited, each bibliography cut to them, and the citations that name none.
    fn bibliographies(&mut self) {
        let mut keys: Vec<String> = self.asked.keys.keys().cloned().collect();
        for bib in self.asked.bibs.clone() {
            let Some(text) = (self.from.text)(&bib) else {
                self.pack.files.insert(bib, Content::AsItIs);
                continue;
            };
            let spans = slides_bib::scan(&text);
            let of = |span: &slides_bib::Span| span.key_in(&text).map(str::to_owned);
            self.asked.works.extend(spans.iter().filter_map(of));
            // A work that takes fields of another needs that one too.
            loop {
                let more: Vec<String> = spans
                    .iter()
                    .filter(|span| of(span).is_some_and(|key| keys.contains(&key)))
                    .flat_map(|span| ["crossref", "xref", "xdata"].map(|name| span.field(name)))
                    .flatten()
                    .map(|field| {
                        field
                            .value_in(&text)
                            .trim_matches(['{', '}', '"', ' '])
                            .to_owned()
                    })
                    .filter(|key| !key.is_empty() && !keys.contains(key))
                    .collect();
                if more.is_empty() {
                    break;
                }
                keys.extend(more);
            }
            let content = if self.asked.every_work {
                Content::AsItIs
            } else {
                let picked = pick(&text, Some(&keys), "");
                let mut cut = String::new();
                for (_, chunk) in &picked.chunks {
                    cut.push_str(chunk.trim_end());
                    cut.push_str("\n\n");
                }
                Content::Text(cut)
            };
            self.pack.files.insert(bib, content);
        }
        self.pack.report.cited = self.asked.keys.len();
        self.pack.report.works = self.asked.works.len();
        // Without a bibliography at all there is nothing to check against.
        if self.asked.bibs.is_empty() && !self.asked.items {
            return;
        }
        let missing: Vec<_> = self
            .asked
            .keys
            .iter()
            .filter(|(key, _)| !self.asked.works.contains(*key))
            .map(|(key, (file, line))| (key.clone(), file.clone(), *line))
            .collect();
        for (key, file, line) in missing {
            self.find(Matter::Citation, &key, &file, line);
        }
    }

    fn references(&mut self) {
        let missing: Vec<_> = self
            .asked
            .referred
            .iter()
            .filter(|(label, _)| {
                !self.asked.labels.contains(*label) && !label.contains(['#', '\\'])
            })
            .map(|(label, (file, line))| (label.clone(), file.clone(), *line))
            .collect();
        for (label, file, line) in missing {
            self.find(Matter::Reference, &label, &file, line);
        }
    }

    fn finish(mut self) -> Pack {
        let (from, pack) = (self.from, &mut self.pack);
        for (name, content) in &pack.files {
            pack.report.files.push(Inside {
                name: name.clone(),
                bytes: match content {
                    Content::AsItIs => from.files.get(name).copied().unwrap_or(0),
                    Content::Text(text) => text.len() as u64,
                },
            });
        }
        pack.report.left_out = from
            .files
            .keys()
            .filter(|name| !pack.files.contains_key(*name))
            .filter(|name| !NEVER.iter().any(|never| name.ends_with(never)))
            .cloned()
            .collect();
        pack.report.findings.sort_by(|a, b| {
            (a.matter as u8, &a.file, a.line).cmp(&(b.matter as u8, &b.file, b.line))
        });
        self.pack
    }
}

/// The pack of the paper whose root is `from.main`: its files and what there is to look at.
pub fn pack(from: &PackSource<'_>) -> Pack {
    let mut packer = Packer {
        from,
        asked: Asked::default(),
        pack: Pack::default(),
        todo: VecDeque::new(),
        folders: vec![String::new()],
        read: String::new(),
    };
    packer.take(from.main);
    packer.read_all();
    packer.take_named();
    packer.bibliographies();
    packer.references();
    packer.finish()
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAIN: &str = "% !TEX program = pdflatex\n\\documentclass{own}\n\\graphicspath{{figs/}{more/}}\n\\bibliography{refs}\n\\begin{document}\n\\input{parts/intro}\n\\includegraphics[width=\n  2cm]{loop}\n\\includegraphics{gone}\nSee \\ref{sec:a} and \\eqref{eq:none}, 50\\% off. % TODO say why\n\\cite{lee2019,\n nobody}\n\\end{document}\n";

    fn paper() -> BTreeMap<&'static str, &'static str> {
        BTreeMap::from([
            ("main.tex", MAIN),
            (
                "own.cls",
                "\\LoadClass{article}\n\\RequirePackage{helper}\n% TODO of its author\n",
            ),
            ("helper.sty", "\\newcommand{\\data}{numbers.csv}\n"),
            ("numbers.csv", "1,2\n"),
            (
                "parts/intro.tex",
                "\\section{A}\\label{sec:a}% a thought\nWords, \\url{https://a.org/50%25}\n\\begin{verbatim}\n\\cite{shown} % as it is\n\\end{verbatim}\n",
            ),
            ("figs/loop.pdf", "%PDF-"),
            ("figs/old.png", "x"),
            ("notes.tex", "never read"),
            ("kasten-latex.yaml", "engine: tectonic\n"),
            (
                "refs.bib",
                "@string{acl = {ACL}}\n@string{no = {No}}\n@inproceedings{lee2019, title={A}, booktitle=acl, crossref={proc}}\n@book{unused, title={B}, publisher=no}\n@proceedings{proc, title={P}}\n",
            ),
        ])
    }

    fn packed(without_comments: bool, used: &[&str]) -> Pack {
        let texts = paper();
        let files = texts
            .iter()
            .map(|(name, text)| ((*name).to_owned(), text.len() as u64))
            .collect();
        pack(&PackSource {
            main: "main.tex",
            files: &files,
            text: &|name| texts.get(name).map(|t| (*t).to_owned()),
            used: &used.iter().map(|u| (*u).to_owned()).collect(),
            without_comments,
        })
    }

    #[test]
    fn holds_what_the_paper_uses_and_the_works_it_cites_and_nothing_else() {
        let made = packed(false, &[]);
        let names: Vec<_> = made.files.keys().map(String::as_str).collect();
        assert_eq!(
            names,
            [
                "figs/loop.pdf",
                "helper.sty",
                "main.tex",
                "numbers.csv",
                "own.cls",
                "parts/intro.tex",
                "refs.bib"
            ]
        );
        assert_eq!(made.report.left_out, ["figs/old.png", "notes.tex"]);
        let Content::Text(bib) = &made.files["refs.bib"] else {
            panic!("the bibliography is cut")
        };
        assert!(bib.contains("@inproceedings{lee2019") && bib.contains("@proceedings{proc"));
        assert!(bib.contains("acl = {ACL}") && !bib.contains("unused") && !bib.contains("{No}"));
        // What the last build read goes in too, whoever asked for it.
        assert!(
            packed(false, &["notes.tex"])
                .files
                .contains_key("notes.tex")
        );
    }

    #[test]
    fn says_what_is_missing_and_where_and_nothing_of_what_is_only_shown() {
        let found: Vec<_> = packed(false, &[])
            .report
            .findings
            .iter()
            .map(|f| (f.matter, f.what.clone(), f.file.clone(), f.line))
            .collect();
        let at = |matter, what: &str, line| (matter, what.to_owned(), "main.tex".to_owned(), line);
        assert_eq!(
            found,
            [
                at(Matter::MissingFile, "gone", 9),
                at(Matter::Citation, "nobody", 11),
                at(Matter::Reference, "eq:none", 10),
                at(Matter::Todo, "TODO say why", 10),
            ]
        );
    }

    #[test]
    fn a_copy_without_comments_reads_the_same_to_tex() {
        let made = packed(true, &[]);
        let Content::Text(main) = &made.files["main.tex"] else {
            panic!("comments were taken out")
        };
        assert!(main.starts_with("% !TEX program") && main.contains("50\\% off. %\n"));
        let Content::Text(intro) = &made.files["parts/intro.tex"] else {
            panic!("comments were taken out")
        };
        assert_eq!(
            intro,
            "\\section{A}\\label{sec:a}%\nWords, \\url{https://a.org/50%25}\n\\begin{verbatim}\n\\cite{shown} % as it is\n\\end{verbatim}\n"
        );
        assert_eq!(made.files["own.cls"], Content::AsItIs);
        assert_eq!(without_comments("a\n% gone\nb % c\n"), "a\nb %\n");
    }
}
