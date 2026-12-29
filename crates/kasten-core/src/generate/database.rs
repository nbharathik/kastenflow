//! One big tag database in a generated vault: a share of its notes carry the
//! tag `work` with eight properties of different kinds, some have a picture as
//! their cover, and the tag has one view of every kind. The browser preview's
//! `preview/big-database.ts` makes the same rows.

use std::fs;
use std::path::Path;

use super::{Rng, note_place};
use crate::error::{Error, Result};
use crate::frontmatter;
use crate::id::ulid_at;

/// The tag's file: its properties and a view of every kind. The board shows
/// two thirds of the pages.
pub const WORK_TAG: &str = "name: work
color: blue
properties:
  - {key: status, type: select, options: [Todo, Doing, Waiting, Done]}
  - {key: start, type: date}
  - {key: due, type: date}
  - {key: points, type: number}
  - {key: owner, type: text}
  - {key: areas, type: multi_select, options: [Design, Research, Writing, Building, Testing]}
  - {key: needs, type: relation}
  - {key: left, type: formula, formula: \"days_until(due)\"}
views:
  - {name: Table, type: table}
  - {name: Board, type: kanban, group_by: status, filter: [{key: points, op: lt, value: 60}]}
  - {name: List, type: list, columns: [status, due]}
  - {name: Gallery, type: gallery, preview: cover}
  - {name: Timeline, type: timeline, start: start, end: due, scale: month}
  - {name: Calendar, type: calendar, date: due}
";

const STATUS: [&str; 4] = ["Todo", "Doing", "Waiting", "Done"];
const AREAS: [&str; 5] = ["Design", "Research", "Writing", "Building", "Testing"];

/// Day `n` counted from 1 January 2026, in months of 28 days, over two years.
fn day(n: usize) -> String {
    let n = n % 672;
    format!(
        "{}-{:02}-{:02}",
        2026 + n / 336,
        1 + (n / 28) % 12,
        1 + n % 28
    )
}

/// Makes `rows` of a generated vault's `notes` notes a database, `pictures`
/// of them with a cover. Deterministic for a given seed.
pub fn generate_database(
    root: &Path,
    notes: usize,
    rows: usize,
    pictures: usize,
    seed: u64,
) -> Result<()> {
    if rows > notes || pictures > rows {
        return Err(Error::Invalid(
            "A database has no more pages than the vault, nor more pictures than pages".to_owned(),
        ));
    }
    let mut rng = Rng(seed);
    fs::create_dir_all(root.join("tags"))?;
    fs::write(root.join("tags/work.yaml"), WORK_TAG)?;
    fs::create_dir_all(root.join("assets"))?;
    for row in 0..rows {
        let at = row * notes / rows;
        let path = root.join(note_place(at));
        let text = fs::read_to_string(&path)?;
        let start = rng.below(640);
        let mut props = format!(
            "props:\n  status: {}\n  start: {}\n  due: {}\n  points: {}\n  owner: Person {}\n  areas: [{}, {}]\n  needs: [{}]\n",
            STATUS[row % 4],
            day(start),
            day(start + 2 + rng.below(30)),
            (row * 7) % 90,
            rng.below(41),
            AREAS[row % 5],
            AREAS[(row + 1 + row % 3) % 5],
            ulid_at(1_780_000_000_000 + (rng.below(rows) * notes / rows) as u64),
        );
        if pictures > 0 && row % (rows / pictures) == 0 && row / (rows / pictures) < pictures {
            let n = row / (rows / pictures);
            let up = "../".repeat(note_place(at).matches('/').count());
            fs::write(root.join(format!("assets/pic-{n}.png")), picture(n))?;
            props.push_str(&format!("cover: {up}assets/pic-{n}.png\n"));
        }
        let parts = frontmatter::split(&text);
        let head = parts.prefix.replacen("tags: [", "tags: [work, ", 1);
        let head = head
            .strip_suffix("---\n")
            .ok_or_else(|| Error::Invalid(format!("No frontmatter in {}", path.display())))?;
        fs::write(&path, format!("{head}{props}---\n{}", parts.body))?;
    }
    Ok(())
}

/// A picture of 480 by 320 dots in two colours of its own, as a PNG that is
/// stored rather than packed, so nothing is needed to write it.
fn picture(n: usize) -> Vec<u8> {
    const W: usize = 480;
    const H: usize = 320;
    let mut dots = Vec::with_capacity((W + 1) * H);
    for y in 0..H {
        dots.push(0);
        dots.extend((0..W).map(|x| ((x * (1 + n % 5) + y * (1 + n % 7)) / 4 % 256) as u8));
    }
    let shades: Vec<u8> = (0..256usize)
        .flat_map(|i| {
            let mix = |a: usize, b: usize| ((a * (255 - i) + b * i) / 255) as u8;
            [
                mix(40 + n * 37 % 200, 230),
                mix(60 + n * 61 % 180, 210),
                mix(80 + n * 89 % 160, 190),
            ]
        })
        .collect();
    let mut packed = vec![0x78, 0x01];
    let mut blocks = dots.chunks(65_535).peekable();
    while let Some(block) = blocks.next() {
        let len = block.len() as u16;
        packed.push(u8::from(blocks.peek().is_none()));
        packed.extend(len.to_le_bytes());
        packed.extend((!len).to_le_bytes());
        packed.extend(block);
    }
    let (a, b) = dots.iter().fold((1u32, 0u32), |(a, b), &dot| {
        let a = (a + u32::from(dot)) % 65_521;
        (a, (b + a) % 65_521)
    });
    packed.extend((b << 16 | a).to_be_bytes());

    let mut head = Vec::new();
    head.extend((W as u32).to_be_bytes());
    head.extend((H as u32).to_be_bytes());
    head.extend([8, 3, 0, 0, 0]);
    let mut out = b"\x89PNG\r\n\x1a\n".to_vec();
    for (kind, data) in [
        (b"IHDR", head),
        (b"PLTE", shades),
        (b"IDAT", packed),
        (b"IEND", Vec::new()),
    ] {
        out.extend((data.len() as u32).to_be_bytes());
        let from = out.len();
        out.extend(kind);
        out.extend(&data);
        let sum = crc(&out[from..]);
        out.extend(sum.to_be_bytes());
    }
    out
}

/// The check sum of a PNG's part.
fn crc(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(!0u32, |crc, &byte| {
        (0..8).fold(crc ^ u32::from(byte), |c, _| {
            (c >> 1) ^ (0xEDB8_8320 & (c & 1).wrapping_neg())
        })
    })
}
