//! What a camera or a program wrote into a picture stays here; the picture
//! and which way up it is go out.

use super::exif::{exif, orientation};
use super::{Kind, clean, crc, kind_of};

/// What a phone writes: the way up (6), and a list with the place.
fn phone_exif(big: bool) -> Vec<u8> {
    let short = |n: u16| {
        if big {
            n.to_be_bytes()
        } else {
            n.to_le_bytes()
        }
    };
    let long = |n: u32| {
        if big {
            n.to_be_bytes()
        } else {
            n.to_le_bytes()
        }
    };
    let mut out = if big { b"MM".to_vec() } else { b"II".to_vec() };
    out.extend(short(42));
    out.extend(long(8));
    out.extend(short(3));
    // The maker, the way up, the place.
    for (tag, kind, count, value) in [(0x010f, 2, 4, 0), (0x0112, 3, 1, 6), (0x8825, 4, 1, 50)] {
        out.extend(short(tag));
        out.extend(short(kind));
        out.extend(long(count));
        if kind == 3 {
            out.extend(short(value));
            out.extend([0, 0]);
        } else {
            out.extend(long(u32::from(value)));
        }
    }
    out.extend(long(0));
    out.extend(b"GPS 48.8584 N 2.2945 E Phone 12");
    out
}

fn segment(marker: u8, data: &[u8]) -> Vec<u8> {
    let mut out = vec![0xff, marker];
    out.extend(((data.len() + 2) as u16).to_be_bytes());
    out.extend(data);
    out
}

const DRAWN: &[u8] = &[1, 2, 0xff, 0, 3, 0xff, 0xd0, 4];

fn jpeg(before: &[Vec<u8>]) -> Vec<u8> {
    let mut out = vec![0xff, 0xd8];
    out.extend(before.concat());
    out.extend(segment(0xdb, &[7; 65]));
    out.extend(segment(0xc0, &[8, 0, 1, 0, 1, 1, 1, 0x11, 0]));
    out.extend(segment(0xda, &[1, 1, 0, 0, 63, 0]));
    out.extend(DRAWN);
    out.extend([0xff, 0xd9]);
    out
}

fn holds(bytes: &[u8], word: &[u8]) -> bool {
    bytes.windows(word.len()).any(|w| w == word)
}

#[test]
fn the_place_goes_out_of_a_photo_and_the_way_up_stays() {
    for big in [true, false] {
        let mut data = b"Exif\0\0".to_vec();
        data.extend(phone_exif(big));
        let mut photo = jpeg(&[
            segment(0xe0, b"JFIF\0\x01\x02\0\0\x01\0\x01\x01\x01abc"),
            segment(0xe1, &data),
            segment(
                0xe1,
                b"http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>Ada</x:xmpmeta>",
            ),
            segment(0xe2, b"ICC_PROFILE\0\x01\x01colours"),
            segment(0xe2, b"MPF\0more pictures"),
            segment(0xed, b"Photoshop 3.0\0Ada, Paris"),
            segment(0xfe, b"taken by Ada"),
            segment(0xee, b"Adobe\0\x64\0\0\0\0\x01"),
        ]);
        photo.extend(b"a film after the picture");
        let (kind, out) = clean(&photo).unwrap();
        assert_eq!(kind, Kind::Jpeg);
        for word in [
            &b"GPS"[..],
            b"Phone",
            b"xmp",
            b"Ada",
            b"MPF",
            b"Photoshop",
            b"film",
            b"abc",
        ] {
            assert!(!holds(&out, word), "{}", String::from_utf8_lossy(word));
        }
        for word in [
            &b"ICC_PROFILE\0\x01\x01colours"[..],
            b"Adobe\0\x64",
            DRAWN,
            b"JFIF",
        ] {
            assert!(holds(&out, word), "{}", String::from_utf8_lossy(word));
        }
        let mut way = b"Exif\0\0".to_vec();
        way.extend(exif(6));
        assert!(holds(&out, &segment(0xe1, &way)));
        assert!(out.ends_with(&[0xff, 0xd9]));
        // A picture that went through once is the same the second time.
        assert_eq!(clean(&out).unwrap().1, out);
    }
}

