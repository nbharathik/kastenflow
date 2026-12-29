//! What comes from another deck and keeps the look it had there. A deck has one theme, so the look is
//! written out: a slide goes on a layout made of its own one (its ground, its decoration, the sizes,
//! colours and typefaces of its slots), and words and colours that only name the theme say what they
//! stood for.

use serde_json::Value;

use super::layouts::free_name;
use super::util::each_mut;
use crate::composites::expanded_group;
use crate::model::{
    Background, CellBorders, CodeTheme, Element, Extra, Layout, Slide, TableEl, Text, TextStyle,
    Theme, cell_look, drawn_table_style,
};
use crate::resize::{Fit, scale_theme};
use crate::resolve::background_of;
use crate::themes::is_dark;

/// The text style of words that say none, in a box of no slot.
const PLAIN: &str = "body";

/// The fields that hold a colour, wherever in an element they are.
const COLOURS: [&str; 4] = ["color", "highlight", "bulletColor", "fill"];

/// The size of the words of a style on a list's level.
fn size_at(style: &TextStyle, level: u8) -> f64 {
    let below = usize::from(level).checked_sub(1);
    below
        .and_then(|at| style.levels.get(at).or(style.levels.last()))
        .copied()
        .unwrap_or(style.size)
}

/// The typeface a name stands for in the theme; a family's name is itself.
fn family(theme: &Theme, font: &str) -> String {
    match font {
        "heading" => theme.fonts.heading.family.clone(),
        "body" => theme.fonts.body.family.clone(),
        "code" => theme.fonts.code.family.clone(),
        other => other.to_owned(),
    }
}

/// Every colour that names one of the theme's, as the colour it is there.
fn write_out_colours(theme: &Theme, value: &mut Value) {
    match value {
        Value::Object(fields) => {
            for (key, field) in fields {
                match field {
                    Value::String(name) if COLOURS.contains(&key.as_str()) => {
                        if let Some(hex) = theme.colors.token(name) {
                            *name = hex.to_owned();
                        }
                    }
                    other => write_out_colours(theme, other),
                }
            }
        }
        Value::Array(items) => {
            for item in items {
                write_out_colours(theme, item);
            }
        }
        _ => {}
    }
}

/// The words with the typeface, size and colour they had. `base` is the style of their box; with
/// `slotted` that style goes along with the slot, so only what departs from it is written out.
fn write_out_words(theme: &Theme, base: &str, slotted: bool, text: &mut Text) {
    for paragraph in &mut text.paragraphs {
        let named = paragraph
            .style
            .take()
            .filter(|name| theme.text_style(name).is_some());
        let whole = named.is_some() || !slotted;
        let style = theme
            .text_style(named.as_deref().unwrap_or(base))
            .or_else(|| theme.text_style(PLAIN));
        let level = paragraph.level.unwrap_or(0);
        for run in &mut paragraph.runs {
            if let Some(font) = &run.font {
                run.font = Some(family(theme, font));
            } else if run.code {
                run.font = Some(family(theme, "code"));
            }
            let Some(style) = style.filter(|_| whole) else {
                continue;
            };
            run.font.get_or_insert_with(|| family(theme, &style.font));
            run.size.get_or_insert_with(|| size_at(style, level));
            run.color.get_or_insert_with(|| style.color.clone());
            run.bold |= style.bold;
            run.italic |= style.italic;
        }
        if let Some(style) = style.filter(|_| whole) {
            paragraph.align = paragraph.align.take().or_else(|| style.align.clone());
            paragraph.line_spacing = paragraph.line_spacing.or(style.line_spacing);
            paragraph.space_before = paragraph.space_before.or(style.space_before);
            paragraph.space_after = paragraph.space_after.or(style.space_after);
            if paragraph.list.is_some() {
                paragraph.bullet_size = paragraph.bullet_size.or(style.bullet_size);
                if paragraph.bullet_color.is_none() {
                    paragraph.bullet_color.clone_from(&style.bullet_color);
                }
            }
        }
    }
}

