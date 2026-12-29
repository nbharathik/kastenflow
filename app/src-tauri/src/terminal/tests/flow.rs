use std::sync::Arc;
use std::time::Duration;

use crate::terminal::flow::{BEHIND, Flow, Out, PIECE};

fn size(out: &Out) -> usize {
    match out {
        Out::Bytes(b) => b.len(),
        Out::Exit(_) => 0,
    }
}

#[test]
fn small_writes_come_joined_and_the_end_comes_last() {
    let flow = Flow::default();
    for part in ["one ", "two ", "three"] {
        assert!(flow.put(part.as_bytes()));
    }
    flow.drained();
    assert_eq!(flow.next(), Out::Bytes(b"one two three".to_vec()));
    flow.ended(Some(3), Duration::ZERO);
    assert_eq!(flow.next(), Out::Exit(Some(3)));
}

#[test]
fn a_page_that_is_behind_holds_the_reader_until_it_catches_up() {
    let flow = Arc::new(Flow::default());
    let fill = Arc::clone(&flow);
    let reader = std::thread::spawn(move || {
        let piece = vec![7u8; PIECE];
        for _ in 0..(3 * BEHIND / PIECE) {
            assert!(fill.put(&piece));
        }
    });
    let mut sent = 0;
    while sent < BEHIND {
        sent += size(&flow.next());
    }
    std::thread::sleep(Duration::from_millis(50));
    assert!(!reader.is_finished(), "nothing holds the reader back");
    while sent < 3 * BEHIND {
        flow.ack(PIECE);
        sent += size(&flow.next());
    }
    reader.join().unwrap();
    assert_eq!(sent, 3 * BEHIND);
}

#[test]
fn once_it_is_over_nothing_waits_and_only_so_much_is_still_taken() {
    let flow = Flow::default();
    flow.wind_up();
    let piece = vec![7u8; PIECE];
    for _ in 0..(8 * BEHIND / PIECE) {
        assert!(flow.put(&piece));
    }
    // It goes on printing: the end does not wait for that.
    flow.ended(None, Duration::from_millis(10));
    assert!(!flow.put(&piece));
    let mut sent = 0;
    loop {
        match flow.next() {
            Out::Exit(code) => break assert_eq!(code, None),
            out => sent += size(&out),
        }
    }
    assert_eq!(sent, BEHIND);
}

#[test]
fn the_last_output_is_waited_for_while_it_still_comes_and_not_for_ever() {
    // Long beside a piece, so that a busy computer that is late with one does not end it.
    let quiet = Duration::from_millis(400);
    // A slow reader: more comes each 40 ms, for longer than one quiet time.
    for (pieces, comes_to_an_end) in [(15, true), (2000, false)] {
        let flow = Arc::new(Flow::default());
        let fill = Arc::clone(&flow);
        flow.wind_up();
        let reader = std::thread::spawn(move || {
            for _ in 0..pieces {
                if !fill.put(b"line") {
                    return;
                }
                std::thread::sleep(Duration::from_millis(40));
            }
            fill.drained();
        });
        flow.ended(Some(0), quiet);
        let mut sent = 0;
        loop {
            match flow.next() {
                Out::Exit(code) => break assert_eq!(code, Some(0)),
                out => sent += size(&out),
            }
        }
        reader.join().unwrap();
        assert_eq!(sent == 4 * pieces, comes_to_an_end, "{sent} of {pieces}");
    }
}
