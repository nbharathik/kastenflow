//! The look of a chart in the calm designs, in the words of a `c:chartSpace`: one accent and greys, the numbers at the
//! marks and then no scale, faint lines, the name of each line where it ends, and a ring in place of a pie.

use slides_core::composites::ChartLook;
use slides_core::{ChartEl, ChartShape};

use super::data::Table;
use super::write::{AxisLook, faint, solid};

/// Hundredths of a point.
fn size(points: f64) -> i64 {
    (points * 100.0).round() as i64
}

/// The type of words that say nothing about their own.
pub fn words(points: f64, color: &str) -> String {
    typed(points, color, false)
}

fn typed(points: f64, color: &str, bold: bool) -> String {
    format!(
        r#"<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="{}" b="{}">{}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>"#,
        size(points),
        u8::from(bold),
        solid(color)
    )
}

fn line(alpha: f64) -> String {
    format!(
        r#"<c:spPr><a:ln w="9525">{}</a:ln></c:spPr>"#,
        faint("text2", Some(alpha))
    )
}

/// The space between two slices: a line in the colour of the page.
pub fn edge() -> String {
    format!(r#"<a:ln w="19050">{}</a:ln>"#, solid("bg1"))
}

/// A dot at the last point of a line, where its name is.
pub fn last_dot(points: usize, color: &str, dot: u8) -> String {
    format!(
        r#"<c:dPt><c:idx val="{}"/><c:marker><c:symbol val="circle"/><c:size val="{dot}"/><c:spPr>{}</c:spPr></c:marker><c:bubble3D val="0"/></c:dPt>"#,
        points.saturating_sub(1),
        solid(color)
    )
}

/// What a label shows, of the value, the name of the series and the share of the whole.
fn shown(value: bool, name: bool, share: bool) -> String {
    format!(
        r#"<c:showLegendKey val="0"/><c:showVal val="{}"/><c:showCatName val="0"/><c:showSerName val="{}"/><c:showPercent val="{}"/><c:showBubbleSize val="0"/>"#,
        u8::from(value),
        u8::from(name),
        u8::from(share)
    )
}

/// What is written at the marks of series `j`: numbers over columns, a line's name at its end, a slice's share on it.
pub fn labels(look: &ChartLook, table: &Table, j: usize, is_line: bool) -> String {
    if let Some(points) = look.numbers {
        let bold = table.series.len() == 1;
        return format!(
            r#"<c:dLbls>{}<c:dLblPos val="outEnd"/>{}</c:dLbls>"#,
            typed(points, "text1", bold),
            shown(true, false, false)
        );
    }
    if look.points.is_empty() {
        if !is_line || table.series.len() < 2 {
            return String::new();
        }
        // Moved down when the line above ends close by.
        let moved = look.ends.get(j).copied().filter(|d| *d > 0.001);
        let place = moved.map_or_else(String::new, |d| {
            format!(r#"<c:layout><c:manualLayout><c:x val="0"/><c:y val="{d:.4}"/></c:manualLayout></c:layout>"#)
        });
        return format!(
            r#"<c:dLbls><c:dLbl><c:idx val="{}"/>{place}{}<c:dLblPos val="r"/>{}</c:dLbl>{}</c:dLbls>"#,
            table.categories.len().saturating_sub(1),
            typed(look.names, "text1", j == look.pointed),
            shown(false, true, false),
            shown(false, false, false)
        );
    }
    let each: String = look
        .points
        .iter()
        .enumerate()
        .map(|(n, (_, ink))| {
            format!(
                r#"<c:dLbl><c:idx val="{n}"/>{}{}</c:dLbl>"#,
                typed(look.names, ink, n == look.pointed),
                shown(false, false, true)
            )
        })
        .collect();
    format!("<c:dLbls>{each}{}</c:dLbls>", shown(false, false, true))
}

pub fn axes(chart: &ChartEl, look: &ChartLook) -> AxisLook {
    let format = chart
        .spec
        .as_ref()
        .and_then(|s| s.encoding.as_ref())
        .and_then(|e| e.y.as_ref())
        .and_then(|y| y.format.clone());
    AxisLook {
        names: line(0.7),
        numbers: r#"<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>"#.to_owned(),
        grid: line(0.22),
        no_scale: look.numbers.is_some(),
        scale: Some(look.scale),
        format,
    }
}

/// The title at the top left, where the slide's own title begins.
pub fn title(text: &str, look: &ChartLook) -> String {
    format!(
        r#"<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr algn="l"><a:defRPr sz="{0}" b="1"/></a:pPr><a:r><a:rPr lang="en-US" sz="{0}" b="1"/><a:t>{text}</a:t></a:r></a:p></c:rich></c:tx><c:layout><c:manualLayout><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="0"/><c:y val="0"/></c:manualLayout></c:layout><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>"#,
        size(look.title)
    )
}

/// A box in shares of the chart's own.
fn at(target: &str, x: f64, y: f64, w: f64, h: f64) -> String {
    format!(
        r#"<c:layout><c:manualLayout>{target}<c:xMode val="edge"/><c:yMode val="edge"/><c:x val="{x:.4}"/><c:y val="{y:.4}"/><c:w val="{w:.4}"/><c:h val="{h:.4}"/></c:manualLayout></c:layout>"#
    )
}

/// Where the marks are drawn: from the left edge, and over the names under them.
pub fn place(shape: ChartShape, look: &ChartLook) -> String {
    let room = 1.0 - look.top;
    if shape.is_round() {
        return at(
            r#"<c:layoutTarget val="inner"/>"#,
            0.0,
            look.top,
            look.wide,
            room,
        );
    }
    let over = if look.numbers.is_some() { 0.1 } else { 0.03 };
    let left = if look.numbers.is_some() { 0.0 } else { 0.06 };
    // The names of lines stand to the right of them.
    let right = if shape == ChartShape::Lines && look.series.len() > 1 {
        0.18
    } else {
        0.0
    };
    at(
        r#"<c:layoutTarget val="inner"/>"#,
        left,
        look.top + over * room,
        (look.wide - left - right).max(0.1),
        room * (0.86 - over),
    )
}

/// The names of the series in a row at the top left, or of the slices beside their ring. A line has its name at its end.
pub fn legend(shape: ChartShape, look: &ChartLook) -> String {
    if shape == ChartShape::Lines {
        return String::new();
    }
    let (side, place) = if shape.is_round() {
        let h = (look.points.len() as f64 * 0.12).min(1.0 - look.top);
        let y = look.top + (1.0 - look.top - h) / 2.0;
        ("r", at("", look.wide + 0.05, y, 0.24, h))
    } else {
        let h = (look.top * 0.8).clamp(0.05, 0.14);
        let w = (look.series.len() as f64 * 0.16).min(1.0);
        ("t", at("", 0.0, (look.top - h).max(0.0), w, h))
    };
    format!(
        r#"<c:legend><c:legendPos val="{side}"/>{place}<c:overlay val="0"/>{}</c:legend>"#,
        words(look.names, "text1")
    )
}
