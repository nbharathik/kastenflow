//! What a slide wants to be from what is on it, for the tools that make a deck: the layout, the ready-made part, and
//! which words go in which slot. An outline (`create.rs`) and a spec that names no layout (`build_design.rs`) use the
//! same rules, so a deck looks the same whichever way an agent writes it.

use std::collections::BTreeMap;

use super::ToolError;
use crate::arrange::{
    Before, Pick, Piece, as_lead, few_points, figure_title, halves, over, pick_after, quotation,
    repeats, spread, statement,
};
use crate::markdown::{self, escape_inline};
use crate::model::{Base, Deck, Element, Extra, GroupEl, Paragraph, Text, Theme};
use crate::parts::{self, PartKind, Points};

/// What a block of an outline is.
pub(super) enum Block {
    Text(String),
    Code(String),
    Quote(String),
    /// A table, as the words of its cells: the first row is the header.
    Table(Vec<Vec<String>>),
    Image {
        alt: String,
        src: String,
    },
}

/// The rows of a table written as Markdown writes one: lines between bars, the second only dashes.
fn table_rows(lines: &[Paragraph]) -> Option<Vec<Vec<String>>> {
    let cells = |p: &Paragraph| -> Option<Vec<String>> {
        let line = markdown::to_markdown(std::slice::from_ref(p));
        let inner = line.trim().strip_prefix('|')?.strip_suffix('|')?;
        // A bar with a backslash before it belongs to the words.
        let parts = inner.replace("\\|", "\u{0}");
        Some(
            parts
                .split('|')
                .map(|cell| cell.trim().replace('\u{0}', "|"))
                .collect(),
        )
    };
    let rows: Vec<Vec<String>> = lines.iter().map(cells).collect::<Option<_>>()?;
    let is_rule = |cell: &String| {
        let dashes = cell.trim_matches(':').trim_matches('\\');
        !dashes.is_empty() && dashes.chars().all(|c| c == '-')
    };
    let (header, rest) = rows.split_first()?;
    let (rule, rest) = rest.split_first()?;
    (!rest.is_empty() && rule.iter().all(is_rule))
        .then(|| std::iter::once(header).chain(rest).cloned().collect())
}

fn classify(paragraphs: &[Paragraph]) -> Block {
    let markdown = markdown::to_markdown(paragraphs);
    match paragraphs {
        [p] if p.runs.len() == 2 && p.runs[0].t == "!" && p.runs[1].link.is_some() => {
            Block::Image {
                alt: p.runs[1].t.clone(),
                src: p.runs[1].link.clone().unwrap_or_default(),
            }
        }
        [p] if p.style.as_deref() == Some("quote") => Block::Quote(markdown),
        many if !many.is_empty() && many.iter().all(|p| p.style.as_deref() == Some("code")) => {
            Block::Code(markdown)
        }
        lines if let Some(rows) = table_rows(lines) => Block::Table(rows),
        _ => Block::Text(markdown),
    }
}

/// The words of a block as the Markdown that goes in a slot.
fn words(b: &Block) -> &str {
    match b {
        Block::Text(m) | Block::Code(m) | Block::Quote(m) => m,
        Block::Image { .. } | Block::Table(_) => "",
    }
}

/// What a block is as far as its layout goes.
fn piece<'a>(block: &Block, paragraphs: &'a [Paragraph]) -> Piece<'a> {
    match block {
        Block::Text(_) => Piece::Words(paragraphs),
        Block::Quote(_) => Piece::Quote(paragraphs),
        Block::Code(_) => Piece::Code,
        Block::Table(_) => Piece::Table,
        Block::Image { .. } => Piece::Picture,
    }
}

/// The most characters of the words that stand under a table as its caption.
const CAPTION: usize = 200;

/// Reads the blocks of a slide. A table is one only where it can be shown as one: on the table layout (`named`, or the
/// one a slide gets that names none), alone or with a line of words. Anywhere else its lines stay words, so none is lost.
pub(super) fn blocks_of(
    theme: &Theme,
    named: Option<&str>,
    from: &[&Vec<Paragraph>],
) -> Vec<Block> {
    let blocks: Vec<Block> = from.iter().map(|b| classify(b)).collect();
    let tables = blocks.iter().filter(|b| matches!(b, Block::Table(_)));
    let said: usize = blocks.iter().map(|b| words(b).chars().count()).sum();
    let others = |b: &Block| matches!(b, Block::Text(_) | Block::Table(_));
    let fits = tables.count() == 1 && said <= CAPTION && blocks.iter().all(others);
    if fits && named.unwrap_or("table") == "table" && theme.layout("table").is_some() {
        return blocks;
    }
    blocks
        .into_iter()
        .zip(from)
        .map(|(block, paragraphs)| match block {
            Block::Table(_) => Block::Text(markdown::to_markdown(paragraphs)),
            other => other,
        })
        .collect()
}

