//! Where an element's content comes from: a page of the place the deck is edited in (a
//! Kasten page). The deck stays whole without it: what the page said when it was read is
//! kept (as the elements themselves, or as the Markdown an embedded page is drawn from), so
//! a deck opened somewhere that has no such page shows that, and exports without it.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{Extra, is_false};

model! {
    /// What an element is of the page it came from.
    #[serde(rename_all = "camelCase")]
    pub enum SourceKind {
        /// A read-only view of the page, drawn from its Markdown (`markdown`).
        Embed,
        /// The words and pictures of the whole page, made into elements of the slide.
        Contents,
        /// The words and pictures of one section of the page (`section`), made into elements.
        Section,
        /// A link to the page, as words or as a card.
        Link,
        /// Some blocks of the page (a paragraph, a list, a table, a formula), made into elements. `markdown` is what they said, which is how they are found again.
        Block,
        /// The numbers of a chart, taken from a table of the page or, with `tag`, from the pages that carry a tag. `columns` says which.
        Table,
    }

    /// A page of the host that an element was made from or points at.
    #[serde(rename_all = "camelCase")]
    pub struct PageSource {
        /// The page, as the host names pages (a vault path in Kasten, such as `projects/talk/plan.md`).
        pub page: String,
        /// How the page is told apart from others when the host has a stable name for it, so a moved page is found again.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub id: Option<String>,
        /// What the page was called when it was read.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub title: Option<String>,
        /// The page's icon (a glyph or an emoji) when it was read.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub icon: Option<String>,
        /// The heading whose section it is; the whole page when absent.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub section: Option<String>,
        pub kind: SourceKind,
        /// Kept in step with the page: "Update from page" is on offer, and the host says when the page has changed.
        #[serde(default, skip_serializing_if = "is_false")]
        pub sync: bool,
        /// A fingerprint of the Markdown it was made from, to tell whether the page has changed since.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub hash: Option<String>,
        /// The Markdown of the page (or of the section) as it was read: what an embedded page is drawn from where the page cannot be read.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub markdown: Option<String>,
        /// How the element came to be made from the page. A storyboard writes what the element said then: 16 hex digits of FNV-1a over its content (its words, pictures and looks; not where it stands, its name, its steps or its link). An element whose content no longer gives this was changed by hand, and an update with `keepEdits` leaves it alone; moving an element is not a change. Any other text is the host's own word for it, and the deck keeps it without reading it. (Deck format 2.)
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub made: Option<String>,
        /// The way the words of a storyboard's element were set out (`lead`, `steps`, `beside` ...), so that an update sets them out the same way.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub form: Option<String>,
        /// The diagram (a draw.io file of the host, by its path) a picture was drawn from. `page` names the same file, and `hash`
        /// is the diagram's fingerprint when the picture was drawn, so the host can offer "Update from diagram" when it has changed.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub diagram: Option<String>,
        /// For the numbers of a chart: which table of the page it is, from 0. The first when absent.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub table: Option<u32>,
        /// For the numbers of a chart: the tag whose pages are its rows, in place of a table of one page.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub tag: Option<String>,
        /// For the numbers of a chart: with `tag`, the chart view of the tag whose groups and numbers these are, by its name. All its columns are taken.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub view: Option<String>,
        /// For the numbers of a chart: the columns it takes, by name. The first names the rows, the others are the numbers.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        pub columns: Vec<String>,
        /// For some blocks of a page: which block of the page the first of them was, from 0, so that of two that say the same the nearest is taken.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub at: Option<u32>,
        /// For some blocks of a page: they are a part of a list or of a paragraph, so what stands beside them there is not theirs.
        #[serde(default, skip_serializing_if = "is_false")]
        pub part: bool,
        #[serde(flatten, default, skip_serializing_if = "Extra::is_empty")]
        #[ts(skip)]
        #[schemars(skip)]
        pub extra: Extra,
    }

    /// Where a slide was written: a page of the host whose sections are slides. It is what "Update from the page"
    /// goes by; the slide itself is whole without it.
    #[serde(rename_all = "camelCase")]
    pub struct PageTalk {
        /// The page, as the host names pages.
        pub page: String,
        /// The host's stable name for the page, so a moved page is found again.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub id: Option<String>,
        /// The heading the slide stands under, as it reads; empty for the title slide.
        #[serde(default)]
        pub section: String,
        /// Which of the headings that read so it is, from 1.
        #[serde(default)]
        pub nth: usize,
        /// Which slide of the section it is, from 0: one that says a lot makes several.
        #[serde(default)]
        pub part: usize,
        /// A fingerprint of what the page said when the slide was made.
        pub hash: String,
        /// A fingerprint of the slide as it was made. A slide that has another one now was changed by hand, and an update leaves it alone.
        pub made: String,
        #[serde(flatten, default, skip_serializing_if = "Extra::is_empty")]
        #[ts(skip)]
        #[schemars(skip)]
        pub extra: Extra,
    }
}

