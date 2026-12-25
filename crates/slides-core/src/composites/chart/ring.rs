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
    let radius = (room.h.min(room.w * 0.46) / 2.0).max(1.0);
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

/// A line for each slice: a square of its colour, its share, its name.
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
    let pt = fit_pt(18.0, LEAST_PT, |pt| unit(pt * 1.9) * n <= radius * 2.0);
    let row = unit(pt * 1.9);
    let shown = ((room.h / row).floor() as usize).max(1);
    let square = unit(pt) * 0.6;
    let x = room.x + radius * 2.0 + 48.0;
    let share_w = width("100%", pt, Face::Sans, true) + 14.0;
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
            x: x + square + 12.0,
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
        let name_x = at.x + share_w + 14.0;
        let name_w = (room.x + room.w - name_x).max(12.0);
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
