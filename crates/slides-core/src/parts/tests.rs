use super::*;
use crate::themes;

fn children(e: &Element) -> &[Element] {
    match e {
        Element::Group(g) => &g.children,
        _ => &[],
    }
}

#[test]
fn every_part_stays_in_its_room_in_every_theme() {
    for theme in themes::all() {
        let room = room(&theme, (960.0, 540.0));
        assert!(room.w > 400.0 && room.h > 200.0, "{}", theme.name);
        for kind in PartKind::ALL {
            let made = part(&theme, kind, &[], room);
            assert!(!children(&made).is_empty(), "{kind:?}");
            for child in children(&made) {
                let b = child.base();
                let (x, y) = (b.x.unwrap_or(0.0), b.y.unwrap_or(0.0));
                let (w, h) = (b.w.unwrap_or(0.0), b.h.unwrap_or(0.0));
                assert!(
                    x >= room.x - 0.1
                        && y >= room.y - 0.1
                        && x + w <= room.x + room.w + 0.1
                        && y + h <= room.y + room.h + 0.1,
                    "{} {kind:?}: {b:?} in {room:?}",
                    theme.name
                );
            }
        }
    }
}

#[test]
fn a_part_starts_on_the_edge_the_title_starts_on() {
    let theme = themes::light();
    let room = room(&theme, (960.0, 540.0));
    let title = theme
        .layout("title-only")
        .and_then(|l| l.placeholder("title"));
    assert_eq!(title.map(|t| t.x + 9.6), Some(room.x));
}
