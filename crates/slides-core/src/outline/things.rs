//! What the special things on a slide say in an outline: code as a fenced block, a chart as the
//! table of its numbers, and everything else as the words it shows.

use super::render::{cell_text, pipe_table, text_block};
use crate::composites::{audio, chart, embed, qr, timer};
use crate::model::{
    CardGridEl, ChartEl, ChatEl, ChatRole, CitationEl, CodeEl, Element, Paragraph, Run, Text,
    TokenProbsEl,
};

/// The Markdown of an element that is not a text, a picture, a table or a group; none for one without words.
pub fn block_of(element: &Element) -> Option<String> {
    match element {
        Element::Shape(el) => text_block(el.text.as_ref()?),
        Element::Connector(el) => text_block(el.label.as_ref()?),
        Element::Code(el) => Some(code(el)),
        Element::Math(el) => words(vec![Run {
            math: true,
            ..Run::plain(&line(&el.latex))
        }]),
        Element::Chat(el) => chat(el),
        Element::TokenProbs(el) => words(tokens(el)),
        Element::CardGrid(el) => cards(el),
        Element::Citation(el) => words(vec![Run::plain(&keys(el)?)]),
        Element::Embed(el) => words(vec![linked(&embed::alt_of(el), embed::link_of(el))]),
        Element::Video(el) => {
            let alt = el.base.alt.as_deref().map(str::trim);
            let name = match alt.filter(|a| !a.is_empty()) {
                Some(alt) => alt.to_owned(),
                None => audio::name_of(&el.src),
            };
            let address = el.src.starts_with("http").then(|| el.src.clone());
            words(vec![linked(&format!("Video: {name}"), address)])
        }
        Element::Audio(el) => words(vec![linked(
            &audio::alt_of(el),
            audio::link_of(el).map(str::to_owned),
        )]),
        Element::Chart(el) => numbers(el),
        Element::Timer(el) => words(vec![Run::plain(&timer::alt_of(el))]),
        Element::Qr(el) => {
            let caption = el
                .caption
                .as_deref()
                .map_or_else(String::new, |c| format!(" ({})", line(c)));
            words(vec![Run::plain(&format!("{}{caption}", qr::alt_of(el)))])
        }
        Element::Raw(el) => {
            let said = el.base.alt.as_deref().or(el.base.name.as_deref())?;
            words(vec![Run::plain(&line(said))])
        }
        Element::Text(_)
        | Element::Line(_)
        | Element::Image(_)
        | Element::Group(_)
        | Element::Table(_)
        | Element::StepLabel(_) => None,
    }
}

/// Words on one line.
fn line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn paragraph(runs: Vec<Run>) -> Paragraph {
    Paragraph {
        runs,
        ..Paragraph::plain("")
    }
}

fn block(paragraphs: Vec<Paragraph>) -> Option<String> {
    text_block(&Text {
        paragraphs,
        ..Text::plain("")
    })
}

fn words(runs: Vec<Run>) -> Option<String> {
    block(vec![paragraph(runs)])
}

fn bold(text: &str) -> Run {
    Run {
        bold: true,
        ..Run::plain(text)
    }
}

fn linked(text: &str, link: Option<String>) -> Run {
    Run {
        link,
        ..Run::plain(&line(text))
    }
}

/// A fence longer than any run of backticks in the code.
fn code(el: &CodeEl) -> String {
    let longest = el
        .code
        .split(|c| c != '`')
        .map(str::len)
        .max()
        .unwrap_or_default();
    let fence = "`".repeat(longest.max(2) + 1);
    let language: String = el
        .language
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || "+-#.".contains(*c))
        .collect();
    format!("{fence}{language}\n{}\n{fence}", el.code.trim_end())
}

fn chat(el: &ChatEl) -> Option<String> {
    let said = el.messages.iter().map(|message| {
        let who = match message.role {
            ChatRole::System => "System",
            ChatRole::User => "User",
            ChatRole::Assistant => "Assistant",
            ChatRole::ToolCall => "Tool call",
            ChatRole::ToolResult => "Tool result",
        };
        let text = Run::plain(&format!(" {}", line(&message.text)));
        paragraph(vec![bold(&format!("{who}:")), text])
    });
    block(said.collect())
}

