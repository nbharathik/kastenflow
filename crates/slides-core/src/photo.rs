//! Takes out of a picture what a camera or a program wrote into it: the
//! place, the time, the device, names, comments, small copies of the picture
//! as it was before it was cut. What is needed to show it stays: the picture
//! itself, its colour profile, and which way up it is.
//!
//! Each kind of file is read piece by piece, and only pieces known to belong
//! to the picture are copied. A file that does not read cleanly to its end is
//! refused, so nothing goes out that was not understood.

mod exif;

use exif::{exif, orientation, upright};

/// The kinds of picture that are read here.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Jpeg,
    Png,
    Gif,
    Webp,
    Avif,
}

impl Kind {
    /// Whether a file of this kind may be called `.ext`.
    pub fn fits(self, ext: &str) -> bool {
        match self {
            Kind::Jpeg => matches!(ext, "jpg" | "jpeg"),
            Kind::Png => ext == "png",
            Kind::Gif => ext == "gif",
            Kind::Webp => ext == "webp",
            Kind::Avif => ext == "avif",
        }
    }
}

/// The kind of picture by its content, never by its name.
pub fn kind_of(bytes: &[u8]) -> Option<Kind> {
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        Some(Kind::Jpeg)
    } else if bytes.starts_with(PNG) {
        Some(Kind::Png)
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some(Kind::Gif)
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some(Kind::Webp)
    } else if bytes.get(4..8) == Some(b"ftyp")
        && matches!(bytes.get(8..12), Some(b"avif" | b"avis"))
    {
        Some(Kind::Avif)
    } else {
        None
    }
}

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n";
const DAMAGED: &str = "it is damaged or cut off";

type Clean = Result<Vec<u8>, &'static str>;

/// The picture without what was written into it, or why it cannot go out.
pub fn clean(bytes: &[u8]) -> Result<(Kind, Vec<u8>), &'static str> {
    let kind = kind_of(bytes).ok_or("it is not a JPEG, PNG, GIF, WebP or AVIF picture")?;
    let out = match kind {
        Kind::Jpeg => jpeg(bytes),
        Kind::Png => png(bytes),
        Kind::Gif => gif(bytes),
        Kind::Webp => webp(bytes),
        Kind::Avif => avif(bytes),
    }?;
    Ok((kind, out))
}

/// Reads on through bytes, never past their end.
struct Reader<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Reader { bytes, at: 0 }
    }

    fn take(&mut self, n: usize) -> Result<&'a [u8], &'static str> {
        let end = self.at.checked_add(n).ok_or(DAMAGED)?;
        let part = self.bytes.get(self.at..end).ok_or(DAMAGED)?;
        self.at = end;
        Ok(part)
    }

    fn byte(&mut self) -> Result<u8, &'static str> {
        Ok(self.take(1)?[0])
    }

    fn done(&self) -> bool {
        self.at >= self.bytes.len()
    }
}

fn be32(four: &[u8]) -> usize {
    four.iter().fold(0, |n, b| (n << 8) | usize::from(*b))
}

fn le32(four: &[u8]) -> usize {
    four.iter().rev().fold(0, |n, b| (n << 8) | usize::from(*b))
}

