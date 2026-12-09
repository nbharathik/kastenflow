//! Which display a slide show fills, chosen without any display: the choosing is a pure function of the displays and the window,
//! so it is tested without any. With two displays (a laptop and a projector) the show goes on the external one and the presenter's
//! window on the display the main window came from. "Present on" in the slideshow options chooses between automatic, the display
//! the window is on, and a display by name. The window's moves themselves are in `presenter_screen.rs`.

use crate::presenter::Rect;

/// A display, as the choice sees it: its label (what the menu shows), where it is on the desktop and whether it is the primary one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Display {
    pub label: String,
    pub area: Rect,
    pub primary: bool,
}

/// What the person chose in "Present on".
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Choice {
    /// The external display when there is one (and the window is not already on it), else the display the window is on.
    Automatic,
    /// The display the window is on.
    ThisScreen,
    /// A display by its label.
    Named(String),
}

impl Choice {
    /// A choice as the app keeps it: `auto`, `here` or `name:<label>`; anything else is automatic.
    pub fn parse(text: &str) -> Self {
        match text {
            "here" => Self::ThisScreen,
            other => match other.strip_prefix("name:") {
                Some(label) if !label.is_empty() => Self::Named(label.to_string()),
                _ => Self::Automatic,
            },
        }
    }
}

/// Where the show and the presenter's window go, as positions in the list of displays.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Plan {
    pub show: usize,
    /// The display for the presenter's window; none when there is only the one display (it then goes beside the show's window).
    pub presenter: Option<usize>,
    /// The main window has to be moved to get to the display the show is on.
    pub moved: bool,
}

/// What puts the main window back after the show: where it was, and whether it was maximised.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Restore {
    pub rect: Rect,
    pub maximized: bool,
}

/// The middle of `window` is inside `area`.
fn middle_is_in(area: Rect, window: Rect) -> bool {
    let (x, y) = (
        i64::from(window.x) + i64::from(window.w / 2),
        i64::from(window.y) + i64::from(window.h / 2),
    );
    x >= i64::from(area.x)
        && y >= i64::from(area.y)
        && x < i64::from(area.x) + i64::from(area.w)
        && y < i64::from(area.y) + i64::from(area.h)
}

/// The display the window is on: the one its middle is on, else the first.
pub fn display_of(displays: &[Display], window: Rect) -> usize {
    displays
        .iter()
        .position(|d| middle_is_in(d.area, window))
        .unwrap_or(0)
}

/// The window has reached display `show`: its middle is on it. A window off every display has reached none.
pub fn is_on(displays: &[Display], window: Rect, show: usize) -> bool {
    displays
        .get(show)
        .is_some_and(|d| middle_is_in(d.area, window))
}

/// Where the show and the presenter's window go. None when there are no displays to choose from.
pub fn choose(displays: &[Display], window: Rect, choice: &Choice) -> Option<Plan> {
    if displays.is_empty() {
        return None;
    }
    let here = display_of(displays, window);
    // Automatic: the external display, unless the window is on one already; with only the primary, where it is.
    let automatic = || {
        if displays[here].primary {
            displays.iter().position(|d| !d.primary).unwrap_or(here)
        } else {
            here
        }
    };
    let show = match choice {
        Choice::ThisScreen => here,
        Choice::Automatic => automatic(),
        // A display that is gone (unplugged since it was chosen) is as if nothing was chosen.
        Choice::Named(label) => displays
            .iter()
            .position(|d| &d.label == label)
            .unwrap_or_else(automatic),
    };
    let presenter = if show == here {
        // The show stays where the window is: the presenter's window takes another display, the primary one if it can.
        displays
            .iter()
            .enumerate()
            .filter(|(i, _)| *i != show)
            .min_by_key(|(_, d)| !d.primary)
            .map(|(i, _)| i)
    } else {
        Some(here)
    };
    Some(Plan {
        show,
        presenter,
        moved: show != here,
    })
}

/// What to do to the main window when the show ends: nothing if it was never moved, else put it back where it was.
pub fn restore_after(plan: &Plan, before: Rect, maximized: bool) -> Option<Restore> {
    plan.moved.then_some(Restore {
        rect: before,
        maximized,
    })
}