/// A table with what its style makes of each cell written on the cell.
fn write_out_table(theme: &Theme, table: &mut TableEl) {
    let style = drawn_table_style(theme, table);
    let (rows, cols) = (table.rows.len(), table.columns.len());
    let header = table.header_row;
    for (r, row) in table.rows.iter_mut().enumerate() {
        for (c, cell) in row.cells.iter_mut().enumerate() {
            let look = style
                .as_ref()
                .map(|s| cell_look(s, header, rows, cols, r, c))
                .unwrap_or_default();
            let bare = cell.text.clone();
            write_out_words(theme, PLAIN, false, &mut cell.text);
            // A style's own colour for the words is under the words' own, not under the theme's.
            if let Some(color) = look.text {
                let pairs = cell.text.paragraphs.iter_mut().zip(&bare.paragraphs);
                for (now, was) in pairs.flat_map(|(n, w)| n.runs.iter_mut().zip(&w.runs)) {
                    if was.color.is_none() {
                        now.color = Some(color.to_owned());
                    }
                }
            }
            cell.fill = cell.fill.take().or(look.fill);
            let own = cell.borders.get_or_insert_with(CellBorders::default);
            own.top = own.top.take().or(look.top);
            own.right = own.right.take().or(look.right);
            own.bottom = own.bottom.take().or(look.bottom);
            own.left = own.left.take().or(look.left);
        }
    }
}

/// Whether a composite is drawn in the theme's colours on the slide's own ground, so that it cannot
/// be read on a ground of the other kind.
fn on_the_ground(element: &Element) -> bool {
    matches!(
        element,
        Element::Chart(_)
            | Element::TokenProbs(_)
            | Element::CardGrid(_)
            | Element::Chat(_)
            | Element::StepLabel(_)
            | Element::Citation(_)
    )
}

/// The style of the slot an element fills on `layout`, if it fills one.
fn slot_style<'a>(theme: &'a Theme, layout: &str, element: &Element) -> Option<&'a str> {
    let role = element.base().placeholder.as_deref()?;
    let slot = theme.layout(layout)?.placeholder(role)?;
    Some(slot.style.as_deref().unwrap_or(PLAIN))
}

/// Writes the look `from` gives these elements of a slide on `layout` on the elements themselves, for
/// a deck whose ground is dark or not (`onto_dark`). A chart, table or block of code stays one: only
/// what could not be read on the other ground becomes the shapes it is drawn with.
pub(super) fn write_out(from: &Theme, layout: &str, elements: &mut [Element], onto_dark: bool) {
    let other_ground = is_dark(&from.colors) != onto_dark;
    for element in elements.iter_mut() {
        if other_ground
            && on_the_ground(element)
            && let Some(drawn) = expanded_group(from, layout, element)
        {
            *element = drawn;
        }
    }
    each_mut(elements, &mut |element| {
        let slot = slot_style(from, layout, element);
        let base = slot.unwrap_or(PLAIN);
        match element {
            Element::Text(e) => write_out_words(from, base, slot.is_some(), &mut e.text),
            Element::Shape(e) => {
                if let Some(text) = &mut e.text {
                    write_out_words(from, base, slot.is_some(), text);
                }
            }
            Element::Connector(e) => {
                if let Some(text) = &mut e.label {
                    write_out_words(from, "caption", false, text);
                }
            }
            Element::Table(e) => write_out_table(from, e),
            Element::Code(e) if e.theme.is_none() => {
                let light = from.is_calm() && !is_dark(&from.colors);
                e.theme = Some(if light {
                    CodeTheme::Light
                } else {
                    CodeTheme::Dark
                });
            }
            Element::Math(e) if e.color.is_none() => e.color = Some("text1".to_owned()),
            _ => {}
        }
        // What cannot be read back is left as it was: a paste never loses an element for its colours.
        if let Ok(mut value) = serde_json::to_value(&*element) {
            write_out_colours(from, &mut value);
            if let Ok(made) = serde_json::from_value(value) {
                *element = made;
            }
        }
    });
}