fn jpeg(bytes: &[u8]) -> Clean {
    let mut r = Reader::new(bytes);
    r.take(2)?;
    // The small header some readers want first, the pieces of the picture,
    // and which way up it is.
    let mut jfif: Option<Vec<u8>> = None;
    let mut rest = Vec::with_capacity(bytes.len());
    let mut up = None;
    let (mut frame, mut scan) = (false, false);
    loop {
        if r.byte()? != 0xff {
            return Err(DAMAGED);
        }
        let mut marker = r.byte()?;
        while marker == 0xff {
            marker = r.byte()?;
        }
        if marker == 0xd9 {
            // What stands after the end (a film, a second picture) is not copied.
            break;
        }
        let size = r.take(2)?;
        let len = (usize::from(size[0]) << 8) | usize::from(size[1]);
        let data = r.take(len.checked_sub(2).ok_or(DAMAGED)?)?;
        let keep = match marker {
            // A header of ours in its place: the old one can hold a small copy.
            0xe0 => {
                if data.starts_with(b"JFIF\0") && data.len() >= 12 && jfif.is_none() {
                    let mut head = data[..12].to_vec();
                    head.extend_from_slice(&[0, 0]);
                    jfif = Some(head);
                }
                false
            }
            0xe1 => {
                if let Some(tiff) = data.strip_prefix(b"Exif\0") {
                    up = up.or_else(|| orientation(tiff.get(1..).unwrap_or_default()));
                }
                false
            }
            0xe2 => data.starts_with(b"ICC_PROFILE\0"),
            // How the colours are written.
            0xee => data.starts_with(b"Adobe") && data.len() == 12,
            0xe3..=0xef | 0xfe => false,
            0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf => {
                frame = true;
                true
            }
            0xc4 | 0xcc | 0xda..=0xdd => true,
            _ => return Err("it holds a part KastenFlow does not know"),
        };
        if keep {
            rest.extend_from_slice(&[0xff, marker]);
            rest.extend_from_slice(size);
            rest.extend_from_slice(data);
        }
        if marker == 0xda {
            scan = true;
            let start = r.at;
            // The picture's own data goes on to the next marker.
            loop {
                let here = r.bytes.get(r.at..r.at + 2).ok_or(DAMAGED)?;
                if here[0] == 0xff && !matches!(here[1], 0x00 | 0xd0..=0xd7) {
                    break;
                }
                r.at += 1;
            }
            rest.extend_from_slice(&bytes[start..r.at]);
        }
    }
    if !frame || !scan {
        return Err(DAMAGED);
    }
    let mut out = vec![0xff, 0xd8];
    let mut segment = |marker: u8, data: &[u8]| {
        out.extend_from_slice(&[0xff, marker, 0, (data.len() + 2) as u8]);
        out.extend_from_slice(data);
    };
    if let Some(head) = jfif {
        segment(0xe0, &head);
    }
    if let Some(up) = up.filter(|up| !upright(*up)) {
        let mut data = b"Exif\0\0".to_vec();
        data.extend_from_slice(&exif(up));
        segment(0xe1, &data);
    }
    out.extend_from_slice(&rest);
    out.extend_from_slice(&[0xff, 0xd9]);
    Ok(out)
}

/// What each byte does to the sum a PNG has at the end of each of its pieces.
const CRC: [u32; 256] = {
    let mut table = [0; 256];
    let mut at = 0;
    while at < 256 {
        let mut sum = at as u32;
        let mut bit = 0;
        while bit < 8 {
            sum = if sum & 1 == 1 {
                0xedb8_8320 ^ (sum >> 1)
            } else {
                sum >> 1
            };
            bit += 1;
        }
        table[at] = sum;
        at += 1;
    }
    table
};

fn crc(parts: [&[u8]; 2]) -> u32 {
    let next = |sum: u32, byte: &u8| (sum >> 8) ^ CRC[((sum ^ u32::from(*byte)) & 0xff) as usize];
    !parts.into_iter().flatten().fold(u32::MAX, next)
}

fn png(bytes: &[u8]) -> Clean {
    let mut r = Reader::new(bytes);
    r.take(PNG.len())?;
    let mut out = PNG.to_vec();
    fn chunk(out: &mut Vec<u8>, name: &[u8], data: &[u8]) {
        out.extend_from_slice(&(data.len() as u32).to_be_bytes());
        out.extend_from_slice(name);
        out.extend_from_slice(data);
        out.extend_from_slice(&crc([name, data]).to_be_bytes());
    }
    let (mut first, mut drawn, mut up) = (true, false, None);
    // Where the way up goes in: after the first chunk, before the picture.
    let mut after_head = 0;
    loop {
        let len = be32(r.take(4)?);
        let name = r.take(4)?;
        let data = r.take(len)?;
        r.take(4)?;
        if first != (name == b"IHDR") || (first && len != 13) {
            return Err(DAMAGED);
        }
        match name {
            b"IHDR" | b"PLTE" | b"IDAT" | b"tRNS" | b"cHRM" | b"gAMA" | b"sBIT" | b"sRGB"
            | b"cICP" | b"mDCV" | b"cLLI" | b"bKGD" | b"pHYs" | b"acTL" | b"fcTL" | b"fdAT" => {
                drawn |= name == b"IDAT";
                chunk(&mut out, name, data);
            }
            b"iCCP" => {
                // The profile has a name of its own, which can say anything.
                let end = data.iter().position(|b| *b == 0).ok_or(DAMAGED)?;
                let mut plain = b"icc".to_vec();
                plain.extend_from_slice(&data[end..]);
                chunk(&mut out, name, &plain);
            }
            b"eXIf" => up = up.or_else(|| orientation(data)),
            b"IEND" => {
                chunk(&mut out, name, b"");
                break;
            }
            // A capital first letter: the picture cannot be read without it.
            _ if name[0].is_ascii_uppercase() => {
                return Err("it holds a part KastenFlow does not know");
            }
            _ => {}
        }
        if first {
            after_head = out.len();
            first = false;
        }
    }
    if !drawn {
        return Err(DAMAGED);
    }
    if let Some(up) = up.filter(|up| !upright(*up)) {
        let mut way = Vec::new();
        chunk(&mut way, b"eXIf", &exif(up));
        out.splice(after_head..after_head, way);
    }
    Ok(out)
}