/// How the words of a slide are set when there is little of them.
pub(super) enum Little {
    /// In the slot of the body, large.
    Words(Box<Text>),
    /// As a group in place of the body.
    Drawn(Box<Element>),
}

/// How a slide is made: its layout and part, its blocks as that layout takes them, and how its words are set when
/// there is little of them.
pub(super) struct Laid {
    pub(super) pick: Pick,
    pub(super) blocks: Vec<Block>,
    pub(super) little: Option<Little>,
}

/// The words of a slide set large, or a few points in the look whose turn it is. None for more words than that.
fn little_of(deck: &Deck, words: &[Paragraph], turns: &[Points]) -> Option<Little> {
    let theme = &deck.theme;
    let body = theme.layout("title-body")?.placeholder("body")?;
    let place = (body.w, body.h);
    let in_slot = |text: Text| Little::Words(Box::new(text));
    if let Some(text) = statement(theme, words, place) {
        return Some(in_slot(text));
    }
    let Some((sentence, points)) = few_points(words) else {
        return as_lead(theme, words).map(|p| in_slot(Text::from_paragraphs(p)));
    };
    for look in turns {
        if *look == Points::List {
            return spread(theme, words, place).map(in_slot);
        }
        let area = parts::room(theme, (deck.size.w, deck.size.h));
        let (mut children, mut room) = (Vec::new(), area);
        if let Some(sentence) = sentence {
            let (line, left) = over(theme, sentence, area);
            children.push(line);
            room = left;
        }
        if let Some(drawn) = parts::points(theme, *look, points, room) {
            children.extend(drawn);
            let mut base = Base::new("").place(area.x, area.y, area.w, area.h);
            base.name = Some("Points".to_owned());
            return Some(Little::Drawn(Box::new(Element::Group(GroupEl {
                base,
                children,
                extra: Extra::new(),
            }))));
        }
    }
    None
}

/// The layout for a slide that names none, from what is on it and from the slides before it, so that lists take turns
/// with other looks. A theme without the layout (a deck's own, or an earlier one) has the
/// words under a title.
pub(super) fn layout_for(
    deck: &Deck,
    title: &str,
    blocks: Vec<Block>,
    from: &[&Vec<Paragraph>],
) -> Laid {
    let theme = &deck.theme;
    let only = |layout| Pick { layout, part: None };
    let laid = |pick, blocks| Laid {
        pick,
        blocks,
        little: None,
    };
    if blocks.iter().any(|b| matches!(b, Block::Table(_))) {
        return laid(only("table"), blocks);
    }
    if blocks.is_empty() && figure_title(title).is_some() && theme.layout("big-number").is_some() {
        return laid(only("big-number"), blocks);
    }
    // Who said it stands under the words, and the title over them.
    if let ([Block::Quote(_)], [words]) = (blocks.as_slice(), from)
        && let Some(quote) = quotation(words).filter(|q| q.text.is_some() && !same(title, &q.title))
    {
        let part = Some((PartKind::Quote, vec![quote]));
        let layout = "title-only";
        return laid(Pick { layout, part }, blocks);
    }
    let pieces: Vec<Piece> = blocks
        .iter()
        .zip(from)
        .map(|(block, paragraphs)| piece(block, paragraphs))
        .collect();
    let before = Before::of(&deck.slides);
    let picked = pick_after(title, &pieces, before.alike);
    if theme.layout(picked.layout).is_none() {
        return laid(only("title-body"), blocks);
    }
    // One long list in two columns: its first half and its second.
    if picked.layout == "two-columns"
        && let [list] = from
        && let Some((first, second)) = halves(list)
    {
        let half = |points| Block::Text(markdown::to_markdown(points));
        return laid(picked, vec![half(first), half(second)]);
    }
    let only_words = blocks.iter().all(|b| matches!(b, Block::Text(_)));
    if picked.layout == "title-body" && only_words {
        let words: Vec<Paragraph> = from.iter().flat_map(|b| b.iter().cloned()).collect();
        let little = little_of(deck, &words, &before.turns);
        let layout = match little {
            Some(Little::Drawn(_)) if theme.layout("title-only").is_some() => "title-only",
            _ => "title-body",
        };
        return Laid {
            pick: only(layout),
            blocks,
            little,
        };
    }
    laid(picked, blocks)
}

