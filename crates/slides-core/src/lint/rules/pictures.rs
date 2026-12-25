//! Words over a picture. The contrast rule leaves them out, because it cannot know what the picture shows
//! there; this one says so, unless what lies between makes them readable over any picture.

use crate::model::Element;
use crate::resolve::{background_of, layout_of};

use super::super::color::{Rgb, contrast};
use super::super::extent;
use super::super::geometry::holds_point;
use super::super::scene::{Leaf, Scene, is_blank, together};
use super::super::texts::{color_of, describe_leaf, parts, sentence, shown_runs};
use super::contrast::LARGE_RATIO;
use super::{Found, Sink, element_of};

const BLACK: Rgb = Rgb(0.0, 0.0, 0.0);
const WHITE: Rgb = Rgb(1.0, 1.0, 1.0);

/// What may be behind some words: the darkest and the lightest it can be.
#[derive(Clone, Copy)]
struct Ground {
    dark: Rgb,
    light: Rgb,
}

impl Ground {
    fn plain(color: Rgb) -> Ground {
        Ground {
            dark: color,
            light: color,
        }
    }

    /// The ground with a picture on it, which may be anything from black to white there.
    fn under_picture(self, opacity: f64) -> Ground {
        Ground {
            dark: BLACK.over(opacity, self.dark),
            light: WHITE.over(opacity, self.light),
        }
    }

    fn under_fill(self, color: Rgb, alpha: f64) -> Ground {
        Ground {
            dark: color.over(alpha, self.dark),
            light: color.over(alpha, self.light),
        }
    }

    /// The least contrast `ink` can have here.
    fn least(self, ink: Rgb) -> f64 {
        let l = ink.luminance();
        if l >= self.dark.luminance() && l <= self.light.luminance() {
            return 1.0;
        }
        contrast(ink, self.dark).min(contrast(ink, self.light))
    }
}

/// What is behind the words of the leaf at `index`, when a picture of the slide's own is there. A picture the
/// layout draws is left out: whoever made the layout chose where its words stand on it.
fn over_picture(scene: &Scene, index: usize) -> Option<Ground> {
    let leaf = &scene.leaves[index];
    let words = extent::of_words(scene, leaf)?;
    let (x, y) = (words.x + words.w / 2.0, words.y + words.h / 2.0);
    let own = scene.slide.background.is_some();
    let pictured = scene.paper.is_none()
        && background_of(&scene.deck.theme, scene.slide)
            .and_then(|b| b.image.as_deref())
            .is_some_and(|i| !i.trim().is_empty());
    let mut found = pictured && own;
    let mut ground = match scene.paper {
        Some(paper) => Ground::plain(paper),
        None if found => Ground::plain(WHITE).under_picture(1.0),
        None => return None,
    };
    if found && layout_of(&scene.deck.theme, scene.slide).is_some_and(|l| !l.elements.is_empty()) {
        // What the layout draws lies between the two, and may well be there for the words.
        return None;
    }
    for lower in &scene.leaves[..=index] {
        let holds = lower.rect.is_some_and(|at| holds_point(at, x, y));
        if lower.undrawn || !holds || !together(lower.visible, leaf.visible) {
            continue;
        }
        let style = lower.el.base().style.as_ref();
        let opacity = style.and_then(|s| s.opacity).unwrap_or(1.0);
        match lower.el {
            Element::Image(_) if lower.owner.is_none() => {
                ground = ground.under_picture(opacity);
                found = true;
            }
            // A shade that blends away was laid for the words; how strong it is under them is not known.
            Element::Text(_) | Element::Shape(_) if style.is_some_and(|s| s.gradient.is_some()) => {
                found = false;
            }
            Element::Text(_) | Element::Shape(_) => {
                let fill = style.and_then(|s| s.fill.as_ref());
                let Some(fill) = fill else { continue };
                let hex = scene.deck.theme.resolve_color(&fill.color);
                let Some(color) = hex.and_then(|h| Rgb::parse(&h)) else {
                    continue;
                };
                ground = ground.under_fill(color, fill.alpha.unwrap_or(1.0) * opacity);
            }
            _ => {}
        }
    }
    found.then_some(ground)
}

/// The least contrast any words of a leaf can have on `ground`.
fn least(scene: &Scene, leaf: &Leaf, ground: Ground) -> f64 {
    let theme = &scene.deck.theme;
    let mut least = f64::INFINITY;
    for part in parts(scene, leaf) {
        for paragraph in &part.text.paragraphs {
            for run in shown_runs(paragraph) {
                if let Some(ink) = color_of(theme, &part.base, paragraph, run) {
                    least = least.min(ground.least(ink));
                }
            }
        }
    }
    least
}

pub fn text_on_picture(scene: &Scene, sink: &mut Sink) {
    for (index, leaf) in scene.leaves.iter().enumerate() {
        let words = matches!(leaf.el, Element::Text(_) | Element::Shape(_))
            && parts(scene, leaf).iter().any(|p| !is_blank(&p.text));
        if leaf.undrawn || leaf.owner.is_some() || !words {
            continue;
        }
        let Some(ground) = over_picture(scene, index) else {
            continue;
        };
        if least(scene, leaf, ground) >= LARGE_RATIO {
            continue;
        }
        sink.add(Found {
            rule: "text-on-picture",
            order: leaf.z + 1,
            key: leaf.el.id(),
            rank: 0.0,
            element: Some(element_of(scene, leaf.unit)),
            message: sentence(&format!(
                "{} lies on a picture with nothing solid between, so whether it can be read cannot be checked.",
                describe_leaf(leaf)
            )),
            hint: "Give the text a solid fill (patch_elements), move it beside the picture (transform_elements), or use a layout with a place for both (apply_layout: image-full, title-image).",
        });
    }
}
