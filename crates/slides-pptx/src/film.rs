//! What is left of a living animation in a file: its picture, and where it was asked for, its film.
//!
//! Whoever exports hands in an ordinary picture element that says two more things in its extra fields: `film`, the MP4
//! to play in the place of the picture (which is its poster), and `animationFile`, the file the picture was made from.
//! The film is written as PowerPoint writes a video of its own. The file's path and how it behaves on its slide go
//! into a tag of the shape, which PowerPoint keeps and shows to nobody, so an import can find the animation again.

use serde_json::{Value, json};
use slides_core::{ANIMATION_KEY, ImageEl};

use crate::cx::Cx;
use crate::import::dom::Node;
use crate::layouts::open_root;
use crate::rels;
use crate::timing::Counter;
use crate::xml::Xml;

/// The field of a picture that names its film.
const FILM_KEY: &str = "film";
/// The field of a picture that names the animation it was made from.
pub const FROM_KEY: &str = "animationFile";
/// The name of the shape's tag, in capitals as PowerPoint writes the names of tags.
const TAG: &str = "KASTENANIMATION";

/// A film on the page being written, for its timing.
#[derive(Clone, Debug, PartialEq)]
pub struct Film {
    pub shape: u32,
    pub milliseconds: i64,
    pub looped: bool,
    /// Starts with a click; otherwise with the page.
    pub click: bool,
}

/// The relationships a picture that was an animation needs.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Living {
    /// The film, as `a:videoFile` links it and as `p14:media` embeds it.
    video: Option<(String, String)>,
    tags: Option<String>,
}

impl Living {
    pub fn is_film(&self) -> bool {
        self.video.is_some()
    }

    /// What goes into the picture's `p:nvPr`, after its placeholder.
    pub fn write(&self, x: &mut Xml) {
        if let Some((link, _)) = &self.video {
            x.leaf("a:videoFile", &[("r:link", link)]);
        }
        if let Some(tags) = &self.tags {
            x.open("p:custDataLst");
            x.leaf("p:tags", &[("r:id", tags)]);
            x.close();
        }
        if let Some((_, embed)) = &self.video {
            x.open("p:extLst");
            x.open("p:ext")
                .attr("uri", "{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}");
            x.leaf(
                "p14:media",
                &[
                    (
                        "xmlns:p14",
                        "http://schemas.microsoft.com/office/powerpoint/2010/main",
                    ),
                    ("r:embed", embed),
                ],
            );
            x.close();
            x.close();
        }
    }
}

/// `<p:cNvPr>` of a film: a click on it plays it, so a link of the element's own gives way.
pub fn write_c_nv_pr(x: &mut Xml, id: u32, name: &str, alt: Option<&str>) {
    x.open("p:cNvPr")
        .int("id", i64::from(id))
        .attr("name", name);
    if let Some(alt) = alt.filter(|a| !a.is_empty()) {
        x.attr("descr", alt);
    }
    x.leaf(
        "a:hlinkClick",
        &[("r:id", ""), ("action", "ppaction://media")],
    );
    x.close();
}

