//! The pictures of a slide: beside its words, in a row, and how a picture sits in the place it gets.

use serde_json::Value;

use super::Block;
use super::build::{GAP, Sizes, element_of, is_media, media_elements, text_element};
use super::form::chars;
use super::text_paragraphs;
use crate::model::{Element, ImageEl, Paragraph, Theme};
use crate::resolve::Rect;

/// How much wider than tall a picture is.
pub(super) fn shape(src: &str, sizes: &Sizes) -> f64 {
    sizes
        .get(src)
        .filter(|(w, h)| *w > 0.0 && *h > 0.0)
        .map_or(16.0 / 9.0, |(w, h)| w / h)
}

/// The largest box of a shape in `area`, in the middle of it.
pub(super) fn inside(area: Rect, shape: f64) -> Rect {
    let w = area.w.min(area.h * shape);
    let h = w / shape;
    Rect {
        x: area.x + (area.w - w) / 2.0,
        y: area.y + (area.h - h) / 2.0,
        w,
        h,
    }
}

/// Whether a picture fills a place without much of it being cut off.
pub(super) fn fills(src: &str, sizes: &Sizes, place: Rect) -> bool {
    let (picture, place) = (shape(src, sizes), place.w / place.h.max(1.0));
    sizes.contains_key(src) && picture.min(place) >= picture.max(place) * 0.8
}

/// The words of a slide with a picture: a sentence alone is larger than a point.
fn beside_words(theme: &Theme, blocks: &[Block]) -> Vec<Paragraph> {
    let words = text_paragraphs(blocks);
    crate::arrange::as_lead(theme, &words).unwrap_or(words)
}

/// The words at the left and the pictures at the right of `area`, or in the two `places` a layout has for them.
pub(super) fn beside(
    theme: &Theme,
    blocks: &[Block],
    area: Rect,
    places: Option<(Rect, Rect)>,
    sizes: &Sizes,
) -> Option<Vec<Element>> {
    let words = beside_words(theme, blocks);
    let pictures: Vec<&Block> = blocks.iter().filter(|b| is_media(b)).collect();
    let only_pictures = pictures.iter().all(|b| matches!(b, Block::Image { .. }));
    if words.is_empty() || pictures.is_empty() || !only_pictures {
        return None;
    }
    if let Some((left, right)) = places {
        let mut out = vec![text_element(words, left)];
        match pictures.as_slice() {
            [Block::Image { src, .. }] => {
                let whole = fills(src, sizes, right);
                let place = if whole {
                    right
                } else {
                    inside(right, shape(src, sizes))
                };
                let mut picture = element_of(pictures[0], place)?;
                if let (true, Element::Image(image)) = (whole, &mut picture) {
                    image
                        .extra
                        .insert(ImageEl::FIT.to_owned(), Value::from(ImageEl::COVER));
                }
                out.push(picture);
            }
            _ => out.extend(media_elements(blocks, right, sizes)),
        }
        return Some(out);
    }
    // Few words leave the picture more of the slide.
    let share = if chars(&words) <= 160 { 0.42 } else { 0.5 };
    let left = Rect {
        w: area.w * share,
        ..area
    };
    let from = area.w * share + GAP * 2.0;
    // The picture begins where the letters beside it do, and ends where the words of a full line would.
    let down = 12.0_f64.min(area.h / 10.0);
    let right = Rect {
        x: area.x + from,
        y: area.y + down,
        w: (area.w - from - 9.6).max(1.0),
        h: area.h - down,
    };
    let mut out = vec![text_element(words, left)];
    out.extend(media_elements(blocks, right, sizes));
    Some(out)
}

/// Two or three pictures in a row, equally tall, each in its own shape.
pub(super) fn row(blocks: &[Block], area: Rect, sizes: &Sizes) -> Option<Vec<Element>> {
    let shapes: Vec<f64> = blocks
        .iter()
        .map(|b| match b {
            Block::Image { src, .. } => Some(shape(src, sizes)),
            _ => None,
        })
        .collect::<Option<_>>()?;
    if !(2..=3).contains(&shapes.len()) {
        return None;
    }
    let gap = GAP * 2.0;
    let room = area.w - gap * (shapes.len() - 1) as f64;
    let h = (room / shapes.iter().sum::<f64>()).min(area.h);
    let mut x = area.x;
    blocks
        .iter()
        .zip(shapes)
        .map(|(block, shape)| {
            let w = h * shape;
            let place = Rect { x, y: area.y, w, h };
            x += w + gap;
            element_of(block, place)
        })
        .collect()
}
