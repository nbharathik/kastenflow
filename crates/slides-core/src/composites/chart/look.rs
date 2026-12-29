//! How a calm chart looks, for a program that draws the chart itself (PowerPoint, from the same
//! numbers): the colours, sizes and places the shapes of the slide are drawn with.

use super::calm::{NAME_PT, TITLE_PT, chosen, column_widths, grey, numbers_at, tones};
use super::{ChartEl, ChartShape, Data, data_of, ring, sane, scale, unit};
use crate::lint::color::{Rgb, contrast};
use crate::model::{Element, Theme};
use crate::resolve::box_in;

/// The colours, sizes and places of a calm chart. Sizes are points; places are shares of the chart's own box.
#[derive(Clone, Debug, PartialEq)]
pub struct ChartLook {
    /// The colour of each series, and the one to look at.
    pub series: Vec<String>,
    pub pointed: usize,
    /// The colour of each column of a lone series, or of each slice, and of words on it. Empty when they are the series' own.
    pub points: Vec<(String, String)>,
    /// The size of the numbers over the columns. None when the chart has a scale in their place.
    pub numbers: Option<f64>,
    pub names: f64,
    pub title: f64,
    /// How far down the chart begins, under its title and the names of its series.
    pub top: f64,
    /// How much of the width the columns take, or a ring, which stands at the left.
    pub wide: f64,
    /// The space between two groups of columns, as a share of a column.
    pub gap: f64,
    /// How much of a ring is empty.
    pub hole: f64,
    /// The least and the greatest number of the scale, and the step between two of its lines.
    pub scale: (f64, f64, f64),
    /// How far the name at the end of each line is moved down, so that two do not stand on one another.
    pub ends: Vec<f64>,
}

/// White or black words, whichever reads better on `color`.
fn ink_on(theme: &Theme, color: &str) -> String {
    let (ink, paper) = (&theme.colors.text1, &theme.colors.bg1);
    let ground = Rgb::parse(theme.colors.token(color).unwrap_or(color));
    let reads = |over: &str| match (Rgb::parse(over), ground) {
        (Some(a), Some(b)) => contrast(a, b),
        _ => 0.0,
    };
    let token = if reads(paper) > reads(ink) {
        "bg1"
    } else {
        "text1"
    };
    token.to_owned()
}

/// How `element`, on a slide of `layout`, is drawn in a theme of calm parts; none in any other theme.
pub fn chart_look(theme: &Theme, layout: &str, element: &ChartEl) -> Option<ChartLook> {
    if !theme.is_calm() {
        return None;
    }
    let rect = sane(box_in(theme, layout, &Element::Chart(element.clone()))?);
    let shape = element.shape();
    let several = element.series.len() > 1;
    let pointed = if several {
        chosen(element).unwrap_or(0)
    } else {
        0
    };
    let data = data_of(element, &tones(theme, element.series.len(), pointed));
    let titled = element
        .title
        .as_deref()
        .is_some_and(|t| !t.trim().is_empty());
    let named = several && element.legend != Some(false) && shape != ChartShape::Lines;
    let down = if titled {
        unit(TITLE_PT * 1.25) + 12.0
    } else {
        0.0
    } + if named {
        unit(NAME_PT * 1.5) + 8.0
    } else {
        0.0
    };
    let mut look = ChartLook {
        series: data
            .series
            .iter()
            .map(|(_, color, _)| color.clone())
            .collect(),
        pointed,
        points: Vec::new(),
        numbers: None,
        names: NAME_PT,
        title: TITLE_PT,
        top: (down / rect.h).min(0.5),
        wide: 1.0,
        gap: 0.4,
        hole: ring::HOLE,
        scale: scale_of(&data),
        ends: Vec::new(),
    };
    if shape.is_round() {
        let values: Vec<f64> = data
            .series
            .first()
            .map_or_else(Vec::new, |(_, _, v)| v.iter().map(|x| x.max(0.0)).collect());
        let (pointed, colors) = ring::slice_colors(theme, element, &values);
        look.pointed = pointed;
        look.points = colors
            .into_iter()
            .map(|c| (c.clone(), ink_on(theme, &c)))
            .collect();
        look.wide = ((rect.h - down).min(rect.w * 0.46) / rect.w).clamp(0.1, 1.0);
        if let Some(hole) = element.spec.as_ref().and_then(|s| s.inner_radius) {
            look.hole = hole.clamp(0.1, 0.9);
        }
    } else if shape == ChartShape::Columns {
        let (group, each) = column_widths(rect.w, &data);
        look.numbers = numbers_at(&data, group, each);
        if look.numbers.is_some() {
            look.wide = (group * data.categories.len() as f64 / rect.w).min(1.0);
        }
        let together = each * data.series.len() as f64;
        look.gap = ((group - together) / each).clamp(0.0, 5.0);
        if let (false, Some(at)) = (several, chosen(element)) {
            let quiet = grey(theme, 0.45);
            let own = look.series.first().cloned().unwrap_or_default();
            look.points = (0..data.categories.len())
                .map(|i| if i == at { own.clone() } else { quiet.clone() })
                .map(|c| (c.clone(), ink_on(theme, &c)))
                .collect();
        }
    }
    if shape == ChartShape::Lines && several {
        look.ends = ends(
            &data,
            look.scale,
            unit(NAME_PT * 1.3) / rect.h,
            1.0 - look.top,
        );
    }
    Some(look)
}

