use super::*;
use crate::sources::Highlight;

const SOURCE: &str = "sources/a paper.pdf";
const PAGE: &str = "library/notes-on-a-paper.md";

fn marked(id: &str, page: u32) -> Passage {
    Passage {
        highlight: Highlight {
            id: id.into(),
            page,
            rects: Vec::new(),
            text: format!("Words {id}"),
            color: "yellow".into(),
            comment: None,
            card_id: None,
            created: None,
            card: None,
            group: None,
        },
        ids: vec![id.into()],
    }
}

fn chapter(title: &str, page: u32, depth: u32) -> SourceChapter {
    SourceChapter {
        title: title.into(),
        page,
        depth,
    }
}

fn outline() -> Vec<SourceChapter> {
    vec![
        chapter("1. Introduction", 2, 0),
        chapter("2. Method", 4, 0),
        chapter("2.1 Data", 5, 1),
        chapter("3. Results", 8, 0),
    ]
}

fn put(body: &str, all: &[Passage], chapters: &[SourceChapter]) -> String {
    let new: Vec<&Passage> = all.iter().collect();
    with_passages(body, &new, chapters, SOURCE, PAGE, "\n")
}

/// The headings and quoted words, a line each.
fn shape(body: &str) -> Vec<&str> {
    body.lines()
        .filter(|l| l.starts_with('#') || l.starts_with("> Words"))
        .collect()
}

#[test]
fn only_chapters_that_hold_something_get_a_heading() {
    let all = [marked("a", 1), marked("b", 3), marked("c", 6)];
    let body = put("", &all, &outline());
    assert_eq!(
        body,
        "> Words a\n>\n> [page 1](../sources/a%20paper.pdf#page=1&highlight=a)\n\n\
         ## 1\\. Introduction\n\n\
         > Words b\n>\n> [page 3](../sources/a%20paper.pdf#page=3&highlight=b)\n\n\
         ## 2\\. Method\n\n### 2\\.1 Data\n\n\
         > Words c\n>\n> [page 6](../sources/a%20paper.pdf#page=6&highlight=c)\n"
    );
}

#[test]
fn without_chapters_it_is_the_list_alone() {
    let body = put("", &[marked("a", 1), marked("b", 3)], &[]);
    assert_eq!(shape(&body), ["> Words a", "> Words b"]);
    let more = put(&body, &[marked("c", 2)], &[]);
    assert!(more.starts_with(&body));
    assert_eq!(shape(&more), ["> Words a", "> Words b", "> Words c"]);
}

#[test]
fn what_is_new_goes_to_the_end_of_its_chapter_and_the_rest_keeps_its_bytes() {
    let page = "My intro\r\n\r\n## 1. introduction\r\n\r\nMine.  \r\n\r\n\r\n### Aside\r\n\r\nx\r\n\r\n## Thoughts\r\n\r\nend";
    let new = [marked("n", 2), marked("m", 5)];
    let refs: Vec<&Passage> = new.iter().collect();
    let body = with_passages(page, &refs, &outline(), SOURCE, PAGE, "\r\n");
    assert_eq!(
        shape(&body),
        [
            "## 1. introduction",
            "> Words n",
            "### Aside",
            "## Thoughts",
            "## 2\\. Method",
            "### 2\\.1 Data",
            "> Words m"
        ]
    );
    // Taking out what was put in gives the page as it was.
    let quote = |id: &str, page: u32| {
        format!(
            "> Words {id}\r\n>\r\n> [page {page}](../sources/a%20paper.pdf#page={page}&highlight={id})\r\n"
        )
    };
    let first = format!("\r\n{}", quote("n", 2));
    let second = format!(
        "\r\n\r\n## 2\\. Method\r\n\r\n### 2\\.1 Data\r\n\r\n{}",
        quote("m", 5)
    );
    let rest = body.replacen(&first, "", 1).replacen(&second, "", 1);
    assert_eq!(rest, page);
}

#[test]
fn a_part_of_a_chapter_goes_into_it() {
    let body = put("", &[marked("a", 4), marked("b", 9)], &outline());
    let body = put(&body, &[marked("c", 6)], &outline());
    assert_eq!(
        shape(&body),
        [
            "## 2\\. Method",
            "> Words a",
            "### 2\\.1 Data",
            "> Words c",
            "## 3\\. Results",
            "> Words b"
        ]
    );
}

#[test]
fn a_chapter_marked_later_comes_before_the_ones_after_it() {
    let first = put("", &[marked("a", 3), marked("c", 9)], &outline());
    let mine = first.replace("> Words c", "My words.\n\n> Words c");
    let body = put(&mine, &[marked("b", 6)], &outline());
    assert_eq!(
        shape(&body),
        [
            "## 1\\. Introduction",
            "> Words a",
            "## 2\\. Method",
            "### 2\\.1 Data",
            "> Words b",
            "## 3\\. Results",
            "> Words c",
        ],
        "{body}"
    );
    assert!(
        body.contains("## 3\\. Results\n\nMy words.\n\n> Words c"),
        "{body}"
    );
}

#[test]
fn chapters_of_one_title_are_told_apart_by_what_they_are_in() {
    let chapters = [
        chapter("Part one", 1, 0),
        chapter("Summary", 2, 1),
        chapter("Part two", 3, 0),
        chapter("Summary", 4, 1),
    ];
    let body = put("", &[marked("a", 2)], &chapters);
    let body = put(&body, &[marked("b", 4)], &chapters);
    assert_eq!(
        shape(&body),
        [
            "## Part one",
            "### Summary",
            "> Words a",
            "## Part two",
            "### Summary",
            "> Words b"
        ]
    );
}

#[test]
fn quoted_words_and_comments_cannot_change_the_page() {
    assert_eq!(
        plain("# A\n*b* [[c]] $x$"),
        "\\# A \\*b\\* \\[\\[c\\]\\] \\$x\\$"
    );
    assert_eq!(plain("1. First"), "1\\. First");
    assert_eq!(plain("2026 was a year."), "2026 was a year.");
    let mut first = marked("a", 1);
    first.highlight.comment = Some("## Not a chapter\n```\nSee [[Other]]".into());
    let body = put("", &[first, marked("b", 2)], &[]);
    assert!(
        body.contains("\n\n\\## Not a chapter\n\\```\nSee [[Other]]\n\n> Words b\n"),
        "{body}"
    );
    assert_eq!(headings(&body).len(), 0);
}

#[test]
fn finds_the_ids_the_page_links_to() {
    let text =
        "[p](../sources/x.pdf#page=1&highlight=A1) <kasten:pdf/sources/x.pdf?page=2&highlight=b-2>";
    assert_eq!(linked(text), ["A1", "b-2"]);
}
