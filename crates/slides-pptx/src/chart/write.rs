//! A chart as `c:chartSpace`: a bar, line or pie chart whose numbers are in a workbook the chart points at, so that
//! PowerPoint draws it, restyles it and opens its data.

use slides_core::composites::ChartLook;
use slides_core::{ChartEl, ChartMark, ChartShape};

use super::calm;
use super::data::{Table, column, esc};
use crate::color::Color;
use crate::xml::Xml;

const NS_C: &str = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const NS_A: &str = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CAT_AXIS: u32 = 111_111;
const VAL_AXIS: u32 = 222_222;

/// A solid fill of a colour token or hex value; accent 1 for anything else.
pub(super) fn solid(color: &str) -> String {
    faint(color, None)
}

/// The same, seen through to `alpha`.
pub(super) fn faint(color: &str, alpha: Option<f64>) -> String {
    let mut x = Xml::fragment();
    Color::parse(color)
        .unwrap_or(Color::Scheme("accent1"))
        .solid_fill(&mut x, alpha);
    x.into_string()
}

/// How a series is drawn: a series of a combination says so itself.
#[derive(Clone, Copy, PartialEq)]
enum Mark {
    Column,
    Line,
    Area,
    StackedArea,
    Slices,
}

fn string_cache(items: &[String]) -> String {
    let points: String = items
        .iter()
        .enumerate()
        .map(|(i, t)| format!(r#"<c:pt idx="{i}"><c:v>{}</c:v></c:pt>"#, esc(t)))
        .collect();
    format!(
        r#"<c:strCache><c:ptCount val="{}"/>{points}</c:strCache>"#,
        items.len()
    )
}

/// One colour for each point of a series.
fn points<'a>(colors: impl Iterator<Item = &'a str>, edge: &str) -> String {
    colors
        .enumerate()
        .map(|(n, color)| {
            format!(
                r#"<c:dPt><c:idx val="{n}"/><c:bubble3D val="0"/><c:spPr>{}{edge}</c:spPr></c:dPt>"#,
                solid(color)
            )
        })
        .collect()
}

fn series(table: &Table, j: usize, mark: Mark, look: Option<&ChartLook>) -> String {
    let s = &table.series[j];
    let col = column(j + 1);
    let last = table.categories.len() + 1;
    let color = look
        .and_then(|l| l.series.get(j))
        .map_or(s.color.as_str(), String::as_str);
    let paint = match mark {
        Mark::Line => {
            // The line to look at is the thicker one.
            let main = look.is_none_or(|l| l.pointed == j || l.series.len() > 3);
            let (wide, dot) = if main { (38_100, 7) } else { (25_400, 5) };
            let marker = if look.is_some() {
                r#"<c:marker><c:symbol val="none"/></c:marker>"#.to_owned()
                    + &calm::last_dot(table.categories.len(), color, dot)
            } else {
                format!(
                    r#"<c:marker><c:symbol val="circle"/><c:size val="{dot}"/><c:spPr>{}</c:spPr></c:marker>"#,
                    solid(color)
                )
            };
            format!(
                r#"<c:spPr><a:ln w="{wide}" cap="rnd">{}<a:round/></a:ln></c:spPr>{marker}"#,
                solid(color)
            )
        }
        // Areas that are not stacked are seen through one another.
        Mark::Area => format!(r#"<c:spPr>{}</c:spPr>"#, faint(color, Some(0.6))),
        Mark::StackedArea => format!(r#"<c:spPr>{}</c:spPr>"#, solid(color)),
        Mark::Slices => match look {
            Some(look) => points(look.points.iter().map(|(c, _)| c.as_str()), &calm::edge()),
            None => points((0..table.categories.len()).map(Table::slice_color), ""),
        },
        Mark::Column => {
            let own = look.map_or_else(String::new, |l| {
                points(l.points.iter().map(|(c, _)| c.as_str()), "")
            });
            format!(
                r#"<c:spPr>{}</c:spPr><c:invertIfNegative val="0"/>{own}"#,
                solid(color)
            )
        }
    };
    let straight = if mark == Mark::Line {
        r#"<c:smooth val="0"/>"#
    } else {
        ""
    };
    let said = look.map_or_else(String::new, |l| {
        calm::labels(l, table, j, mark == Mark::Line)
    });
    let numbers: String = s
        .values
        .iter()
        .enumerate()
        .map(|(i, v)| format!(r#"<c:pt idx="{i}"><c:v>{v}</c:v></c:pt>"#))
        .collect();
    format!(
        r#"<c:ser><c:idx val="{j}"/><c:order val="{j}"/><c:tx><c:strRef><c:f>Sheet1!${col}$1</c:f>{}</c:strRef></c:tx>{paint}{said}<c:cat><c:strRef><c:f>Sheet1!$A$2:$A${last}</c:f>{}</c:strRef></c:cat><c:val><c:numRef><c:f>Sheet1!${col}$2:${col}${last}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="{}"/>{numbers}</c:numCache></c:numRef></c:val>{straight}</c:ser>"#,
        string_cache(std::slice::from_ref(&s.name)),
        string_cache(&table.categories),
        table.categories.len()
    )
}

fn labels(on: bool, pie: bool) -> String {
    let (value, percent) = if pie { (0, 1) } else { (1, 0) };
    if on {
        format!(
            r#"<c:dLbls><c:showLegendKey val="0"/><c:showVal val="{value}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="{percent}"/><c:showBubbleSize val="0"/></c:dLbls>"#
        )
    } else {
        String::new()
    }
}

/// What an axis says besides where it is: how its line, its numbers and the lines across from it are drawn.
#[derive(Default)]
pub(super) struct AxisLook {
    pub names: String,
    pub numbers: String,
    pub grid: String,
    /// The scale is left out when the numbers are written at the marks.
    pub no_scale: bool,
    /// The least and the greatest number of the scale, and its step; PowerPoint's own choice when absent.
    pub scale: Option<(f64, f64, f64)>,
    pub format: Option<String>,
}

fn axes(look: &AxisLook) -> String {
    let AxisLook {
        names,
        numbers,
        grid,
        ..
    } = look;
    let gone = u8::from(look.no_scale);
    // Under the chart also when a column goes below zero.
    let side = if names.is_empty() { "nextTo" } else { "low" };
    let lines = if look.no_scale {
        String::new()
    } else {
        format!("<c:majorGridlines>{grid}</c:majorGridlines>")
    };
    // With no scale to read, the marks take all the room there is.
    let scale = look.scale.filter(|_| !look.no_scale);
    let ends = scale.map_or_else(String::new, |(least, greatest, _)| {
        format!(r#"<c:max val="{greatest}"/><c:min val="{least}"/>"#)
    });
    let step = scale.map_or_else(String::new, |(.., s)| {
        format!(r#"<c:majorUnit val="{s}"/>"#)
    });
    let format = look.format.as_deref().map_or_else(
        || r#"formatCode="General" sourceLinked="1""#.to_owned(),
        |f| format!(r#"formatCode="{}" sourceLinked="0""#, esc(f)),
    );
    format!(
        r#"<c:catAx><c:axId val="{CAT_AXIS}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="{side}"/>{names}<c:crossAx val="{VAL_AXIS}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="{VAL_AXIS}"/><c:scaling><c:orientation val="minMax"/>{ends}</c:scaling><c:delete val="{gone}"/><c:axPos val="l"/>{lines}<c:numFmt {format}/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>{numbers}<c:crossAx val="{CAT_AXIS}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/>{step}</c:valAx>"#
    )
}

/// Which of the series are drawn as lines over the columns of the others.
fn is_line(chart: &ChartEl, j: usize) -> bool {
    matches!(
        chart.series.get(j).and_then(|s| s.mark.as_ref()),
        Some(ChartMark::Line)
    )
}

/// The chart part, looking as `look` says or as PowerPoint draws one. `rid` is the relationship id of its workbook.
pub fn chart_xml(chart: &ChartEl, table: &Table, rid: &str, look: Option<&ChartLook>) -> String {
    let shape = chart.shape();
    let count = table.series.len();
    let some = |mark: Mark, which: &dyn Fn(usize) -> bool| -> String {
        (0..count)
            .filter(|j| which(*j))
            .map(|j| series(table, j, mark, look))
            .collect()
    };
    let all = |mark: Mark| some(mark, &|_| true);
    // A calm chart says at each series what is written at its marks.
    let shows = if look.is_some() {
        String::new()
    } else {
        labels(chart.labels, shape.is_round())
    };
    let gap = look.map_or(80, |l| (l.gap * 100.0).round() as i64);
    let ids = format!(r#"<c:axId val="{CAT_AXIS}"/><c:axId val="{VAL_AXIS}"/>"#);
    let columns = |marks: String, grouping: &str| {
        let over = if grouping == "stacked" {
            r#"<c:overlap val="100"/>"#
        } else {
            ""
        };
        format!(
            r#"<c:barChart><c:barDir val="col"/><c:grouping val="{grouping}"/><c:varyColors val="0"/>{marks}{shows}<c:gapWidth val="{gap}"/>{over}{ids}</c:barChart>"#
        )
    };
    let lines = |marks: String| {
        format!(
            r#"<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>{marks}{shows}<c:marker val="1"/>{ids}</c:lineChart>"#
        )
    };
    let areas = |grouping: &str, mark: Mark| {
        format!(
            r#"<c:areaChart><c:grouping val="{grouping}"/><c:varyColors val="0"/>{}{shows}{ids}</c:areaChart>"#,
            all(mark)
        )
    };
    let axis = axes(&look.map_or_else(AxisLook::default, |l| calm::axes(chart, l)));
    // A pie draws the first series only, and a calm one is a ring.
    let slices = || series(table, 0, Mark::Slices, look);
    let ring = |hole: f64| {
        format!(
            r#"<c:doughnutChart><c:varyColors val="1"/>{}{shows}<c:firstSliceAng val="0"/><c:holeSize val="{}"/></c:doughnutChart>"#,
            slices(),
            (hole * 100.0).round().clamp(10.0, 90.0)
        )
    };
    let plot = match shape {
        ChartShape::Columns => columns(all(Mark::Column), "clustered") + &axis,
        ChartShape::StackedColumns => columns(all(Mark::Column), "stacked") + &axis,
        ChartShape::Combo => {
            columns(some(Mark::Column, &|j| !is_line(chart, j)), "clustered")
                + &lines(some(Mark::Line, &|j| is_line(chart, j)))
                + &axis
        }
        ChartShape::Lines | ChartShape::Scatter => lines(all(Mark::Line)) + &axis,
        ChartShape::Areas => areas("standard", Mark::Area) + &axis,
        ChartShape::StackedAreas => areas("stacked", Mark::StackedArea) + &axis,
        ChartShape::Pie | ChartShape::Doughnut if look.is_some() => {
            ring(look.map_or(0.5, |l| l.hole))
        }
        ChartShape::Doughnut => ring(
            chart
                .spec
                .as_ref()
                .and_then(|s| s.inner_radius)
                .unwrap_or(0.5),
        ),
        ChartShape::Pie => format!(
            r#"<c:pieChart><c:varyColors val="1"/>{}{shows}<c:firstSliceAng val="0"/></c:pieChart>"#,
            slices()
        ),
    };
    let title = chart
        .title
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map_or_else(
            || r#"<c:autoTitleDeleted val="1"/>"#.to_owned(),
            |t| {
                if let Some(look) = look {
                    return calm::title(&esc(t), look);
                }
                format!(
                    r#"<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>{}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>"#,
                    esc(t)
                )
            },
        );
    let legend = if chart.legend.unwrap_or(count > 1 || shape.is_round()) {
        look.map_or_else(
            || {
                // Beside a pie, as on the slide: under it the names take the height it needs.
                let side = if shape.is_round() { "r" } else { "b" };
                format!(r#"<c:legend><c:legendPos val="{side}"/><c:overlay val="0"/></c:legend>"#)
            },
            |l| calm::legend(shape, l),
        )
    } else {
        String::new()
    };
    let place = look.map_or_else(|| "<c:layout/>".to_owned(), |l| calm::place(shape, l));
    let words = look.map_or_else(String::new, |l| calm::words(l.names, "text1"));
    format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="{NS_C}" xmlns:a="{NS_A}" xmlns:r="{NS_R}"><c:roundedCorners val="0"/><c:chart>{title}<c:plotArea>{place}{plot}</c:plotArea>{legend}<c:plotVisOnly val="1"/></c:chart>{words}<c:externalData r:id="{rid}"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>"#
    )
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn chart(kind: &str) -> ChartEl {
        serde_json::from_value(json!({
            "id": "e-1", "kind": kind, "title": "Sales & more", "labels": true,
            "categories": ["Q1", "Q2"],
            "series": [{ "name": "North", "values": [1.0, 2.5] }, { "name": "South", "values": [3.0, 4.0], "color": "#ff0000" }]
        }))
        .unwrap()
    }

    fn xml(kind: &str) -> String {
        let c = chart(kind);
        chart_xml(&c, &Table::of(&c).unwrap(), "rId1", None)
    }

    #[test]
    fn a_bar_chart_has_its_series_categories_numbers_and_workbook() {
        let out = xml("bar");
        assert!(
            out.contains(r#"<c:barDir val="col"/><c:grouping val="clustered"/>"#),
            "{out}"
        );
        assert!(
            out.contains("<c:f>Sheet1!$B$1</c:f>") && out.contains("<c:f>Sheet1!$C$2:$C$3</c:f>"),
            "{out}"
        );
        assert!(
            out.contains(r#"<c:pt idx="1"><c:v>2.5</c:v></c:pt>"#),
            "{out}"
        );
        assert!(out.contains("<a:t>Sales &amp; more</a:t>"), "{out}");
        assert!(
            out.contains(r#"<a:srgbClr val="FF0000"/>"#),
            "the series colour"
        );
        assert!(out.contains(r#"<c:externalData r:id="rId1">"#));
        assert!(out.contains(r#"<c:showVal val="1"/>"#));
        assert!(out.contains("<c:legend>"), "two series have a legend");
    }

    #[test]
    fn a_line_has_markers_and_a_pie_draws_the_first_series_in_slices() {
        let line = xml("line");
        assert!(
            line.contains("<c:lineChart>") && line.contains(r#"<c:symbol val="circle"/>"#),
            "{line}"
        );
        // From point to point, as on the slide: a series that says nothing is drawn as a curve.
        assert_eq!(
            line.matches(r#"</c:val><c:smooth val="0"/></c:ser>"#)
                .count(),
            2,
            "{line}"
        );
        let pie = xml("pie");
        assert!(
            pie.contains("<c:pieChart>") && pie.contains(r#"<c:showPercent val="1"/>"#),
            "{pie}"
        );
        assert_eq!(pie.matches("<c:ser>").count(), 1);
        assert_eq!(pie.matches("<c:dPt>").count(), 2);
        assert!(!pie.contains("<c:catAx>"));
    }
}