/// The labels the menu shows: the display's name, or "Display N" when it has none; two with the same name are told apart by a number.
pub fn labels(names: &[Option<String>]) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(names.len());
    for (i, name) in names.iter().enumerate() {
        let base = name
            .as_deref()
            .filter(|n| !n.trim().is_empty())
            .map_or_else(|| format!("Display {}", i + 1), |n| n.trim().to_string());
        let mut label = base.clone();
        let mut n = 2;
        while out.contains(&label) {
            label = format!("{base} ({n})");
            n += 1;
        }
        out.push(label);
    }
    out
}

/// Where a window of `size` goes to sit in the middle of `area` (at its corner when it is larger).
pub fn middle(area: Rect, size: (u32, u32)) -> (i32, i32) {
    (
        area.x + (area.w.saturating_sub(size.0) / 2) as i32,
        area.y + (area.h.saturating_sub(size.1) / 2) as i32,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn r(x: i32, y: i32, w: u32, h: u32) -> Rect {
        Rect { x, y, w, h }
    }

    fn display(label: &str, area: Rect, primary: bool) -> Display {
        Display {
            label: label.into(),
            area,
            primary,
        }
    }

    fn laptop() -> Display {
        display("Built-in", r(0, 0, 1440, 900), true)
    }

    fn projector() -> Display {
        display("Projector", r(1440, 0, 1920, 1080), false)
    }

    const ON_LAPTOP: Rect = r(100, 80, 1200, 700);
    const ON_PROJECTOR: Rect = r(1500, 40, 1200, 700);

    #[test]
    fn the_presenter_screen_choice_parses_what_the_app_keeps() {
        assert_eq!(Choice::parse("auto"), Choice::Automatic);
        assert_eq!(Choice::parse("here"), Choice::ThisScreen);
        assert_eq!(
            Choice::parse("name:DELL U2720Q"),
            Choice::Named("DELL U2720Q".into())
        );
        assert_eq!(Choice::parse("name:"), Choice::Automatic);
        assert_eq!(Choice::parse("everywhere"), Choice::Automatic);
    }

    #[test]
    fn automatic_puts_the_show_on_the_external_display_and_the_presenter_on_the_original_one() {
        let plan = choose(&[laptop(), projector()], ON_LAPTOP, &Choice::Automatic).unwrap();
        assert_eq!(
            plan,
            Plan {
                show: 1,
                presenter: Some(0),
                moved: true
            }
        );
        // The list may come in either order.
        let plan = choose(&[projector(), laptop()], ON_LAPTOP, &Choice::Automatic).unwrap();
        assert_eq!(
            plan,
            Plan {
                show: 0,
                presenter: Some(1),
                moved: true
            }
        );
    }

    #[test]
    fn automatic_leaves_a_window_that_is_on_the_external_display_there() {
        let plan = choose(&[laptop(), projector()], ON_PROJECTOR, &Choice::Automatic).unwrap();
        assert_eq!(
            plan,
            Plan {
                show: 1,
                presenter: Some(0),
                moved: false
            }
        );
    }

    #[test]
    fn automatic_takes_the_first_external_display_of_three() {
        let third = display("Second projector", r(3360, 0, 1920, 1080), false);
        let plan = choose(
            &[laptop(), projector(), third],
            ON_LAPTOP,
            &Choice::Automatic,
        )
        .unwrap();
        assert_eq!(plan.show, 1);
        assert_eq!(plan.presenter, Some(0));
    }

    #[test]
    fn this_screen_keeps_the_show_where_the_window_is_and_gives_the_presenter_another() {
        let plan = choose(&[laptop(), projector()], ON_LAPTOP, &Choice::ThisScreen).unwrap();
        assert_eq!(
            plan,
            Plan {
                show: 0,
                presenter: Some(1),
                moved: false
            }
        );
        // On the external display, the presenter goes to the primary one.
        let plan = choose(&[laptop(), projector()], ON_PROJECTOR, &Choice::ThisScreen).unwrap();
        assert_eq!(
            plan,
            Plan {
                show: 1,
                presenter: Some(0),
                moved: false
            }
        );
    }

    #[test]
    fn a_display_by_name_is_where_the_show_goes_and_the_presenter_goes_where_the_window_was() {
        let displays = [laptop(), projector()];
        let named = Choice::Named("Projector".into());
        let plan = choose(&displays, ON_LAPTOP, &named).unwrap();
        assert_eq!(
            plan,
            Plan {
                show: 1,
                presenter: Some(0),
                moved: true
            }
        );
        let on_built_in = Choice::Named("Built-in".into());
        let plan = choose(&displays, ON_PROJECTOR, &on_built_in).unwrap();
        assert_eq!(
            plan,
            Plan {
                show: 0,
                presenter: Some(1),
                moved: true
            }
        );
        // The window is already on the one named: it stays, and the other display is the presenter's.
        let plan = choose(&displays, ON_PROJECTOR, &named).unwrap();
        assert!(!plan.moved);
        assert_eq!(plan.presenter, Some(0));
    }

    #[test]
    fn a_display_that_is_gone_is_as_if_nothing_was_chosen() {
        let gone = Choice::Named("Hotel TV".into());
        let plan = choose(&[laptop(), projector()], ON_LAPTOP, &gone).unwrap();
        assert_eq!(plan.show, 1);
        assert!(plan.moved);
        // And with one display left, the show stays and the presenter's window has no display of its own.
        let plan = choose(&[laptop()], ON_LAPTOP, &gone).unwrap();
        assert_eq!(
            plan,
            Plan {
                show: 0,
                presenter: None,
                moved: false
            }
        );
    }

    #[test]
    fn one_display_or_none_has_nothing_to_move() {
        for choice in [Choice::Automatic, Choice::ThisScreen] {
            let plan = choose(&[laptop()], ON_LAPTOP, &choice).unwrap();
            assert!(!plan.moved);
            assert_eq!(plan.presenter, None);
        }
        assert_eq!(choose(&[], ON_LAPTOP, &Choice::Automatic), None);
    }

    #[test]
    fn a_window_on_a_display_to_the_left_with_a_negative_origin_is_found() {
        let left = display("Left", r(-1920, 0, 1920, 1080), false);
        let window = r(-1800, 100, 1200, 700);
        assert_eq!(display_of(&[laptop(), left.clone()], window), 1);
        // Off every display (just unplugged): the first.
        assert_eq!(display_of(&[laptop(), left], r(9000, 9000, 100, 100)), 0);
    }

    #[test]
    fn a_window_has_landed_only_when_its_middle_is_on_the_display_it_was_sent_to() {
        let displays = [laptop(), projector()];
        assert!(is_on(&displays, r(1500, 40, 1200, 700), 1));
        assert!(!is_on(&displays, r(1500, 40, 1200, 700), 0));
        // Still on the laptop: the move has not settled yet (a mixed-scale move lands in two steps).
        assert!(!is_on(&displays, ON_LAPTOP, 1));
        // Off every display is on none of them, not on the first.
        assert!(!is_on(&displays, r(9000, 9000, 100, 100), 0));
        assert!(!is_on(&displays, ON_LAPTOP, 7));
    }

    #[test]
    fn what_was_moved_is_put_back_after_the_show_and_what_was_not_is_left() {
        let moved = choose(&[laptop(), projector()], ON_LAPTOP, &Choice::Automatic).unwrap();
        assert_eq!(
            restore_after(&moved, ON_LAPTOP, false),
            Some(Restore {
                rect: ON_LAPTOP,
                maximized: false
            })
        );
        // A window that was maximised is maximised again where it came from.
        assert_eq!(
            restore_after(&moved, ON_LAPTOP, true),
            Some(Restore {
                rect: ON_LAPTOP,
                maximized: true
            })
        );
        let stayed = choose(&[laptop(), projector()], ON_LAPTOP, &Choice::ThisScreen).unwrap();
        assert_eq!(restore_after(&stayed, ON_LAPTOP, false), None);
    }

    #[test]
    fn displays_are_labelled_by_name_and_told_apart() {
        let names = [Some("Built-in".to_string()), None, Some("  ".to_string())];
        assert_eq!(labels(&names), ["Built-in", "Display 2", "Display 3"]);
        let same = [Some("DELL".to_string()), Some("DELL".to_string())];
        assert_eq!(labels(&same), ["DELL", "DELL (2)"]);
    }

    #[test]
    fn a_window_sits_in_the_middle_of_the_display_it_is_moved_to() {
        assert_eq!(middle(r(1440, 0, 1920, 1080), (1200, 700)), (1800, 190));
        assert_eq!(middle(r(-1920, 0, 1920, 1080), (1200, 700)), (-1560, 190));
        assert_eq!(middle(r(0, 0, 800, 600), (1200, 700)), (0, 0));
    }
}
