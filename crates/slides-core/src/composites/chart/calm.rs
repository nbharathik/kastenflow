//! The charts of the designs: one accent and greys, the numbers written at the marks when there is
//! room for them (and then no scale), names at the ends of lines, and a ring in place of a pie. What
//! the chart says stands at its top left, on the edge the slide's title stands on.

use super::{
    Align, Axes, ChartEl, ChartShape, Ctx, Data, Element, Face, Parts, Rect, StyleExt, VAlign,
    axes, bands, clip, combo, cut, dots, filled, fit_pt, line_count, notes, outlined, ring, sane,
    unit, width, words,
};
use crate::lint::color::Rgb;
use crate::model::{LegendOrient, Theme};

/// Points: the chart's own title, the names under and beside marks, and the numbers at them.
pub(super) const TITLE_PT: f64 = 18.0;
pub(super) const NAME_PT: f64 = 15.0;
pub(super) const LEAST_PT: f64 = 12.0;
/// The widest a column, and the room of one group of columns, is drawn.
const WIDEST_COLUMN: f64 = 176.0;
const WIDEST_GROUP: f64 = 260.0;

/// `text2` at a strength on the paper, as a colour of its own.
pub(super) fn grey(theme: &Theme, strength: f64) -> String {
    let c = &theme.colors;
    match (Rgb::parse(&c.text2), Rgb::parse(&c.bg1)) {
        (Some(ink), Some(paper)) => ink.over(strength, paper).hex(),
        _ => "text2".to_owned(),
    }
}

/// The colours of `n` series: the accent for the one to look at, greys for the others. Past three
/// the greys can no longer be told apart, and the theme's quiet accents take over.
pub(super) fn tones(theme: &Theme, n: usize, chosen: usize) -> Vec<String> {
    let accent = "accent1".to_owned();
    if n > 3 {
        return (0..n).map(|i| format!("accent{}", i % 6 + 1)).collect();
    }
    let mut greys = [0.72, 0.4].iter().map(|s| grey(theme, *s));
    (0..n)
        .map(|i| {
            if i == chosen {
                accent.clone()
            } else {
                greys.next().unwrap_or_else(|| "text2".to_owned())
            }
        })
        .collect()
}

/// The series or, in a chart of one, the category that is pointed out.
pub(super) fn chosen(element: &ChartEl) -> Option<usize> {
    element.spec.as_ref().and_then(|s| s.highlight)
}

pub(super) fn expand(cx: &Ctx, element: &ChartEl) -> Vec<Element> {
    let rect = sane(cx.rect);
    let mut parts = Parts::new(cx.id, rect);
    let shape = element.shape();
    let several = element.series.len() > 1;
    let pointed = if several {
        chosen(element).unwrap_or(0)
    } else {
        0
    };
    let palette = tones(cx.theme, element.series.len(), pointed);
    let data = super::data_of(element, &palette);
    let mut room = title(&mut parts, rect, element);
    let ends = matches!(shape, ChartShape::Lines) && element.legend != Some(false);
    if !shape.is_round() && several && !ends && element.legend != Some(false) {
        room = legend(&mut parts, room, &data, element.legend_orient().cloned());
    }
    let mut late = Parts::new(&format!("{}.t", cx.id), rect);
    if !shape.is_round() {
        room = notes::titled(&mut late, room, &data);
    }
    match shape {
        ChartShape::Columns => columns(&mut parts, cx.theme, room, element, &data),
        ChartShape::Lines => lines(&mut parts, room, element, &data, pointed, several && ends),
        ChartShape::Pie => ring::ring(&mut parts, cx.theme, room, element, &data, ring::HOLE),
        ChartShape::Doughnut => {
            let hole = element
                .spec
                .as_ref()
                .and_then(|s| s.inner_radius)
                .map_or(ring::HOLE, |r| r.clamp(0.1, 0.9));
            ring::ring(&mut parts, cx.theme, room, element, &data, hole);
        }
        ChartShape::Scatter => dots::scatter(&mut parts, room, element, &data),
        ChartShape::StackedColumns => bands::stacked_columns(&mut parts, room, element, &data),
        ChartShape::Areas | ChartShape::StackedAreas => {
            bands::areas(&mut parts, room, element, &data);
        }
        ChartShape::Combo => combo(&mut parts, room, element, &data),
    }
    let mut out = parts.finish();
    out.extend(late.finish());
    out
}

/// The chart's title at the top left, and the room under it.
fn title(parts: &mut Parts, rect: Rect, element: &ChartEl) -> Rect {
    let Some(title) = element
        .title
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(|t| clip(t, 200))
    else {
        parts.skip();
        return rect;
    };
    let pt = fit_pt(TITLE_PT, LEAST_PT, |pt| {
        line_count(&title, rect.w, pt, Face::Sans, true) <= 2 && unit(pt * 2.6) <= rect.h * 0.3
    });
    let lines = line_count(&title, rect.w, pt, Face::Sans, true).clamp(1, 2) as f64;
    let h = unit(pt * 1.25) * lines;
    let at = Rect { h, ..rect };
    words(
        parts,
        at,
        &title,
        pt,
        Align::Left,
        VAlign::Top,
        "text1",
        true,
    );
    under(rect, h + 12.0)
}