/// The layout of `from` a slide is on, with its look written out: a layout that brings its own ground,
/// decoration and text styles, whatever theme it stands in. The styles are named for the slot.
fn own_layout(
    from: &Theme,
    layout: &Layout,
    onto_dark: bool,
) -> (Layout, Vec<(String, TextStyle)>) {
    let mut made = layout.clone();
    let mut decoration = if layout.hide_master {
        Vec::new()
    } else {
        from.master.clone()
    };
    decoration.append(&mut made.elements);
    write_out(from, &layout.name, &mut decoration, onto_dark);
    made.elements = decoration;
    made.hide_master = true;
    let ground = made.background.take().unwrap_or(Background {
        color: None,
        image: None,
        extra: Extra::new(),
    });
    let color = ground.color.as_deref().unwrap_or("bg1");
    made.background = Some(Background {
        color: from.resolve_color(color),
        ..ground
    });
    let mut styles = Vec::new();
    for def in &mut made.placeholders {
        let named = def.style.as_deref().unwrap_or(PLAIN);
        let Some(mut style) = from
            .text_style(named)
            .or_else(|| from.text_style(PLAIN))
            .cloned()
        else {
            continue;
        };
        style.font = family(from, &style.font);
        style.color = from.resolve_color(&style.color).unwrap_or(style.color);
        style.bullet_color = style
            .bullet_color
            .and_then(|color| from.resolve_color(&color));
        def.style = Some(def.role.clone());
        styles.push((def.role.clone(), style));
    }
    (made, styles)
}

/// Whether the layout `there` is `made` under another name, its text styles included.
fn is_same(theme: &Theme, there: &Layout, made: &Layout, styles: &[(String, TextStyle)]) -> bool {
    if there.placeholders.len() != made.placeholders.len() {
        return false;
    }
    let mut as_made = there.clone();
    as_made.name.clone_from(&made.name);
    as_made.label.clone_from(&made.label);
    for (def, wanted) in as_made.placeholders.iter_mut().zip(&made.placeholders) {
        let look = styles.iter().find(|(role, _)| *role == def.role);
        let has = def.style.as_deref().and_then(|name| theme.text_style(name));
        if look.map(|(_, style)| style) != has {
            return false;
        }
        def.style.clone_from(&wanted.style);
    }
    as_made == *made
}

/// Puts slides of a deck with the theme `from` on layouts of their own in `theme`, and writes the rest
/// of their look on their elements. A layout that an earlier paste brought is used again. `fit` takes
/// what the layouts say to the size of this deck; the slides themselves are refitted after this.
pub(super) fn keep_own_look(theme: &mut Theme, from: &Theme, fit: &Fit, slides: &mut [Slide]) {
    let mut fitted = from.clone();
    scale_theme(&mut fitted, fit);
    let onto_dark = is_dark(&theme.colors);
    for slide in slides {
        let Some(layout) = from.layout(&slide.layout) else {
            continue;
        };
        write_out(from, &layout.name, &mut slide.elements, onto_dark);
        if slide.background.is_some() {
            slide.background = background_of(from, slide).cloned().map(|b| Background {
                color: from.resolve_color(b.color.as_deref().unwrap_or("bg1")),
                ..b
            });
        }
        let Some(refitted) = fitted.layout(&layout.name) else {
            continue;
        };
        let (mut made, styles) = own_layout(&fitted, refitted, onto_dark);
        if let Some(there) = theme
            .layouts
            .iter()
            .find(|there| is_same(theme, there, &made, &styles))
        {
            slide.layout.clone_from(&there.name);
            continue;
        }
        let name = free_name(theme, &format!("{} {}", from.name, made.label));
        made.label = format!("{}, {}", made.label, from.name);
        made.name.clone_from(&name);
        for def in &mut made.placeholders {
            def.style = def.style.take().map(|role| format!("{name}.{role}"));
        }
        for (role, style) in styles {
            theme.text_styles.insert(format!("{name}.{role}"), style);
        }
        theme.layouts.push(made);
        slide.layout = name;
    }
}