fn tokens(el: &TokenProbsEl) -> Vec<Run> {
    let next: Vec<String> = el
        .next
        .iter()
        .map(|n| format!("{} {:.0}%", line(&n.token), n.p * 100.0))
        .collect();
    let so_far = line(&el.tokens.join(" "));
    vec![Run::plain(&format!(
        "{so_far} \u{2192} {}",
        next.join(", ")
    ))]
}

fn cards(el: &CardGridEl) -> Option<String> {
    let cards = el.cards.iter().map(|card| {
        let body = card.body.as_deref().map(line).unwrap_or_default();
        paragraph(match body.is_empty() {
            true => vec![bold(&line(&card.title))],
            false => vec![bold(&line(&card.title)), Run::plain(&format!(": {body}"))],
        })
    });
    block(cards.collect())
}

/// The keys of the works, as Pandoc writes a citation.
fn keys(el: &CitationEl) -> Option<String> {
    let keys: Vec<String> = el.keys.iter().map(|key| format!("@{key}")).collect();
    (!keys.is_empty()).then(|| format!("[{}]", keys.join("; ")))
}

/// What the chart is, and its numbers as a table: a row for each category, a column for each series.
fn numbers(el: &ChartEl) -> Option<String> {
    let cell = |text: &str| cell_text(&Text::plain(&line(text)));
    let about = words(vec![Run::plain(&line(&chart::alt_of(el)))]);
    let points = el.series.iter().map(|s| s.values.len()).max().unwrap_or(0);
    let scattered = el.series.iter().any(|s| !s.x.is_empty());
    let mut head = vec![String::new()];
    head.extend(el.series.iter().map(|series| cell(&series.name)));
    let mut rows = vec![head];
    for at in 0..points {
        let name = if scattered {
            let x = el.series.iter().find_map(|s| s.x.get(at));
            x.map_or_else(String::new, f64::to_string)
        } else {
            el.categories.get(at).map(|c| cell(c)).unwrap_or_default()
        };
        let mut row = vec![name];
        row.extend(el.series.iter().map(|series| {
            let value = series.values.get(at).filter(|v| v.is_finite());
            value.map_or_else(String::new, f64::to_string)
        }));
        rows.push(row);
    }
    let table = (points > 0).then(|| pipe_table(rows)).flatten();
    let blocks: Vec<String> = [about, table].into_iter().flatten().collect();
    (!blocks.is_empty()).then(|| blocks.join("\n\n"))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn said(value: serde_json::Value) -> Option<String> {
        let mut value = value;
        value["id"] = json!("e");
        block_of(&serde_json::from_value(value).expect("an element"))
    }

    #[test]
    fn code_is_fenced_past_any_fence_in_it() {
        assert_eq!(
            said(json!({ "type": "code", "language": "md", "code": "```\n## no slide\n```\n" }))
                .as_deref(),
            Some("````md\n```\n## no slide\n```\n````")
        );
    }

    #[test]
    fn a_chart_is_its_numbers() {
        let chart = json!({ "type": "chart", "kind": "bar", "title": "By season", "categories": ["Spring", "A|B"],
            "series": [{ "name": "Notes", "values": [12.0, 19.5] }, { "name": "Sources", "values": [5.0] }] });
        let out = said(chart).expect("a block");
        assert!(out.contains("By season\n\n|  | Notes | Sources |\n| --- | --- | --- |\n| Spring | 12 | 5 |\n| A\\|B | 19.5 |  |"), "{out}");
    }

    #[test]
    fn the_rest_is_the_words_it_shows() {
        let chat =
            json!({ "type": "chat", "messages": [{ "role": "user", "text": "What is\na deck?" }] });
        assert_eq!(said(chat).as_deref(), Some("**User:** What is a deck?"));
        let math = json!({ "type": "math", "latex": "a^2\n+ b" });
        assert_eq!(said(math).as_deref(), Some("$a^2 + b$"));
        let page = json!({ "type": "embed", "url": "https://example.com/x", "title": "Live" });
        assert_eq!(
            said(page).as_deref(),
            Some("[Web page: Live](https://example.com/x)")
        );
        assert_eq!(said(json!({ "type": "line" })), None);
        assert_eq!(said(json!({ "type": "shape", "shape": "rect" })), None);
    }
}
