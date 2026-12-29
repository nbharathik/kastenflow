//! The adjust values of a preset shape (`a:avLst`): the angles of a ring piece, the head of an arrow.

use crate::import::dom::Node;

/// The values a preset with more than one starts from, in its own order. A file writes only the ones
/// that were changed, and a deck lists them all up to the last.
fn defaults(preset: &str) -> &'static [i64] {
    match preset {
        "blockArc" => &[10_800_000, 0, 25_000],
        "pie" => &[0, 16_200_000],
        "arc" => &[16_200_000, 0],
        "chord" => &[2_700_000, 16_200_000],
        "rightArrow" | "leftArrow" | "upArrow" | "downArrow" | "leftRightArrow" | "upDownArrow"
        | "notchedRightArrow" | "stripedRightArrow" | "corner" => &[50_000, 50_000],
        "bentArrow" => &[25_000, 25_000, 25_000, 43_750],
        "bentUpArrow" | "leftUpArrow" | "leftRightUpArrow" => &[25_000, 25_000, 25_000],
        "uturnArrow" => &[25_000, 25_000, 25_000, 43_750, 75_000],
        "quadArrow" => &[22_500, 22_500, 22_500],
        "curvedRightArrow" | "curvedLeftArrow" | "curvedUpArrow" | "curvedDownArrow" => {
            &[25_000, 50_000, 25_000]
        }
        "circularArrow" => &[12_500, 1_142_319, 20_457_681, 10_800_000, 12_500],
        "leftCircularArrow" => &[12_500, -1_142_319, 1_142_319, 10_800_000, 12_500],
        "leftRightCircularArrow" => &[12_500, 1_142_319, 20_457_681, 11_942_319, 12_500],
        "swooshArrow" => &[25_000, 16_667],
        "rightArrowCallout" | "leftArrowCallout" | "upArrowCallout" | "downArrowCallout" => {
            &[25_000, 25_000, 25_000, 64_977]
        }
        "leftRightArrowCallout" | "upDownArrowCallout" => &[25_000, 25_000, 25_000, 48_123],
        "quadArrowCallout" => &[18_515, 18_515, 18_515, 48_123],
        "wedgeRectCallout" | "wedgeEllipseCallout" | "cloudCallout" => &[-20_833, 62_500],
        "wedgeRoundRectCallout" => &[-20_833, 62_500, 16_667],
        "callout1" | "borderCallout1" | "accentCallout1" | "accentBorderCallout1" => {
            &[18_750, -8_333, 112_500, -38_333]
        }
        "callout2" | "borderCallout2" | "accentCallout2" | "accentBorderCallout2" => {
            &[18_750, -8_333, 18_750, -16_667, 112_500, -46_667]
        }
        "callout3" | "borderCallout3" | "accentCallout3" | "accentBorderCallout3" => &[
            18_750, -8_333, 18_750, -16_667, 100_000, -16_667, 112_963, -8_333,
        ],
        "halfFrame" => &[33_333, 33_333],
        "round2SameRect" | "round2DiagRect" | "snip2SameRect" => &[16_667, 0],
        "snip2DiagRect" => &[0, 16_667],
        "snipRoundRect" => &[16_667, 16_667],
        "leftBrace" | "rightBrace" => &[8_333, 50_000],
        "ribbon" | "ribbon2" => &[16_667, 50_000],
        "ellipseRibbon" | "ellipseRibbon2" => &[25_000, 50_000, 12_500],
        "leftRightRibbon" => &[50_000, 50_000, 16_667],
        "wave" => &[12_500, 0],
        "doubleWave" => &[6_250, 0],
        "gear6" => &[15_000, 3_526],
        "gear9" => &[10_000, 1_763],
        "nonIsoscelesTrapezoid" => &[25_000, 25_000],
        "mathEqual" => &[23_520, 11_760],
        "mathNotEqual" => &[23_520, 6_600_000, 11_760],
        "mathDivide" => &[23_520, 5_880, 11_760],
        _ => &[],
    }
}

/// Which value a guide is, from 0: `adj` is the only one of its preset, `adj2` the second. Others
/// (`hf`, `vf`) are constants of the preset and no choice of anybody.
fn place(name: &str) -> Option<usize> {
    match name.strip_prefix("adj")? {
        "" => Some(0),
        n => n.parse::<usize>().ok()?.checked_sub(1),
    }
}

