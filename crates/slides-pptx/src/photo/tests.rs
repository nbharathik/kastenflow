use image::{ImageBuffer, Rgb};

use super::*;

/// A photograph four pixels wide and two high as a camera held on its side writes it: blue where its
/// left half is, red at the right, with the place in its EXIF block.
fn photograph(way: u8) -> Vec<u8> {
    let drawing = ImageBuffer::from_fn(32, 16, |x, _| {
        if x < 16 {
            Rgb([0_u8, 0, 255])
        } else {
            Rgb([255, 0, 0])
        }
    });
    let mut jpeg = Vec::new();
    DynamicImage::from(drawing)
        .write_with_encoder(JpegEncoder::new_with_quality(&mut jpeg, 95))
        .unwrap();
    let mut words = b"Exif\0\0MM\0\x2a\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0".to_vec();
    words.extend([way, 0, 0, 0, 0, 0, 0]);
    words.extend(b"GPS 48.8584 N Phone 12");
    let mut out = jpeg[..2].to_vec();
    out.extend([0xff, 0xe1, 0, (words.len() + 2) as u8]);
    out.extend(words);
    out.extend(&jpeg[2..]);
    out
}

fn tells(bytes: &[u8]) -> bool {
    bytes.windows(3).any(|w| w == b"GPS")
}

fn shown(bytes: &[u8]) -> image::RgbImage {
    image::load_from_memory(bytes).unwrap().to_rgb8()
}

fn is_blue(pixel: &Rgb<u8>) -> bool {
    pixel[2] > 200 && pixel[0] < 60
}

#[test]
fn a_photograph_loses_its_place_and_keeps_its_pixels() {
    let photo = photograph(1);
    assert!(tells(&photo));
    let out = upright(&photo).unwrap();
    assert!(!tells(&out));
    assert_eq!(shown(&out), shown(&photo));
}

#[test]
fn one_taken_on_its_side_is_turned_and_says_nothing_of_it_any_more() {
    // 6: what is at the left of the file belongs at the top.
    let photo = photograph(6);
    let still_says = plain(&photo).unwrap();
    assert!(!tells(&still_says));
    assert_eq!(way_of(&still_says), Some(Orientation::Rotate90));
    let out = upright(&photo).unwrap();
    assert!(!tells(&out));
    assert_eq!(way_of(&out), Some(Orientation::NoTransforms));
    let seen = shown(&out);
    assert_eq!(seen.dimensions(), (16, 32));
    assert!(is_blue(seen.get_pixel(8, 2)) && !is_blue(seen.get_pixel(8, 29)));
}

#[test]
fn what_is_cropped_away_is_not_in_the_pixels() {
    let left = cut(&photograph(1), [0.5, 0.0, 0.0, 0.0]).unwrap();
    assert!(!tells(&left));
    let seen = shown(&left);
    assert_eq!(seen.dimensions(), (16, 16));
    assert!(!seen.pixels().any(is_blue));
    // The cuts are of the picture as it is seen, not as it is stored.
    let turned = shown(&cut(&photograph(6), [0.0, 0.5, 0.0, 0.0]).unwrap());
    assert_eq!(turned.dimensions(), (16, 16));
    assert!(!turned.pixels().any(is_blue));
}

#[test]
fn a_crop_keeps_every_pixel_it_shows_and_always_one() {
    assert_eq!(kept(10, 0.1, 0.1), (1, 9));
    assert_eq!(kept(10, 0.15, 0.15), (1, 9));
    assert_eq!(kept(3, 0.0, 0.0), (0, 3));
    assert_eq!(kept(1, 0.5, 0.49), (0, 1));
}

#[test]
fn what_cannot_be_read_is_not_answered() {
    assert_eq!(plain(b"not a picture"), None);
    assert_eq!(cut(b"not a picture", [0.1; 4]), None);
}