fn webp(bytes: &[u8]) -> Clean {
    let len = le32(bytes.get(4..8).ok_or(DAMAGED)?);
    let inside = bytes
        .get(12..len.checked_add(8).ok_or(DAMAGED)?)
        .ok_or(DAMAGED)?;
    let mut up = None;
    // Where the flags of the extended header stand in `body`.
    let mut flags = None;
    let mut drawn = false;
    let mut body = Vec::with_capacity(bytes.len());
    for (name, data) in riff(inside)? {
        match name {
            b"VP8X" => {
                if data.len() != 10 || flags.is_some() || !body.is_empty() {
                    return Err(DAMAGED);
                }
                flags = Some(body.len() + 8);
                riff_chunk(&mut body, name, data);
            }
            b"VP8 " | b"VP8L" => {
                drawn = true;
                riff_chunk(&mut body, name, data);
            }
            b"ALPH" | b"ANIM" | b"ICCP" => riff_chunk(&mut body, name, data),
            b"ANMF" => {
                drawn = true;
                // One frame: its place and time, then chunks of its own.
                let mut frame = data.get(..16).ok_or(DAMAGED)?.to_vec();
                for (name, data) in riff(&data[16..])? {
                    if matches!(name, b"VP8 " | b"VP8L" | b"ALPH") {
                        riff_chunk(&mut frame, name, data);
                    }
                }
                riff_chunk(&mut body, name, &frame);
            }
            b"EXIF" => {
                let tiff = data.strip_prefix(b"Exif\0\0").unwrap_or(data);
                up = up.or_else(|| orientation(tiff));
            }
            _ => {}
        }
    }
    if !drawn {
        return Err(DAMAGED);
    }
    if let Some(at) = flags {
        // The flags for EXIF and XMP say what is there now.
        body[at] &= !0x0c;
        if let Some(up) = up.filter(|up| !upright(*up)) {
            body[at] |= 0x08;
            riff_chunk(&mut body, b"EXIF", &exif(up));
        }
    }
    let mut out = b"RIFF".to_vec();
    out.extend_from_slice(&(body.len() as u32 + 4).to_le_bytes());
    out.extend_from_slice(b"WEBP");
    out.extend_from_slice(&body);
    Ok(out)
}

type Chunk<'a> = (&'a [u8; 4], &'a [u8]);

fn riff(bytes: &[u8]) -> Result<Vec<Chunk<'_>>, &'static str> {
    let mut r = Reader::new(bytes);
    let mut out = Vec::new();
    while !r.done() {
        let name: &[u8; 4] = r.take(4)?.try_into().map_err(|_| DAMAGED)?;
        let len = le32(r.take(4)?);
        let data = r.take(len)?;
        // An odd length is filled up with one byte; some files leave the last out.
        if len % 2 == 1 && !r.done() {
            r.take(1)?;
        }
        out.push((name, data));
    }
    Ok(out)
}

fn riff_chunk(out: &mut Vec<u8>, name: &[u8; 4], data: &[u8]) {
    out.extend_from_slice(name);
    out.extend_from_slice(&(data.len() as u32).to_le_bytes());
    out.extend_from_slice(data);
    if data.len() % 2 == 1 {
        out.push(0);
    }
}

