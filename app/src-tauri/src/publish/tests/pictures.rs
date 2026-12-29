//! A picture for the tests of what is sent. How one is cleaned is tested where that is done, in `slides-core`.

fn chunk(name: &[u8; 4], data: &[u8]) -> Vec<u8> {
    let mut sum = flate2::Crc::new();
    sum.update(name);
    sum.update(data);
    let mut out = (data.len() as u32).to_be_bytes().to_vec();
    out.extend(name);
    out.extend(data);
    out.extend(sum.sum().to_be_bytes());
    out
}

/// A PNG of one pixel with these chunks before the picture.
pub fn small_png(before: &[(&[u8; 4], &[u8])]) -> Vec<u8> {
    let mut out = b"\x89PNG\r\n\x1a\n".to_vec();
    out.extend(chunk(b"IHDR", &[0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]));
    for (name, data) in before {
        out.extend(chunk(name, data));
    }
    out.extend(chunk(b"IDAT", b"\x78\x9c\x63\x60\0\0\0\x02\0\x01"));
    out.extend(chunk(b"IEND", b""));
    out
}