impl PageSource {
    /// A source for the page at `page`, made the way `kind` says, with nothing else known yet.
    pub fn new(page: impl Into<String>, kind: SourceKind) -> PageSource {
        PageSource {
            page: page.into(),
            id: None,
            title: None,
            icon: None,
            section: None,
            kind,
            sync: false,
            hash: None,
            markdown: None,
            made: None,
            form: None,
            diagram: None,
            table: None,
            tag: None,
            view: None,
            columns: Vec::new(),
            at: None,
            part: false,
            extra: Extra::new(),
        }
    }

    /// A source for a picture drawn from the diagram at `path`: a link to the file, remembering its fingerprint.
    pub fn of_diagram(path: impl Into<String>, hash: Option<String>) -> PageSource {
        let path = path.into();
        let mut source = PageSource::new(path.clone(), SourceKind::Link);
        source.diagram = Some(path);
        source.hash = hash;
        source
    }

    /// What a person calls it: the title, else the file's name without its folder and its ending.
    pub fn name(&self) -> String {
        match self.title.as_deref().map(str::trim) {
            Some(title) if !title.is_empty() => title.to_owned(),
            _ => {
                let file = self.page.rsplit(['/', '\\']).next().unwrap_or(&self.page);
                file.strip_suffix(".md")
                    .unwrap_or(file)
                    .replace(['-', '_'], " ")
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::model::{Base, Element};

    #[test]
    fn a_source_is_written_with_what_it_has_and_read_back() {
        let mut source = PageSource::new("library/plan.md", SourceKind::Section);
        source.section = Some("Risks".to_owned());
        source.sync = true;
        source.hash = Some("00ff".to_owned());
        let value = serde_json::to_value(&source).unwrap();
        assert_eq!(
            value,
            json!({"page": "library/plan.md", "section": "Risks", "kind": "section", "sync": true, "hash": "00ff"})
        );
        let back: PageSource = serde_json::from_value(value).unwrap();
        assert_eq!(back, source);
    }

    #[test]
    fn what_a_newer_build_wrote_in_a_source_survives() {
        let text = r#"{"page":"a.md","kind":"embed","pinned":{"at":3}}"#;
        let source: PageSource = serde_json::from_str(text).unwrap();
        assert_eq!(source.extra.get("pinned"), Some(&json!({"at": 3})));
        assert_eq!(serde_json::to_value(&source).unwrap()["pinned"]["at"], 3);
    }

    #[test]
    fn any_element_can_come_from_a_page_and_says_nothing_when_it_does_not() {
        let plain = Base::new("t-1");
        assert!(!serde_json::to_string(&plain).unwrap().contains("source"));
        let text = r#"{"type":"text","id":"t-1","x":0,"y":0,"w":10,"h":10,"text":{"paragraphs":[]},"source":{"page":"a.md","kind":"contents"}}"#;
        let element: Element = serde_json::from_str(text).unwrap();
        let source = element.base().source.as_ref().expect("a source");
        assert_eq!(
            (source.page.as_str(), source.kind.clone()),
            ("a.md", SourceKind::Contents)
        );
        assert_eq!(
            serde_json::to_value(&element).unwrap()["source"]["kind"],
            "contents"
        );
    }

    #[test]
    fn a_picture_remembers_the_diagram_it_was_drawn_from() {
        let source = PageSource::of_diagram("projects/talk/flow.drawio", Some("ab12".to_owned()));
        let value = serde_json::to_value(&source).unwrap();
        assert_eq!(
            value,
            json!({"page": "projects/talk/flow.drawio", "kind": "link", "hash": "ab12", "diagram": "projects/talk/flow.drawio"})
        );
        let back: PageSource = serde_json::from_value(value).unwrap();
        assert_eq!(back.diagram.as_deref(), Some("projects/talk/flow.drawio"));
        // A source without one writes no `diagram`.
        let plain = serde_json::to_value(PageSource::new("a.md", SourceKind::Embed)).unwrap();
        assert!(plain.get("diagram").is_none());
    }

    #[test]
    fn a_page_is_named_by_its_title_or_else_by_its_file() {
        let mut source = PageSource::new("projects/talk/q3-plan.md", SourceKind::Link);
        assert_eq!(source.name(), "q3 plan");
        source.title = Some("  Q3 plan ".to_owned());
        assert_eq!(source.name(), "Q3 plan");
        source.title = Some("   ".to_owned());
        assert_eq!(source.name(), "q3 plan");
    }
}