/// Whether a title is the same words as a quotation.
fn same(title: &str, quoted: &str) -> bool {
    repeats(title, &markdown::parse(&escape_inline(quoted, false)))
}

/// A slide as a layout's slots take it: the words for each slot by role, a picture, and what had no slot to go in.
pub(super) struct Filled {
    pub(super) content: BTreeMap<String, String>,
    pub(super) image: Option<(String, String)>,
    pub(super) dropped: usize,
}

fn join(blocks: &[&Block]) -> String {
    blocks
        .iter()
        .map(|b| words(b))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Whether what is under a heading says who said the heading: one short line that is not marked as the quotation itself.
fn is_source(title: &str, texts: &[&Block]) -> bool {
    let [Block::Text(line)] = texts else {
        return false;
    };
    let line = line.trim();
    !line.contains('\n')
        && !line.starts_with(['>', '"', '\u{201c}', '\u{2018}', '\u{ab}', '\u{201e}'])
        && line.chars().count() < title.trim().chars().count()
}

pub(super) fn fill(layout: &str, title: &str, blocks: &[Block]) -> Result<Filled, ToolError> {
    let plain = title;
    let title = escape_inline(title, false);
    let mut content = BTreeMap::new();
    let image = blocks.iter().find_map(|b| match b {
        Block::Image { alt, src } => Some((alt.clone(), src.clone())),
        _ => None,
    });
    let texts: Vec<&Block> = blocks
        .iter()
        .filter(|b| !matches!(b, Block::Image { .. } | Block::Table(_)))
        .collect();
    let mut put = |role: &str, text: String| {
        if !text.is_empty() {
            content.insert(role.to_owned(), text);
        }
    };
    let mut used = texts.len();
    match layout {
        "title" | "section" | "thanks" => {
            put("title", title);
            put("subtitle", join(&texts));
        }
        "title-only" => {
            put("title", title);
            used = 0;
        }
        "two-columns" => {
            put("title", title);
            put(
                "body",
                texts
                    .first()
                    .map(|b| words(b).to_owned())
                    .unwrap_or_default(),
            );
            put("body2", join(texts.get(1..).unwrap_or_default()));
        }
        "title-image" | "image-left" => {
            put("title", title);
            put("body", join(&texts));
        }
        "image-caption" => {
            put("caption", title);
            used = 0;
        }
        "image-full" => {
            put("title", title);
            used = 0;
        }
        "table" | "chart" => {
            put("title", title);
            put("caption", join(&texts));
        }
        "code" => {
            put("title", title);
            put("code", join(&texts));
        }
        "comparison" => {
            if texts.len() < 4 {
                return Err(ToolError::new(
                    "The comparison layout wants four blocks after its heading: a label, its text, a second label and its text.",
                ));
            }
            put("title", title);
            put("label", words(texts[0]).to_owned());
            put("body", words(texts[1]).to_owned());
            put("label2", words(texts[2]).to_owned());
            put("body2", join(&texts[3..]));
        }
        "big-number" if texts.is_empty() && figure_title(plain).is_some() => {
            let (number, label) = figure_title(plain).unwrap_or_default();
            put("number", escape_inline(&number, false));
            put("label", escape_inline(&label, false));
        }
        "big-number" => {
            put("number", title);
            put("label", join(&texts));
        }
        // The title is the quotation itself: it stands once, over who said it.
        "quote"
            if let [only] = texts.as_slice()
                && let Some(quote) = quotation(&markdown::parse(words(only)))
                && let Some(by) = quote.text.filter(|_| same(plain, &quote.title)) =>
        {
            put("quote", escape_inline(&quote.title, false));
            put("caption", escape_inline(&by, false));
        }
        // An outline written from a deck has the quotation as the heading and who said it under it.
        "quote" if texts.is_empty() || is_source(plain, &texts) => {
            put("quote", title);
            put("caption", join(&texts));
        }
        "quote" => {
            put(
                "quote",
                texts
                    .first()
                    .map(|b| words(b).trim_start_matches("> ").to_owned())
                    .unwrap_or_default(),
            );
            put("caption", title);
            used = texts.len().min(1);
        }
        "blank" => used = 0,
        _ => {
            put("title", title);
            put("body", join(&texts));
        }
    }
    let unused = if used < texts.len() {
        texts.len() - used
    } else {
        0
    };
    let dropped = if matches!(
        layout,
        "title-only" | "image-caption" | "image-full" | "blank"
    ) {
        texts.len()
    } else {
        unused
    };
    Ok(Filled {
        content,
        image,
        dropped,
    })
}
