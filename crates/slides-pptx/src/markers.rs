//! What an export puts in the file so a program that reads it can tell which slide of a deck each
//! page is: `s-1a2b3c4d`, on a page of a slide written as several `s-1a2b3c4d step 2/5`, and
//! `backup` for a backup slide, which the file marks hidden like a hidden one. It is a tag of the
//! page (`p:tagLst`), which PowerPoint keeps with the slide and shows to nobody.
//!
//! It used to be the last line of the slide's notes, `[kasten s-1a2b3c4d]`, where the speaker read
//! it. An import takes that line off the notes of such a file and goes by it.

use slides_core::Slide;

use crate::import::dom::Node;
use crate::layouts::open_root;
use crate::xml::Xml;

const OPEN: &str = "[kasten ";

/// The name of the tag, in capitals as PowerPoint writes the names of tags.
const TAG: &str = "KASTEN";

/// What a marker says.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Marker {
    pub slide: String,
    /// The page of a slide written as several: this one of that many, from 1.
    pub step: Option<(u32, u32)>,
    pub backup: bool,
}

impl Marker {
    /// The marker of a page of `slide`; `step` as [`Marker::step`] says.
    pub fn of(slide: &Slide, step: Option<(u32, u32)>) -> Marker {
        Marker {
            slide: slide.id.clone(),
            step,
            backup: slide.backup,
        }
    }

    fn to_words(&self) -> String {
        let mut words = self.slide.clone();
        if let Some((k, n)) = self.step {
            words.push_str(&format!(" step {k}/{n}"));
        }
        if self.backup {
            words.push_str(" backup");
        }
        words
    }

    fn from_words(words: &str) -> Option<Marker> {
        let mut words = words.split_whitespace();
        let mut marker = Marker {
            slide: words.next()?.to_owned(),
            step: None,
            backup: false,
        };
        while let Some(word) = words.next() {
            match word {
                "step" => {
                    let (k, n) = words.next()?.split_once('/')?;
                    marker.step = Some((k.parse().ok()?, n.parse().ok()?));
                }
                "backup" => marker.backup = true,
                _ => {}
            }
        }
        Some(marker)
    }
}

/// The part that holds the tags of a page: its marker alone.
pub fn write(marker: &Marker) -> Vec<u8> {
    part_of(TAG, &marker.to_words())
}

/// A part of tags with one tag.
pub fn part_of(name: &str, value: &str) -> Vec<u8> {
    let mut x = Xml::document();
    open_root(&mut x, "p:tagLst");
    x.leaf("p:tag", &[("name", name), ("val", value)]);
    x.close();
    x.finish()
}

/// Names the part that holds the tags of a page or a shape, by its relationship.
pub fn write_link(x: &mut Xml, relationship: &str) {
    x.open("p:custDataLst");
    x.leaf("p:tags", &[("r:id", relationship)]);
    x.close();
}

/// What the tag `name` says in a part of tags, which may hold those of other programs too.
pub fn value_of<'a>(tags: &'a Node, name: &str) -> Option<&'a str> {
    tags.children_named("p:tag")
        .find(|tag| {
            tag.attr("name")
                .is_some_and(|n| n.eq_ignore_ascii_case(name))
        })?
        .attr("val")
}

/// The marker in a part of tags.
pub fn read(tags: &Node) -> Option<Marker> {
    Marker::from_words(value_of(tags, TAG)?)
}

/// Reads a notes line as a marker; None if it is not one.
pub fn parse(line: &str) -> Option<Marker> {
    Marker::from_words(line.trim().strip_prefix(OPEN)?.strip_suffix(']')?)
}

/// The notes of an imported slide without their marker lines, and the last marker there was.
pub fn strip(notes: &str) -> (String, Option<Marker>) {
    let mut found = None;
    let kept: Vec<&str> = notes
        .lines()
        .filter(|line| match parse(line) {
            Some(m) => {
                found = Some(m);
                false
            }
            None => true,
        })
        .collect();
    (kept.join("\n").trim_end().to_owned(), found)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::import::dom;

    fn slide(backup: bool) -> Slide {
        let mut s = Slide::new("s-1a2b", "blank");
        s.backup = backup;
        s
    }

    #[test]
    fn a_marker_names_the_slide_the_page_and_whether_it_is_a_backup() {
        assert_eq!(
            parse("[kasten s-1a2b]"),
            Some(Marker {
                slide: "s-1a2b".into(),
                step: None,
                backup: false
            })
        );
        assert_eq!(
            parse("  [kasten s-1a2b step 2/5 backup]  "),
            Some(Marker {
                slide: "s-1a2b".into(),
                step: Some((2, 5)),
                backup: true
            })
        );
        for not in [
            "kasten s-1",
            "[kasten]",
            "[kasten s-1 step x/2]",
            "see [kasten s-1] here",
            "[other s-1]",
        ] {
            assert_eq!(parse(not), None, "{not}");
        }
    }

    #[test]
    fn marker_lines_come_off_the_notes_and_the_rest_stays() {
        let (notes, marker) = strip("Say this.\n\n- and this\n\n[kasten s-9 step 1/3]\n");
        assert_eq!(notes, "Say this.\n\n- and this");
        assert_eq!(marker.map(|m| m.step), Some(Some((1, 3))));
        assert_eq!(
            strip("[kasten s-9]"),
            (String::new(), parse("[kasten s-9]"))
        );
        assert_eq!(strip("plain"), ("plain".to_owned(), None));
    }

    #[test]
    fn a_marker_goes_into_the_tags_of_a_page_and_comes_back_from_among_others() {
        for (backup, step) in [(false, None), (false, Some((2, 5))), (true, Some((1, 2)))] {
            let marker = Marker::of(&slide(backup), step);
            let text = String::from_utf8(write(&marker)).unwrap_or_default();
            let with_others = text.replace("<p:tag ", "<p:tag name=\"OTHER\" val=\"s-9\"/><p:tag ");
            for part in [text, with_others] {
                let doc = dom::parse(part.as_bytes()).unwrap_or_else(|e| panic!("{e:?}: {part}"));
                assert_eq!(read(&doc.root), Some(marker.clone()), "{part}");
            }
        }
        assert_eq!(read(&Node::new("p:tagLst")), None);
    }
}