fn under(r: Rect, down: f64) -> Rect {
    Rect {
        y: r.y + down,
        h: (r.h - down).max(1.0),
        ..r
    }
}

/// The names of the series in a row at the top left, each after a small square of its colour; at the
/// foot when the chart asks for that.
fn legend(parts: &mut Parts, room: Rect, data: &Data, at: Option<LegendOrient>) -> Rect {
    let row = unit(NAME_PT * 1.5);
    let foot = matches!(at, Some(LegendOrient::Bottom));
    let y = if foot { room.y + room.h - row } else { room.y };
    let square = unit(NAME_PT) * 0.6;
    let mut x = room.x;
    let each = room.w / data.series.len() as f64 - square - 32.0;
    for (name, color, _) in &data.series {
        let name = cut(name, each.max(24.0), NAME_PT);
        let w = width(&name, NAME_PT, Face::Sans, false) + 4.0;
        let mark = Rect {
            x,
            y: y + (row - square) / 2.0,
            w: square,
            h: square,
        };
        parts.shape("rect", mark, filled(color), None);
        x += square + 8.0;
        let at = Rect { x, y, w, h: row };
        words(
            parts,
            at,
            &name,
            NAME_PT,
            Align::Left,
            VAlign::Middle,
            "text1",
            false,
        );
        x += w + 24.0;
    }
    if foot {
        Rect {
            h: (room.h - row - 8.0).max(1.0),
            ..room
        }
    } else {
        under(room, row + 8.0)
    }
}

/// A thin line across, from `x` for `w`.
fn across(parts: &mut Parts, x: f64, y: f64, w: f64, strong: bool) {
    let style = outlined("text2", 1.0).stroke_alpha(if strong { 0.7 } else { 0.22 });
    parts.line(Rect { x, y, w, h: 0.0 }, style);
}

/// The size of the numbers over columns `each` wide, in groups of `group`; none when there is no room for them.
pub(super) fn numbers_at(data: &Data, group: f64, each: f64) -> Option<f64> {
    let spare = if data.series.len() > 1 {
        0.0
    } else {
        group * 0.2
    };
    let fits = |pt: f64| {
        let widest = data
            .series
            .iter()
            .flat_map(|(_, _, v)| v)
            .map(|v| width(&data.num(*v), pt, Face::Sans, true))
            .fold(0.0, f64::max);
        widest <= each + spare
    };
    fits(LEAST_PT).then(|| fit_pt(18.0, LEAST_PT, fits))
}

/// The room of a group of columns, and how wide each column in it is, in a chart `w` wide.
pub(super) fn column_widths(w: f64, data: &Data) -> (f64, f64) {
    let n = data.categories.len().max(1) as f64;
    let m = data.series.len().max(1) as f64;
    let group = (w / n).min(WIDEST_GROUP);
    (group, (group * 0.72 / m).min(WIDEST_COLUMN))
}

/// Columns: with the number over each when every one has room for its own, or against a scale.
fn columns(parts: &mut Parts, theme: &Theme, room: Rect, element: &ChartEl, data: &Data) {
    let n = data.categories.len().max(1) as f64;
    let m = data.series.len().max(1) as f64;
    let (group, each) = column_widths(room.w, data);
    let Some(value_pt) = numbers_at(data, group, each) else {
        let found = axes(parts, room, data);
        return super::bars_on(parts, &found, element, data, &all(data));
    };
    let name_pt = name_size(data, group - 10.0);
    let names_h = name_height(data, group - 10.0, name_pt);
    let value_h = unit(value_pt * 1.35);
    let (least, greatest) = data.extent();
    let below = if least < 0.0 { value_h } else { 0.0 };
    let plot_h = (room.h - names_h - 8.0 - value_h - below).max(1.0);
    let span = (greatest - least).max(f64::MIN_POSITIVE);
    let y_of = |v: f64| room.y + value_h + plot_h * (greatest - v) / span;
    let zero = y_of(0.0);
    let single = data.series.len() == 1;
    let pointed = single.then(|| chosen(element)).flatten();
    let quiet = grey(theme, 0.45);
    for (i, name) in data.categories.iter().enumerate() {
        // A chart of a few columns begins at the left edge, like everything else on the slide.
        let left = room.x + group * i as f64;
        for (s, (_, color, values)) in data.series.iter().enumerate() {
            let v = values[i];
            let color = match pointed {
                Some(at) if at != i => &quiet,
                _ => color,
            };
            let top = y_of(v.max(0.0));
            let h = (y_of(v.min(0.0)) - top).max(1.0);
            let gap = if m > 1.0 { 1.5 } else { 0.0 };
            let x = left + each * s as f64 + gap;
            let w = (each - 2.0 * gap).max(1.0);
            parts.shape("rect", Rect { x, y: top, w, h }, filled(color), None);
            let y = if v >= 0.0 { top - value_h } else { top + h };
            // The words over a lone column begin with it; over one of several they stand on its middle.
            let (align, at) = if single {
                (
                    Align::Left,
                    Rect {
                        x,
                        y,
                        w: (each + group * 0.2).min(group),
                        h: value_h,
                    },
                )
            } else {
                (
                    Align::Center,
                    Rect {
                        x: x - 6.0,
                        y,
                        w: w + 12.0,
                        h: value_h,
                    },
                )
            };
            words(
                parts,
                at,
                &data.num(v),
                value_pt,
                align,
                VAlign::Middle,
                "text1",
                single,
            );
        }
        let at = Rect {
            x: left,
            y: room.y + room.h - names_h,
            w: (group - 10.0).max(1.0),
            h: names_h,
        };
        words(
            parts,
            at,
            name,
            name_pt,
            Align::Left,
            VAlign::Top,
            "text1",
            false,
        );
    }
    across(parts, room.x, zero, group * n - (group - each * m), true);
}