/// The value of `val 25000`. A guide may be a formula too, which no adjust value a program writes is.
fn value(formula: &str) -> Option<i64> {
    let number = formula.trim().strip_prefix("val")?.trim();
    number.parse::<i32>().ok().map(i64::from)
}

/// The adjust values a `a:prstGeom` names, in the preset's order; empty when it names none, so the
/// preset's own are used. A rounded rectangle's one is its radius, which the style holds.
pub fn read(geometry: &Node) -> Vec<i64> {
    let preset = geometry.attr("prst").unwrap_or("rect");
    let Some(list) = geometry.child("a:avLst").filter(|_| preset != "roundRect") else {
        return Vec::new();
    };
    let own = defaults(preset);
    let mut found = vec![None; own.len().max(1)];
    for guide in list.children_named("a:gd") {
        let at = guide.attr("name").and_then(place);
        let given = guide.attr("fmla").and_then(value);
        if let (Some(slot), Some(given)) = (at.and_then(|at| found.get_mut(at)), given) {
            *slot = Some(given);
        }
    }
    if found.iter().all(Option::is_none) {
        return Vec::new();
    }
    let or_own = |(i, v): (usize, Option<i64>)| v.or(own.get(i).copied());
    found.into_iter().enumerate().filter_map(or_own).collect()
}

#[cfg(test)]
mod tests {
    use crate::import::shapes::sp;
    use crate::import::testing::{with_parts, xml};
    use crate::import::themefile::FormatScheme;
    use slides_core::Element;

    /// The shape a file from elsewhere makes of a preset with these guides.
    fn shape(preset: &str, guides: &str) -> (Vec<i64>, Option<f64>) {
        let node = xml(&format!(
            r#"<p:sp><p:nvSpPr><p:cNvPr id="2" name="Piece"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1905000" cy="952500"/></a:xfrm><a:prstGeom prst="{preset}"><a:avLst>{guides}</a:avLst></a:prstGeom><a:solidFill><a:srgbClr val="336699"/></a:solidFill></p:spPr></p:sp>"#
        ));
        let mut out = Vec::new();
        with_parts(&[], FormatScheme::default(), |cx| {
            sp::convert(cx, &node, &mut out)
        });
        match out.as_slice() {
            [Element::Shape(s)] => (
                s.adjust.clone(),
                s.base.style.as_ref().and_then(|style| style.radius),
            ),
            other => panic!("one shape: {other:?}"),
        }
    }

    #[test]
    fn a_ring_piece_a_pie_and_an_arrow_keep_what_was_set() {
        let ring = r#"<a:gd name="adj1" fmla="val 16200000"/><a:gd name="adj2" fmla="val 5400000"/><a:gd name="adj3" fmla="val 12000"/>"#;
        assert_eq!(shape("blockArc", ring).0, [16_200_000, 5_400_000, 12_000]);
        let pie = r#"<a:gd name="adj2" fmla="val 5400000"/><a:gd name="adj1" fmla="val 0"/>"#;
        assert_eq!(shape("pie", pie).0, [0, 5_400_000], "in the preset's order");
        // Only the second was changed: the first is the preset's own.
        let arrow = r#"<a:gd name="adj2" fmla="val 80000"/>"#;
        assert_eq!(shape("rightArrow", arrow).0, [50_000, 80_000]);
        assert_eq!(shape("rightArrow", "").0, Vec::<i64>::new());
        let callout = r#"<a:gd name="adj1" fmla="val -45000"/>"#;
        assert_eq!(shape("wedgeRectCallout", callout).0, [-45_000, 62_500]);
    }

    #[test]
    fn what_is_no_plain_value_is_passed_over() {
        let odd = r#"<a:gd name="adj1" fmla="*/ w 1 2"/><a:gd name="adj9" fmla="val 1"/><a:gd name="adj0" fmla="val 1"/><a:gd name="x"/><a:gd name="adj2" fmla="val 99999999999999999999"/>"#;
        assert_eq!(shape("blockArc", odd).0, Vec::<i64>::new());
        let star = r#"<a:gd name="adj" fmla="val 30000"/><a:gd name="hf" fmla="val 105146"/>"#;
        assert_eq!(shape("star5", star).0, [30_000]);
    }

    #[test]
    fn a_rounded_corner_is_still_the_radius_of_the_style() {
        let (adjust, radius) = shape("roundRect", r#"<a:gd name="adj" fmla="val 25000"/>"#);
        assert_eq!((adjust, radius), (Vec::new(), Some(25.0)));
    }
}