#[test]
fn the_way_up_is_read_and_written_and_nothing_odd_is() {
    for way in 1..=8 {
        assert_eq!(orientation(&exif(way)), Some(way));
    }
    assert_eq!(orientation(&exif(9)), None);
    let whole = phone_exif(false);
    assert_eq!(orientation(&whole), Some(6));
    for cut in 0..32 {
        // Never past the end, whatever is missing.
        assert_eq!(orientation(&whole[..cut]), None, "{cut}");
    }
    assert_eq!(orientation(b"II\x2a\0\xff\xff\xff\xff"), None);
}

#[test]
fn a_damaged_picture_is_refused() {
    let whole = jpeg(&[]);
    assert!(clean(&whole).is_ok());
    for cut in 0..whole.len() {
        assert!(clean(&whole[..cut]).is_err(), "{cut}");
    }
    let png = small_png(&[]);
    for cut in 0..png.len() {
        assert!(clean(&png[..cut]).is_err(), "{cut}");
    }
    let webp = webp(&[(b"VP8L", b"drawn!")]);
    for cut in 0..webp.len() {
        assert!(clean(&webp[..cut]).is_err(), "{cut}");
    }
    assert!(clean(&jpeg(&[segment(0xf0, b"?")])).is_err());
    for other in [
        &b"<svg xmlns=''/>"[..],
        b"BM....",
        b"\0\0\0\x18ftypheic\0\0\0\0",
        b"%PDF-1.7",
        b"",
    ] {
        assert_eq!(kind_of(other), None);
        assert!(clean(other).is_err());
    }
}

fn chunk(name: &[u8; 4], data: &[u8]) -> Vec<u8> {
    let mut out = (data.len() as u32).to_be_bytes().to_vec();
    out.extend(name);
    out.extend(data);
    out.extend(crc([name, data]).to_be_bytes());
    out
}

#[test]
fn a_piece_of_a_png_has_the_sum_every_reader_expects() {
    assert_eq!(crc([b"IEND", b""]), 0xae42_6082);
    assert_eq!(crc([b"1234", b"56789"]), 0xcbf4_3926);
}

/// A PNG of one pixel with these chunks before the picture.
fn small_png(before: &[(&[u8; 4], &[u8])]) -> Vec<u8> {
    let mut out = b"\x89PNG\r\n\x1a\n".to_vec();
    out.extend(chunk(b"IHDR", &[0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]));
    for (name, data) in before {
        out.extend(chunk(name, data));
    }
    out.extend(chunk(b"IDAT", b"\x78\x9c\x63\x60\0\0\0\x02\0\x01"));
    out.extend(chunk(b"IEND", b""));
    out
}

#[test]
fn words_and_times_go_out_of_a_png() {
    let mut png = small_png(&[
        (b"iCCP", b"Ada's screen\0\0packed"),
        (b"tEXt", b"Author\0Ada"),
        (b"zTXt", b"Comment\0\0Ada"),
        (b"iTXt", b"XML:com.adobe.xmp\0Ada"),
        (b"tIME", &[7, 0xea, 1, 2, 3, 4, 5]),
        (b"prVt", b"Ada"),
        (b"eXIf", &phone_exif(true)),
    ]);
    png.extend(b"what was cut off");
    let (kind, out) = clean(&png).unwrap();
    assert_eq!(kind, Kind::Png);
    let mut wanted = small_png(&[(b"eXIf", &exif(6)), (b"iCCP", b"icc\0\0packed")]);
    assert_eq!(out, wanted);
    wanted = small_png(&[]);
    assert_eq!(clean(&wanted).unwrap().1, wanted);
    assert!(clean(&small_png(&[(b"CgBI", b"")])).is_err());
}

fn webp(chunks: &[(&[u8; 4], &[u8])]) -> Vec<u8> {
    let mut body = b"WEBP".to_vec();
    for (name, data) in chunks {
        body.extend(*name);
        body.extend((data.len() as u32).to_le_bytes());
        body.extend(*data);
        body.extend(vec![0; data.len() % 2]);
    }
    let mut out = b"RIFF".to_vec();
    out.extend((body.len() as u32).to_le_bytes());
    out.extend(body);
    out
}