/// Puts the film and the tag of a picture in the file. A film that cannot be used leaves its poster, and a warning.
pub fn prepare(cx: &mut Cx, el: &ImageEl, shape: u32) -> Living {
    let mut living = Living::default();
    if let Some(film) = el.extra.get(FILM_KEY) {
        let path = film.get("src").and_then(Value::as_str).unwrap_or_default();
        match cx.film(path) {
            Ok(stored) => {
                let target = stored.target();
                living.video = Some((
                    cx.rels.add(rels::VIDEO, &target),
                    cx.rels.add(rels::MEDIA, &target),
                ));
                let seconds = film.get("seconds").and_then(Value::as_f64).unwrap_or(1.0);
                let says = |key: &str| film.get(key).and_then(Value::as_bool).unwrap_or(false);
                cx.films.push(Film {
                    shape,
                    milliseconds: ((seconds * 1000.0).round() as i64).max(1),
                    looped: says("loop"),
                    click: says("click"),
                });
            }
            Err(reason) => cx.warn(format!("{reason}; its picture is in its place")),
        }
    }
    // Only a file that says which slide is which says which animation is which.
    if cx.tags.is_some()
        && let Some(from) = el.extra.get(FROM_KEY).and_then(Value::as_str)
    {
        let mut said = json!({ "src": from });
        if let Some(how) = el.extra.get(ANIMATION_KEY) {
            said[ANIMATION_KEY] = how.clone();
        }
        let mut x = Xml::document();
        open_root(&mut x, "p:tagLst");
        x.leaf("p:tag", &[("name", TAG), ("val", &said.to_string())]);
        x.close();
        let tags = &mut cx.shared.animation_tags;
        tags.push(x.finish());
        let target = format!("../tags/animation{}.xml", tags.len());
        living.tags = Some(cx.rels.add(rels::TAGS, &target));
    }
    living
}

/// The animation a part of tags names: its file, and how it behaves on its slide.
pub fn read(tags: &Node) -> Option<(String, Option<Value>)> {
    let tag = tags.children_named("p:tag").find(|tag| {
        tag.attr("name")
            .is_some_and(|name| name.eq_ignore_ascii_case(TAG))
    })?;
    let said: Value = serde_json::from_str(tag.attr("val")?).ok()?;
    let src = said.get("src")?.as_str()?;
    slides_core::is_animation_path(src).then(|| {
        (
            src.to_owned(),
            said.get(ANIMATION_KEY)
                .filter(|how| how.is_object())
                .cloned(),
        )
    })
}

/// A step of the main sequence that starts films: by itself as the page comes, or with a click.
fn start(n: &mut Counter, films: &[&Film], click: bool) -> String {
    let mut calls = String::new();
    for (i, film) in films.iter().enumerate() {
        let node = match (i, click) {
            (0, true) => "clickEffect",
            (0, false) => "afterEffect",
            _ => "withEffect",
        };
        calls.push_str(&format!(
            r#"<p:par><p:cTn id="{}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="{node}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="{}" dur="{}" fill="hold"/><p:tgtEl><p:spTgt spid="{}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>"#,
            n.next(),
            n.next(),
            film.milliseconds,
            film.shape
        ));
    }
    // The main sequence is number 2: what begins with it begins with the page.
    let with_page = if click {
        ""
    } else {
        r#"<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>"#
    };
    format!(
        r#"<p:par><p:cTn id="{}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>{with_page}</p:stCondLst><p:childTnLst><p:par><p:cTn id="{}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{calls}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>"#,
        n.next(),
        n.next()
    )
}

/// The films that start with the page, as one step of the main sequence; nothing when none does.
pub fn with_page(n: &mut Counter, films: &[Film]) -> String {
    let own: Vec<&Film> = films.iter().filter(|f| !f.click).collect();
    if own.is_empty() {
        String::new()
    } else {
        start(n, &own, false)
    }
}

/// The films that wait for a click, all with the same one.
pub fn with_click(n: &mut Counter, films: &[Film]) -> String {
    let own: Vec<&Film> = films.iter().filter(|f| f.click).collect();
    if own.is_empty() {
        String::new()
    } else {
        start(n, &own, true)
    }
}

/// The `p:video` of each film, which stands beside the main sequence.
pub fn nodes(n: &mut Counter, films: &[Film]) -> String {
    films
        .iter()
        .map(|film| {
            let again = if film.looped {
                r#" repeatCount="indefinite""#
            } else {
                ""
            };
            format!(
                r#"<p:video><p:cMediaNode vol="80000"><p:cTn id="{}"{again} fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="{}"/></p:tgtEl></p:cMediaNode></p:video>"#,
                n.next(),
                film.shape
            )
        })
        .collect()
}