fn scale_of(data: &Data) -> (f64, f64, f64) {
    let (least, greatest) = data.extent();
    scale(least, greatest, 5)
}

/// How far down each name is moved from where its line ends, for names `h` high in a chart `room` high.
fn ends(data: &Data, (least, greatest, _): (f64, f64, f64), h: f64, room: f64) -> Vec<f64> {
    let down = |v: f64| room * (greatest - v) / (greatest - least).max(f64::MIN_POSITIVE);
    let mut at: Vec<(usize, f64)> = data
        .series
        .iter()
        .enumerate()
        .map(|(s, (_, _, values))| (s, down(values.last().copied().unwrap_or(0.0))))
        .collect();
    at.sort_by(|a, b| a.1.total_cmp(&b.1));
    let mut out = vec![0.0; at.len()];
    let mut free = f64::MIN;
    for (s, y) in at {
        let to = y.max(free);
        out[s] = to - y;
        free = to + h;
    }
    out
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn chart(kind: &str) -> ChartEl {
        serde_json::from_value(json!({ "id": "e-1", "kind": kind, "x": 64, "y": 164, "w": 832, "h": 260,
            "categories": ["Walking", "Cycling"], "series": [{ "name": "Energy", "values": [0.75, 0.15] }],
            "spec": { "highlight": 1 } }))
        .unwrap()
    }

    #[test]
    fn a_drawn_chart_and_an_exported_one_share_their_colours_and_sizes() {
        let theme = crate::themes::light();
        let look = chart_look(&theme, "blank", &chart("bar")).unwrap();
        assert_eq!(look.points[1].0, "accent1");
        assert_eq!(look.points[0].0, grey(&theme, 0.45));
        assert!(look.numbers.is_some() && look.wide < 0.7, "{look:?}");
        let ring = chart_look(&theme, "blank", &chart("pie")).unwrap();
        assert_eq!(ring.points[1].0, "accent1");
        let two =
            json!([{ "name": "A", "values": [1.0, 20.0] }, { "name": "B", "values": [2.0, 20.0] }]);
        let mut lines = chart("line");
        lines.series = serde_json::from_value(two).unwrap();
        let apart = chart_look(&theme, "blank", &lines).unwrap().ends;
        assert!(apart[0] == 0.0 && apart[1] > 0.05, "{apart:?}");
        assert_eq!(
            chart_look(&crate::themes::before_calm(), "blank", &chart("bar")),
            None
        );
    }
}
