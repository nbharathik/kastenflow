//! Photographs in a presentation: without what a camera wrote, and without what was cropped away.

mod common;

use slides_core::{Base, Crop, Element, Extra, ImageEl};
use slides_pptx::{Options, export};

use common::{decks, inspect};

fn deck_with_a_cropped_photo() -> (slides_core::Deck, common::Files) {
    let (mut deck, mut files) = decks::demo();
    let mut jpeg = common::samples::JPEG_3X2.to_vec();
    let words = b"Exif\0\0MM\0\x2aGPS 48.8584 N";
    let mut segment = vec![0xff, 0xe1, 0, (words.len() + 2) as u8];
    segment.extend(words);
    jpeg.splice(2..2, segment);
    files.0.insert("assets/holiday.jpg".to_owned(), jpeg);
    let photo = Element::Image(ImageEl {
        base: Base::new("e-photo").place(0.0, 0.0, 100.0, 100.0),
        src: "assets/holiday.jpg".to_owned(),
        crop: Some(Crop {
            left: 0.0,
            top: 0.5,
            right: 0.0,
            bottom: 0.0,
            extra: Extra::new(),
        }),
        mask: None,
        extra: Extra::new(),
    });
    deck.slides.truncate(1);
    deck.slides[0].elements = vec![photo];
    (deck, files)
}

/// The photographs in the file, as their heights; none says where it was taken.
fn heights(options: &Options) -> Vec<u32> {
    let (deck, files) = deck_with_a_cropped_photo();
    let made = export(&deck, &files, options).unwrap_or_else(|e| panic!("{e}"));
    let package = inspect::open(&made.bytes);
    assert!(inspect::problems(&package).is_empty());
    package
        .parts
        .iter()
        .filter(|(name, _)| name.starts_with("ppt/media/") && name.ends_with(".jpeg"))
        .map(|(_, bytes)| {
            assert!(!bytes.windows(3).any(|w| w == b"GPS"));
            image::load_from_memory(bytes)
                .unwrap_or_else(|e| panic!("{e}"))
                .height()
        })
        .collect()
}

#[test]
fn what_was_cropped_away_is_not_in_the_file_unless_it_is_to_be_kept() {
    assert_eq!(heights(&Options::default()), [1]);
    let whole = Options {
        cut_cropped: false,
        ..Options::default()
    };
    assert_eq!(heights(&whole), [2]);
}
