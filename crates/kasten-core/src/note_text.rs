//! Reading a note's text. Notes are UTF-8, but an old folder also holds files
//! from Windows programs in UTF-16 or Windows-1252. They are read as what
//! they are, and the file stays as it is until the note is changed: the new
//! text is written as UTF-8, like every other. Only what can be read without
//! losing a character is: anything else is no text here.

use std::fs;
use std::io::{self, ErrorKind};
use std::path::Path;

use serde::{Deserialize, Serialize};

/// How the file of a note holds its text, when not as UTF-8.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Encoding {
    #[serde(rename = "UTF-16")]
    Utf16,
    #[serde(rename = "Windows-1252")]
    Windows1252,
}

/// What Windows-1252 has at 0x80 to 0x9F; nothing at five of them.
const HIGH: [Option<char>; 32] = [
    Some('€'),
    None,
    Some('‚'),
    Some('ƒ'),
    Some('„'),
    Some('…'),
    Some('†'),
    Some('‡'),
    Some('ˆ'),
    Some('‰'),
    Some('Š'),
    Some('‹'),
    Some('Œ'),
    None,
    Some('Ž'),
    None,
    None,
    Some('‘'),
    Some('’'),
    Some('“'),
    Some('”'),
    Some('•'),
    Some('–'),
    Some('—'),
    Some('˜'),
    Some('™'),
    Some('š'),
    Some('›'),
    Some('œ'),
    None,
    Some('ž'),
    Some('Ÿ'),
];

/// A control character no text has.
fn is_binary(c: char) -> bool {
    matches!(c, '\0'..='\u{8}' | '\u{e}'..='\u{1a}' | '\u{1c}'..='\u{1f}' | '\u{7f}')
}

fn from_utf16(bytes: &[u8]) -> Option<String> {
    let unit: fn([u8; 2]) -> u16 = match bytes {
        [0xff, 0xfe, ..] => u16::from_le_bytes,
        [0xfe, 0xff, ..] => u16::from_be_bytes,
        _ => return None,
    };
    let (pairs, rest) = bytes[2..].as_chunks::<2>();
    if !rest.is_empty() {
        return None;
    }
    let text: String = char::decode_utf16(pairs.iter().map(|pair| unit(*pair)))
        .collect::<Result<_, _>>()
        .ok()?;
    (!text.contains(is_binary)).then_some(text)
}

/// Whether bytes that are not valid UTF-8 still hold characters that are: a
/// damaged UTF-8 file, whose other characters must not be taken apart.
fn mostly_utf8(mut bytes: &[u8]) -> bool {
    loop {
        match std::str::from_utf8(bytes) {
            Ok(text) => return !text.is_ascii(),
            Err(err) => {
                if !bytes[..err.valid_up_to()].is_ascii() {
                    return true;
                }
                let bad = err.error_len().unwrap_or(1);
                bytes = &bytes[err.valid_up_to() + bad..];
            }
        }
    }
}

/// Whether most characters beyond ASCII stand in long runs, as in Cyrillic,
/// Greek or Chinese text of the same age: read as Windows-1252 it would be
/// nonsense, so it is left alone.
fn another_script(bytes: &[u8]) -> bool {
    let (mut high, mut in_runs) = (0, 0);
    for run in bytes.split(u8::is_ascii) {
        high += run.len();
        if run.len() >= 4 {
            in_runs += run.len();
        }
    }
    in_runs * 2 > high
}

fn from_windows_1252(bytes: &[u8]) -> Option<String> {
    if mostly_utf8(bytes) || another_script(bytes) {
        return None;
    }
    let text: String = bytes
        .iter()
        .map(|&byte| match byte {
            0x80..=0x9f => HIGH[usize::from(byte - 0x80)],
            _ => Some(char::from(byte)),
        })
        .collect::<Option<_>>()?;
    (!text.contains(is_binary)).then_some(text)
}

/// The text `bytes` hold, and how when not as UTF-8; None when they are no
/// text this can tell.
pub fn decode(bytes: Vec<u8>) -> Option<(String, Option<Encoding>)> {
    let bytes = match String::from_utf8(bytes) {
        Ok(text) => return Some((text, None)),
        Err(err) => err.into_bytes(),
    };
    if matches!(bytes[..], [0xff, 0xfe, ..] | [0xfe, 0xff, ..]) {
        // It says that it is UTF-16: damaged, it is still not the other one.
        return from_utf16(&bytes).map(|text| (text, Some(Encoding::Utf16)));
    }
    from_windows_1252(&bytes).map(|text| (text, Some(Encoding::Windows1252)))
}

/// `bytes` from history as text to show, whatever they are.
pub(crate) fn shown(bytes: &[u8]) -> String {
    decode(bytes.to_vec()).map_or_else(
        || String::from_utf8_lossy(bytes).into_owned(),
        |(text, _)| text,
    )
}

/// The text of the note in `file`, and how the file holds it when not as
/// UTF-8.
pub fn read_with_encoding(file: &Path) -> io::Result<(String, Option<Encoding>)> {
    decode(fs::read(file)?).ok_or_else(|| {
        io::Error::new(
            ErrorKind::InvalidData,
            "the file holds no text KastenFlow can read",
        )
    })
}

/// The text of the note in `file`.
pub fn read(file: &Path) -> io::Result<String> {
    read_with_encoding(file).map(|(text, _)| text)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn utf16(text: &str, unit: fn(u16) -> [u8; 2]) -> Vec<u8> {
        std::iter::once(0xfeff)
            .chain(text.encode_utf16())
            .flat_map(unit)
            .collect()
    }

    #[test]
    fn reads_what_windows_programs_wrote() {
        let text = "# Café 🎉\r\n“Größe”\r\n";
        for unit in [u16::to_le_bytes, u16::to_be_bytes] {
            assert_eq!(
                decode(utf16(text, unit)),
                Some((text.to_owned(), Some(Encoding::Utf16)))
            );
        }
        assert_eq!(
            decode(b"Caf\xe9 \x93Gr\xf6\xdfe\x94 5 \x80".to_vec()),
            Some(("Café “Größe” 5 €".to_owned(), Some(Encoding::Windows1252)))
        );
        assert_eq!(
            decode("Café".as_bytes().to_vec()),
            Some(("Café".to_owned(), None))
        );
    }

    #[test]
    fn takes_nothing_for_text_that_would_lose_or_garble_something() {
        for bytes in [
            // A picture, half a UTF-16 character, UTF-16 without its mark.
            &b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR"[..],
            b"\xff\xfe\x3d\xd8",
            b"\xff\xfea",
            b"a\0\xe9\0",
            // A UTF-8 note with one byte lost, and "Привет" as Windows-1251.
            b"Gr\xc3\xb6\xc3\x9fe \xc3 und",
            b"\xcf\xf0\xe8\xe2\xe5\xf2",
            // Nothing in Windows-1252.
            b"a\x81b",
        ] {
            assert_eq!(decode(bytes.to_vec()), None, "{bytes:?}");
        }
    }
}
