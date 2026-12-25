//! The name git gives a file's content: the SHA-1 of a short header and the
//! bytes. With it the app knows which files are in the repository already,
//! and that what GitHub stored is what was sent. It guards nothing secret.

/// The id of `bytes` as a git blob, in hex.
pub fn blob_id(bytes: &[u8]) -> String {
    let mut whole = format!("blob {}\0", bytes.len()).into_bytes();
    whole.extend_from_slice(bytes);
    sha1(whole).iter().map(|b| format!("{b:02x}")).collect()
}

fn sha1(mut data: Vec<u8>) -> [u8; 20] {
    let bits = (data.len() as u64) * 8;
    data.push(0x80);
    while data.len() % 64 != 56 {
        data.push(0);
    }
    data.extend_from_slice(&bits.to_be_bytes());
    let mut h: [u32; 5] = [
        0x6745_2301,
        0xefcd_ab89,
        0x98ba_dcfe,
        0x1032_5476,
        0xc3d2_e1f0,
    ];
    for block in data.as_chunks::<64>().0 {
        let mut w = [0u32; 80];
        for (word, four) in w.iter_mut().zip(block.as_chunks::<4>().0) {
            *word = u32::from_be_bytes(*four);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let [mut a, mut b, mut c, mut d, mut e] = h;
        for (i, word) in w.iter().enumerate() {
            let (f, k) = match i {
                0..20 => ((b & c) | (!b & d), 0x5a82_7999),
                20..40 => (b ^ c ^ d, 0x6ed9_eba1),
                40..60 => ((b & c) | (b & d) | (c & d), 0x8f1b_bcdc),
                _ => (b ^ c ^ d, 0xca62_c1d6),
            };
            let next = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(*word);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = next;
        }
        for (sum, part) in h.iter_mut().zip([a, b, c, d, e]) {
            *sum = sum.wrapping_add(part);
        }
    }
    let mut out = [0; 20];
    for (four, part) in out.as_chunks_mut::<4>().0.iter_mut().zip(h) {
        *four = part.to_be_bytes();
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_content_as_git_does() {
        assert_eq!(blob_id(b""), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
        assert_eq!(
            blob_id(b"hello\n"),
            "ce013625030ba8dba906f756967f9e9ca394464a"
        );
        // Lengths round the edge of a block.
        let hex = |n: usize| {
            sha1(vec![b'a'; n])
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect::<String>()
        };
        assert_eq!(hex(3), "7e240de74fb1ed08fa08d38063f6a6a91462a815");
        assert_eq!(hex(55), "c1c8bbdc22796e28c0e15163d20899b65621d65a");
        assert_eq!(hex(56), "c2db330f6083854c99d4b5bfb6e8f29f201be699");
        assert_eq!(hex(64), "0098ba824b5c16427bd7a1122a5a442a25ec644d");
    }
}
