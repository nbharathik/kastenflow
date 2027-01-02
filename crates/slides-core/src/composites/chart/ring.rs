//! A ring in place of a pie: shares of a whole at the left edge, and beside it each name with its share.

use super::calm::{LEAST_PT, chosen, grey};
use super::{
    Align, ChartEl, Data, Face, Parts, Rect, StyleExt, VAlign, cut, filled, fit_pt, number,
    outlined, slice, unit, width, words,
};
use crate::model::Theme;

/// How much of a ring is left empty, and the degrees between two slices.
pub(super) const HOLE: f64 = 0.62;
const BETWEEN: f64 = 1.2;

/// The slices of a ring: the accent for one, and greys that get lighter for the rest.
fn slice_tones(theme: &Theme, n: usize, chosen: usize) -> Vec<String> {
    let rest = n.saturating_sub(1).max(1) as f64;
    let mut at = 0.0;
    (0..n)
        .map(|i| {
            if i == chosen {
                return "accent1".to_owned();
            }
            let strength = 0.75 - 0.5 * at / rest;
            at += 1.0;
            grey(theme, strength)
        })
        .collect()
}

/// The slice to look at (the largest when the chart names none), and the colour of each.
pub(super) fn slice_colors(
    theme: &Theme,
    element: &ChartEl,
    values: &[f64],
) -> (usize, Vec<String>) {
    let largest = (0..values.len())
        .max_by(|a, b| values[*a].total_cmp(&values[*b]).then(b.cmp(a)))
        .unwrap_or(0);
    let pointed = chosen(element)
        .filter(|i| *i < values.len())
        .unwrap_or(largest);
    (pointed, slice_tones(theme, values.len(), pointed))
}

/// The shares of a whole: a ring at the left edge, and beside it each name with its share.
pub(super) fn ring(
    parts: &mut Parts,
    theme: &Theme,
    room: Rect,
    element: &ChartEl,
    data: &Data,
    hole: f64,
) {
    let values: Vec<f64> = data
        .series
        .first()
        .map_or_else(Vec::new, |(_, _, v)| v.iter().map(|x| x.max(0.0)).collect());
    let total: f64 = values.iter().sum();
    let radius = radius_in(&room, data, values.len(), element.legend == Some(false));
    let middle = (room.x + radius, room.y + room.h.min(radius * 2.0) / 2.0);
    if total <= 0.0 {
        let at = Rect {
            x: middle.0 - radius,
            y: middle.1 - radius,
            w: radius * 2.0,
            h: radius * 2.0,
        };
        parts.shape(
            "ellipse",
            at,
            outlined("text2", 1.5).stroke_alpha(0.5),
            None,
        );
        let line = Rect {
            y: middle.1 - 12.0,
            h: 24.0,
            ..at
        };
        words(
            parts,
            line,
            "No data",
            14.0,
            Align::Center,
            VAlign::Middle,
            "text2",
            false,
        );
        return;
    }
    let (pointed, colors) = slice_colors(theme, element, &values);
    let mut from = 0.0;
    for (v, color) in values.iter().zip(&colors) {
        let sweep = 360.0 * v / total;
        let gap = if *v < total {
            BETWEEN.min(sweep * 0.3)
        } else {
            0.0
        };
        if *v > 0.0 {
            slice(
                parts,
                middle,
                radius,
                from + gap / 2.0,
                sweep - gap,
                color,
                hole,
            );
        }
        from += sweep;
    }
    if element.legend == Some(false) {
        return;
    }
    shares(parts, room, radius, data, &values, &colors, pointed);
}

/// The square of a line, the room between it and the share, and between that and the name: all in the height of the letters.
const SQUARE: f64 = 0.6;
const TO_SHARE: f64 = 0.5;
const TO_NAME: f64 = 0.58;

/// How wide the shares are, at this size.
fn share_width(pt: f64) -> f64 {
    width("100%", pt, Face::Sans, true) + unit(pt) * TO_NAME
}

/// Where the lines beside a ring begin.
fn lines_at(room: &Rect, radius: f64) -> f64 {
    room.x + radius * 2.0 + (room.w * 0.11).min(48.0)
}

/// Whether the names have room beside a ring. A long one is cut at any size: a dozen letters of it are enough to know it by.
fn names_fit(room: &Rect, radius: f64, data: &Data, n: usize, pt: f64) -> bool {
    let before = unit(pt) * (SQUARE + TO_SHARE + TO_NAME) + share_width(pt);
    let left = room.x + room.w - lines_at(room, radius) - before;
    data.categories
        .iter()
        .take(n)
        .all(|name| width(name, pt, Face::Sans, true).min(unit(pt) * 6.0) <= left)
}

/// A ring takes up to half of the room, and less where the names beside it would be cut even in the smallest type.
fn radius_in(room: &Rect, data: &Data, n: usize, alone: bool) -> f64 {
    let radius = |share: f64| (room.h.min(room.w * share) / 2.0).max(1.0);
    [0.46, 0.4]
        .map(radius)
        .into_iter()
        .find(|r| alone || names_fit(room, *r, data, n, LEAST_PT))
        .unwrap_or_else(|| radius(0.34))
}

/// A line for each slice: a square of its colour, its share, its name. Beside a small ring the type is made smaller before a name is cut.
fn shares(
    parts: &mut Parts,
    room: Rect,
    radius: f64,
    data: &Data,
    values: &[f64],
    colors: &[String],
    pointed: usize,
) {
    let total: f64 = values.iter().sum();
    let n = values.len().max(1) as f64;
    let x = lines_at(&room, radius);
    let right = room.x + room.w;
    let pt = fit_pt(18.0, LEAST_PT, |pt| {
        unit(pt * 1.9) * n <= radius * 2.0 && names_fit(&room, radius, data, values.len(), pt)
    });
    let row = unit(pt * 1.9);
    let shown = ((room.h / row).floor() as usize).max(1);
    let square = unit(pt) * SQUARE;
    let share_w = share_width(pt);
    let top = room.y + (radius * 2.0 - row * n.min(shown as f64)).max(0.0) / 2.0;
    for (i, v) in values.iter().enumerate().take(shown) {
        let y = top + row * i as f64;
        let mark = Rect {
            x,
            y: y + (row - square) / 2.0,
            w: square,
            h: square,
        };
        parts.shape("rect", mark, filled(&colors[i]), None);
        let share = format!("{}%", number((100.0 * v / total).round()));
        let main = i == pointed;
        let at = Rect {
            x: x + square + unit(pt) * TO_SHARE,
            y,
            w: share_w,
            h: row,
        };
        words(
            parts,
            at,
            &share,
            pt,
            Align::Right,
            VAlign::Middle,
            "text1",
            main,
        );
        let name_x = at.x + share_w + unit(pt) * TO_NAME;
        let name_w = (right - name_x).max(12.0);
        let name = cut(&data.categories[i], name_w, pt);
        let at = Rect {
            x: name_x,
            w: name_w,
            ..at
        };
        words(
            parts,
            at,
            &name,
            pt,
            Align::Left,
            VAlign::Middle,
            "text1",
            main,
        );
    }
}