fn gif(bytes: &[u8]) -> Clean {
    let mut r = Reader::new(bytes);
    let mut out = r.take(6)?.to_vec();
    let palette = |flags: u8| {
        if flags & 0x80 == 0 {
            0
        } else {
            3 << ((flags & 7) + 1)
        }
    };
    let head = r.take(7)?;
    out.extend_from_slice(head);
    out.extend_from_slice(r.take(palette(head[4]))?);
    let mut drawn = false;
    loop {
        // Many programs leave the last byte out: the end is the end then too.
        if r.done() && drawn {
            break;
        }
        match r.byte()? {
            0x3b => break,
            0x2c => {
                drawn = true;
                let place = r.take(9)?;
                out.push(0x2c);
                out.extend_from_slice(place);
                out.extend_from_slice(r.take(palette(place[8]))?);
                out.push(r.byte()?);
                let start = r.at;
                blocks(&mut r)?;
                out.extend_from_slice(&bytes[start..r.at]);
            }
            0x21 => {
                let label = r.byte()?;
                let start = r.at;
                let parts = blocks(&mut r)?;
                let whole = &bytes[start..r.at];
                match (label, parts.first().copied()) {
                    // How long a frame stands.
                    (0xf9, Some(first)) if parts.len() == 1 && first.len() == 4 => {
                        out.extend_from_slice(&[0x21, label]);
                        out.extend_from_slice(whole);
                    }
                    // How often it starts again, and nothing else a program keeps there.
                    (0xff, Some(b"NETSCAPE2.0" | b"ANIMEXTS1.0"))
                        if parts.len() == 2 && parts[1].len() == 3 && parts[1][0] == 1 =>
                    {
                        out.extend_from_slice(&[0x21, label]);
                        out.extend_from_slice(whole);
                    }
                    _ => {}
                }
            }
            _ => return Err(DAMAGED),
        }
    }
    if !drawn {
        return Err(DAMAGED);
    }
    out.push(0x3b);
    Ok(out)
}

/// A GIF's run of short blocks, up to the empty one that ends it.
fn blocks<'a>(r: &mut Reader<'a>) -> Result<Vec<&'a [u8]>, &'static str> {
    let mut out = Vec::new();
    loop {
        match r.byte()? {
            0 => return Ok(out),
            len => out.push(r.take(usize::from(len))?),
        }
    }
}

/// An AVIF picture goes out as it is or not at all: its parts point at each
/// other by place, so taking one out would break the rest.
fn avif(bytes: &[u8]) -> Clean {
    const HOLDS: &str = "it holds details a camera or a program wrote into it, and KastenFlow cannot take them out of an AVIF picture. Save it as JPEG or PNG first";
    let mut r = Reader::new(bytes);
    let (mut head, mut data) = (false, false);
    while !r.done() {
        let len = be32(r.take(4)?);
        let name = r.take(4)?;
        let body = match len {
            // To the end of the file.
            0 => r.take(bytes.len() - r.at)?,
            1 => {
                let long = r.take(8)?;
                if be32(&long[..4]) != 0 {
                    return Err(DAMAGED);
                }
                r.take(be32(&long[4..]).checked_sub(16).ok_or(DAMAGED)?)?
            }
            _ => r.take(len.checked_sub(8).ok_or(DAMAGED)?)?,
        };
        match name {
            b"ftyp" => {}
            b"meta" | b"moov" => {
                head = true;
                let words: [&[u8]; 7] = [
                    b"Exif", b"mime", b"uri ", b"udta", b"uuid", b"ilst", b"xml ",
                ];
                if words.iter().any(|w| holds(body, w)) {
                    return Err(HOLDS);
                }
            }
            b"mdat" => data = true,
            b"free" | b"skip" if body.iter().all(|b| *b == 0) => {}
            _ => return Err(HOLDS),
        }
    }
    if !head || !data {
        return Err(DAMAGED);
    }
    let words: [&[u8]; 3] = [b"Exif\0\0", b"ns.adobe.com", b"<x:xmpmeta"];
    if words.iter().any(|w| holds(bytes, w)) {
        return Err(HOLDS);
    }
    Ok(bytes.to_vec())
}

fn holds(bytes: &[u8], word: &[u8]) -> bool {
    bytes.windows(word.len()).any(|w| w == word)
}

#[cfg(test)]
mod tests;