#[test]
fn a_webp_keeps_its_picture_and_its_way_up() {
    let head = |flags: u8| [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    let mut file = webp(&[
        (b"VP8X", &head(0x2c)),
        (b"ICCP", b"colours"),
        (b"VP8L", b"drawn"),
        (b"EXIF", &phone_exif(false)),
        (b"XMP ", b"<x:xmpmeta>Ada"),
        (b"ABCD", b"Ada"),
    ]);
    file.extend(b"Ada after the end");
    let (kind, out) = clean(&file).unwrap();
    assert_eq!(kind, Kind::Webp);
    assert_eq!(
        out,
        webp(&[
            (b"VP8X", &head(0x28)),
            (b"ICCP", b"colours"),
            (b"VP8L", b"drawn"),
            (b"EXIF", &exif(6)),
        ])
    );
    // A film: each frame has chunks of its own.
    let mut frame = vec![0; 16];
    let drawn = webp(&[(b"VP8L", b"drawn!")])[12..].to_vec();
    frame.extend(&drawn);
    let kept = frame.clone();
    frame.extend(&webp(&[(b"ABCD", b"Ada!")])[12..]);
    let film = webp(&[(b"VP8X", &head(2)), (b"ANIM", &[0; 6]), (b"ANMF", &frame)]);
    assert_eq!(
        clean(&film).unwrap().1,
        webp(&[(b"VP8X", &head(2)), (b"ANIM", &[0; 6]), (b"ANMF", &kept)])
    );
}

#[test]
fn a_gif_keeps_its_frames_and_loses_its_words() {
    let start = b"GIF89a\x01\0\x01\0\x80\0\0\0\0\0\xff\xff\xff";
    let again = b"\x21\xff\x0bNETSCAPE2.0\x03\x01\0\0\0";
    let frame = b"\x21\xf9\x04\0\x0a\0\0\0\x2c\0\0\0\0\x01\0\x01\0\0\x02\x02\x44\x01\0";
    let mut file = start.to_vec();
    file.extend(again);
    file.extend(b"\x21\xfe\x03Ada\0");
    file.extend(b"\x21\xff\x0bXMP DataXMP\x03Ada\0");
    file.extend(frame);
    let mut wanted = [&start[..], again, frame].concat();
    wanted.push(0x3b);
    // Without its last byte, as many programs write it, and with words after it.
    assert_eq!(clean(&file).unwrap().1, wanted);
    file.extend(b"\x3bAda");
    assert_eq!(clean(&file).unwrap(), (Kind::Gif, wanted.clone()));
    assert!(clean(&wanted[..wanted.len() - 4]).is_err());
}

#[test]
fn an_avif_goes_out_whole_or_not_at_all() {
    let part = |name: &[u8], data: &[u8]| {
        let mut out = ((data.len() + 8) as u32).to_be_bytes().to_vec();
        out.extend(name);
        out.extend(data);
        out
    };
    let head = part(b"ftyp", b"avif\0\0\0\0avifmif1");
    let plain = [
        head.clone(),
        part(b"meta", b"\0\0\0\0av01"),
        part(b"mdat", b"drawn"),
    ]
    .concat();
    assert_eq!(clean(&plain).unwrap(), (Kind::Avif, plain.clone()));
    for more in [
        [
            head.clone(),
            part(b"meta", b"\0\0\0\0infeExif"),
            part(b"mdat", b"x"),
        ]
        .concat(),
        [
            head.clone(),
            part(b"meta", b"\0\0\0\0infemime"),
            part(b"mdat", b"x"),
        ]
        .concat(),
        [plain.clone(), part(b"uuid", b"Ada")].concat(),
        [plain.clone(), part(b"free", b"Ada")].concat(),
        [head, part(b"meta", b"av01"), part(b"mdat", b"Exif\0\0MM")].concat(),
        [plain.clone(), b"Ada".to_vec()].concat(),
        plain[..plain.len() - 1].to_vec(),
    ] {
        assert!(clean(&more).is_err());
    }
}
