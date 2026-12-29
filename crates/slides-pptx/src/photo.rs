//! Photographs on their way into a file: without the place, the time and the camera, the right way
//! up, and without the part that was cropped away.
//!
//! `slides_core::photo` takes a picture's own words out and leaves its pixels as they are. Only where
//! the pixels have to change, or where a picture is not one it can read, is it drawn again here.

use std::io::Cursor;

use image::codecs::gif::GifDecoder;
use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::{PngDecoder, PngEncoder};
use image::codecs::webp::WebPDecoder;
use image::metadata::Orientation;
use image::{AnimationDecoder, DynamicImage, ImageDecoder, ImageEncoder, ImageFormat, ImageReader};
use slides_core::photo::clean;

/// How good a JPEG is that had to be drawn again: nobody sees that it was.
const QUALITY: u8 = 92;

/// The most of a picture a crop may cut, so a crop that cuts everything still shows a sliver.
const MOST_CUT: f64 = 0.99;

/// The four cuts of a crop, as fractions of the whole picture that keep something showing.
pub(crate) fn cuts(left: f64, top: f64, right: f64, bottom: f64) -> [f64; 4] {
    let [left, top, right, bottom] = [left, top, right, bottom].map(|cut| {
        if cut.is_finite() {
            cut.clamp(0.0, MOST_CUT)
        } else {
            0.0
        }
    });
    [
        left,
        top,
        right.min(MOST_CUT - left),
        bottom.min(MOST_CUT - top),
    ]
}

/// The picture without what a camera or a program wrote into it. A turned photograph still says which
/// way up it is. Nothing when it cannot be read.
pub fn plain(bytes: &[u8]) -> Option<Vec<u8>> {
    clean(bytes)
        .ok()
        .map(|(_, out)| out)
        .or_else(|| redrawn(bytes, None))
}

/// The same with its pixels the right way up, for a program that shows them as they are stored.
/// Nothing when it cannot be read.
pub fn upright(bytes: &[u8]) -> Option<Vec<u8>> {
    let out = plain(bytes)?;
    if way_of(&out).is_none_or(|way| way == Orientation::NoTransforms) {
        return Some(out);
    }
    redrawn(&out, None).or(Some(out))
}

/// Only what is left of the picture once `cuts` (left, top, right and bottom, as parts of the whole)
/// are gone, the right way up. Nothing for a picture that moves or cannot be read.
pub fn cut(bytes: &[u8], cuts: [f64; 4]) -> Option<Vec<u8>> {
    redrawn(bytes, Some(cuts))
}

/// The same for a crop as a deck has it, which can be any numbers.
pub fn cut_to(bytes: &[u8], left: f64, top: f64, right: f64, bottom: f64) -> Option<Vec<u8>> {
    cut(bytes, cuts(left, top, right, bottom))
}

fn way_of(bytes: &[u8]) -> Option<Orientation> {
    let reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    reader.into_decoder().ok()?.orientation().ok()
}

/// Whether the picture is more than one: drawn again, it would stand still.
fn moves(bytes: &[u8], format: ImageFormat) -> bool {
    let source = Cursor::new(bytes);
    match format {
        ImageFormat::Gif => {
            GifDecoder::new(source).is_ok_and(|d| d.into_frames().take(2).count() > 1)
        }
        ImageFormat::Png => PngDecoder::new(source).is_ok_and(|d| d.is_apng().unwrap_or(false)),
        ImageFormat::WebP => WebPDecoder::new(source).is_ok_and(|d| d.has_animation()),
        _ => false,
    }
}

/// The colour profile, when it is one for the colours the picture is written with again. That of a
/// picture for print (CMYK) is not: its colours are others by then.
fn profile_for(image: &DynamicImage, profile: Option<Vec<u8>>) -> Option<Vec<u8>> {
    let wanted: &[u8] = if image.color().has_color() {
        b"RGB "
    } else {
        b"GRAY"
    };
    profile.filter(|p| p.get(16..20) == Some(wanted))
}

/// The pixels a side keeps, from one to another: all that are shown even in part, and at least one.
fn kept(size: u32, before: f64, after: f64) -> (u32, u32) {
    let whole = f64::from(size);
    // A hair's breadth of a number that cannot be written exactly is no pixel.
    let from = ((whole * before + 1e-6).floor() as u32).min(size - 1);
    let to = ((whole * (1.0 - after) - 1e-6).ceil() as u32).clamp(from + 1, size);
    (from, to)
}

fn redrawn(bytes: &[u8], cuts: Option<[f64; 4]>) -> Option<Vec<u8>> {
    let reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    let format = reader.format()?;
    if moves(bytes, format) {
        return None;
    }
    let mut decoder = reader.into_decoder().ok()?;
    let way = decoder.orientation().ok()?;
    let profile = decoder.icc_profile().ok().flatten();
    let mut image = DynamicImage::from_decoder(decoder).ok()?;
    image.apply_orientation(way);
    if let Some([left, top, right, bottom]) = cuts {
        let (x, to_x) = kept(image.width(), left, right);
        let (y, to_y) = kept(image.height(), top, bottom);
        image = image.crop_imm(x, y, to_x - x, to_y - y);
    }
    let profile = profile_for(&image, profile);
    let mut out = Vec::new();
    // What is not written again as it was is written as a PNG, which loses nothing.
    if format == ImageFormat::Jpeg {
        write(
            &image,
            JpegEncoder::new_with_quality(&mut out, QUALITY),
            profile,
        )?;
    } else {
        write(&image, PngEncoder::new(&mut out), profile)?;
    }
    Some(out)
}

fn write(image: &DynamicImage, mut to: impl ImageEncoder, profile: Option<Vec<u8>>) -> Option<()> {
    if let Some(profile) = profile {
        // Without its profile the colours are a little off, and the picture is still there.
        let _ = to.set_icc_profile(profile);
    }
    image.write_with_encoder(to).ok()
}

#[cfg(test)]
mod tests;
