//! What stands on a slide beside its words: pictures, tables, code, formulas and flowcharts, each in the room it is
//! given. A picture keeps its shape; it is cropped only where a layout wants it to fill a side, and only a little.

use serde_json::Value;

use crate::ids::IdGen;
use crate::model::{Base, Crop, Deck, Element, ImageEl, Size, Slide, Theme};
use crate::ops::{AddMermaid, Cx, DiagramBox, Op};
use crate::page::{self, Block, Sizes};
use crate::resolve::Rect;
use crate::table_fit;

/// The most of a picture that may be cut away, as a share of its width or height.
const MOST_CUT: f64 = 0.24;

fn r2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// The size of a picture in pixels, when the host said.
pub(super) fn size_of(src: &str, sizes: &Sizes) -> Option<(f64, f64)> {
    sizes
        .get(src)
        .copied()
        .filter(|(w, h)| *w > 0.0 && *h > 0.0)
}

/// Fits a picture of `size` in the slot `slot`: cropped to fill it when little is lost, else whole, in a box of its
/// own inside the slot. A picture of unknown size fills the slot without being stretched.
pub(super) fn fit_slot(image: &mut ImageEl, size: Option<(f64, f64)>, slot: Rect) {
    let Some((w, h)) = size else {
        image
            .extra
            .insert("fit".to_owned(), Value::String("cover".to_owned()));
        return;
    };
    let (shape, wanted) = (w / h, slot.w / slot.h);
    let cut = 1.0 - (shape / wanted).min(wanted / shape);
    if cut <= 0.005 {
        return;
    }
    if cut > MOST_CUT {
        let at = inside(size, slot);
        let base = std::mem::replace(&mut image.base, Base::new(""));
        image.base = base.place(r2(at.x), r2(at.y), r2(at.w), r2(at.h));
        return;
    }
    let edge = (cut / 2.0 * 10_000.0).round() / 10_000.0;
    let (across, down) = if shape > wanted {
        (edge, 0.0)
    } else {
        (0.0, edge)
    };
    image.crop = Some(Crop {
        left: across,
        right: across,
        top: down,
        bottom: down,
        extra: crate::model::Extra::new(),
    });
}

/// The largest box of a picture's shape inside `room`, in the middle of it. 16 by 9 when its size is not known.
fn inside(size: Option<(f64, f64)>, room: Rect) -> Rect {
    let (w, h) = size.unwrap_or((16.0, 9.0));
    let scale = (room.w / w).min(room.h / h);
    let (w, h) = (w * scale, h * scale);
    Rect {
        x: room.x + (room.w - w) / 2.0,
        y: room.y + (room.h - h) / 2.0,
        w,
        h,
    }
}

/// A flowchart written as Mermaid, drawn as boxes and arrows; None when it is not one that can be read.
fn flowchart(
    theme: &Theme,
    size: &Size,
    source: &str,
    room: Rect,
    ids: &mut IdGen,
) -> Option<Element> {
    let mut deck = Deck {
        format: crate::model::FORMAT_NAME.to_owned(),
        format_version: crate::FORMAT_VERSION,
        id: "d-flowchart".to_owned(),
        title: String::new(),
        size: size.clone(),
        theme: theme.clone(),
        slides: vec![Slide::new("s-flowchart", "blank")],
        sections: Vec::new(),
        present: crate::model::Present::default(),
        archive: Vec::new(),
        extra: crate::model::Extra::new(),
    };
    let mut cx = Cx {
        deck: &mut deck,
        ids,
        refs: None,
    };
    let area = DiagramBox {
        x: r2(room.x),
        y: r2(room.y),
        w: r2(room.w),
        h: r2(room.h),
    };
    AddMermaid {
        slide: "s-flowchart".to_owned(),
        source: source.to_owned(),
        area: Some(area),
    }
    .run(&mut cx)
    .ok()?;
    deck.slides[0].elements.pop()
}

/// Where the elements of a slide are made for.
pub(super) struct Place<'a> {
    pub theme: &'a Theme,
    pub size: &'a Size,
    pub sizes: &'a Sizes,
}

/// A picture, a table, code or a formula as an element in `room`. Ids are left empty.
pub(super) fn thing(place: &Place, block: &Block, room: Rect, ids: &mut IdGen) -> Option<Element> {
    if let Block::Code { language, code } = block
        && language.eq_ignore_ascii_case("mermaid")
        && let Some(drawn) = flowchart(place.theme, place.size, code, room, ids)
    {
        return Some(drawn);
    }
    let mut made = page::media_elements(std::slice::from_ref(block), room, place.sizes);
    table_fit::suit_columns(place.theme, &mut made);
    let mut element = made.pop()?;
    match (&mut element, block) {
        (Element::Table(table), _) => {
            // As tall as its rows need, never taller than its room.
            for row in &mut table.rows {
                row.height = None;
            }
            let heights = table_fit::rows(place.theme, table, room.w, 1.0);
            table.base.h = Some(r2(heights.iter().sum::<f64>().min(room.h)));
        }
        (Element::Image(image), Block::Image { src, .. }) => {
            let at = inside(size_of(src, place.sizes), room);
            let base = std::mem::replace(&mut image.base, Base::new(""));
            image.base = base.place(r2(at.x), r2(at.y), r2(at.w), r2(at.h));
        }
        // A widget is drawn as large as its place allows, whatever its lines are.
        (Element::Code(code), _) if code.language.eq_ignore_ascii_case("widget") => {
            code.base.h = Some(r2(room.h));
        }
        (Element::Code(code), _) => {
            code.base.h = Some(r2(room
                .h
                .min(code.code.lines().count().max(1) as f64 * 30.0 + 36.0)));
        }
        _ => {}
    }
    Some(element)
}
