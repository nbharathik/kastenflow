//! Base64, as an Evernote export and some HTML pages hold their pictures.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use crate::error::Result;

/// The bytes of `file` from `start` up to `end`, as text.
pub(crate) fn between(file: &Path, start: usize, end: usize) -> Result<String> {
    let mut file = File::open(file)?;
    file.seek(SeekFrom::Start(start as u64))?;
    let mut bytes = Vec::new();
    file.take(end.saturating_sub(start) as u64)
        .read_to_end(&mut bytes)?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

fn value(byte: u8) -> Option<u32> {
    let n = match byte {
        b'A'..=b'Z' => byte - b'A',
        b'a'..=b'z' => byte - b'a' + 26,
        b'0'..=b'9' => byte - b'0' + 52,
        b'+' | b'-' => 62,
        b'/' | b'_' => 63,
        _ => return None,
    };
    Some(u32::from(n))
}

/// The bytes `text` stands for; line breaks and padding are skipped.
pub(crate) fn decode(text: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let (mut bits, mut count) = (0u32, 0u32);
    for six in text.bytes().filter_map(value) {
        bits = (bits << 6) | six;
        count += 6;
        if count >= 8 {
            count -= 8;
            out.push((bits >> count) as u8);
            bits &= (1 << count) - 1;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_with_breaks_and_padding() {
        assert_eq!(decode("S2Fz\ndGVu"), b"Kasten");
        assert_eq!(decode("S2FzdA=="), b"Kast");
        assert_eq!(decode("//4="), [0xff, 0xfe]);
        assert_eq!(decode(""), b"");
    }
}