fn all(data: &Data) -> Vec<usize> {
    (0..data.series.len()).collect()
}

fn name_size(data: &Data, room: f64) -> f64 {
    fit_pt(NAME_PT, 10.0, |pt| {
        data.categories
            .iter()
            .all(|c| line_count(c, room, pt, Face::Sans, false) <= 2)
    })
}

fn name_height(data: &Data, room: f64, pt: f64) -> f64 {
    let lines = data
        .categories
        .iter()
        .map(|c| line_count(c, room, pt, Face::Sans, false).clamp(1, 2))
        .max()
        .unwrap_or(1);
    unit(pt * 1.25) * lines as f64
}

/// Lines, the one to look at in the accent and thicker, each with its name where it ends.
fn lines(
    parts: &mut Parts,
    room: Rect,
    element: &ChartEl,
    data: &Data,
    pointed: usize,
    named: bool,
) {
    let names_w = if named {
        data.series
            .iter()
            .map(|(name, ..)| width(name, NAME_PT, Face::Sans, true))
            .fold(0.0, f64::max)
            .min(room.w * 0.28)
            + 14.0
    } else {
        0.0
    };
    let plot = Rect {
        w: (room.w - names_w).max(1.0),
        ..room
    };
    let found = axes(parts, plot, data);
    // The one to look at is drawn last, over the others.
    let mut order: Vec<usize> = all(data);
    order.sort_by_key(|s| *s == pointed);
    for &s in &order {
        stroke(
            parts,
            &found,
            element,
            data,
            s,
            s == pointed || data.series.len() > 3,
        );
    }
    if named {
        ends(parts, &found, data, names_w - 10.0);
    }
}

fn stroke(parts: &mut Parts, found: &Axes, element: &ChartEl, data: &Data, s: usize, main: bool) {
    let (_, color, values) = &data.series[s];
    let points: Vec<(f64, f64)> = values
        .iter()
        .enumerate()
        .map(|(i, v)| (found.x(i), found.y(*v)))
        .collect();
    for pair in points.windows(2) {
        let ((x1, y1), (x2, y2)) = (pair[0], pair[1]);
        let at = Rect {
            x: x1,
            y: y1.min(y2),
            w: x2 - x1,
            h: (y2 - y1).abs(),
        };
        let line = parts.line(at, outlined(color, if main { 3.5 } else { 2.25 }));
        if y2 < y1 {
            line.base_mut().flip_v = true;
        }
    }
    let last = points.len().saturating_sub(1);
    for (i, ((x, y), v)) in points.iter().zip(values).enumerate() {
        // A dot where the line ends, and at each number that is written; alone, a point is all there is.
        if i == last || element.labels {
            let r = if main { 5.0 } else { 3.5 };
            let at = Rect {
                x: x - r,
                y: y - r,
                w: r * 2.0,
                h: r * 2.0,
            };
            parts.shape("ellipse", at, filled(color), None);
        }
        if element.labels {
            let h = unit(LEAST_PT * 1.4);
            let at = super::centred(*x, y - h - 6.0, 56.0, h);
            words(
                parts,
                at,
                &data.num(*v),
                LEAST_PT + 1.0,
                Align::Center,
                VAlign::Middle,
                "text1",
                false,
            );
        }
    }
}

/// The names at the ends of the lines, moved apart where two lines end close together.
fn ends(parts: &mut Parts, found: &Axes, data: &Data, w: f64) {
    let h = unit(NAME_PT * 1.3);
    let last = data.categories.len().saturating_sub(1);
    let x = found.x(last) + 12.0;
    let mut at: Vec<(usize, f64)> = data
        .series
        .iter()
        .enumerate()
        .map(|(s, (_, _, values))| (s, found.y(values[last]) - h / 2.0))
        .collect();
    at.sort_by(|a, b| a.1.total_cmp(&b.1));
    let mut free = f64::MIN;
    for (s, y) in at {
        let y = y.max(free);
        free = y + h;
        let (name, ..) = &data.series[s];
        let room = Rect {
            x,
            y,
            w: w + found.plot.x + found.plot.w - found.x(last),
            h,
        };
        let name = cut(name, room.w, NAME_PT);
        words(
            parts,
            room,
            &name,
            NAME_PT,
            Align::Left,
            VAlign::Middle,
            "text1",
            s == 0,
        );
    }
}
