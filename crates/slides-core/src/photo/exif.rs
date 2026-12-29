//! Which way up a picture is: the one thing of its EXIF block that is needed
//! to show it, read from the block that was there and written into a new one
//! that says nothing else.

/// The EXIF tag for which way up the picture is.
const TAG: u16 = 0x0112;

/// Whether `way` means "as it is".
pub fn upright(way: u8) -> bool {
    way == 1
}

/// The way up (1 to 8) in a TIFF block, as EXIF writes it.
pub fn orientation(tiff: &[u8]) -> Option<u8> {
    let big = match tiff.get(..4)? {
        b"MM\0\x2a" => true,
        b"II\x2a\0" => false,
        _ => return None,
    };
    let short = |at: usize| {
        let two: [u8; 2] = tiff.get(at..at.checked_add(2)?)?.try_into().ok()?;
        Some(if big {
            u16::from_be_bytes(two)
        } else {
            u16::from_le_bytes(two)
        })
    };
    let four: [u8; 4] = tiff.get(4..8)?.try_into().ok()?;
    let list = if big {
        u32::from_be_bytes(four)
    } else {
        u32::from_le_bytes(four)
    } as usize;
    for i in 0..usize::from(short(list)?) {
        let entry = list.checked_add(2 + i * 12)?;
        // A short number (kind 3), one of them.
        if short(entry)? == TAG && short(entry + 2)? == 3 {
            return u8::try_from(short(entry + 8)?)
                .ok()
                .filter(|way| (1..=8).contains(way));
        }
    }
    None
}

/// A TIFF block that says which way up a picture is, and nothing else.
pub fn exif(way: u8) -> Vec<u8> {
    let mut out = b"MM\0\x2a\0\0\0\x08\0\x01".to_vec();
    out.extend_from_slice(&TAG.to_be_bytes());
    out.extend_from_slice(&[0, 3, 0, 0, 0, 1, 0, way, 0, 0]);
    // No other list follows.
    out.extend_from_slice(&[0; 4]);
    out
}
