//! The day a line names in its words: behind an `@`, at its end, as "every
//! monday", or first of all with its time.

use super::{MOST, Reader};
use crate::repeat::{Repeat, repeat_of};
use crate::tags::formula::Day;
use crate::thought::day_words::{ForeignDay, in_english};
use crate::thought::marks::bare;
use crate::thought::when::When;
use crate::thought::{Meaning, Part};

/// What a day after these words belongs to is not when to do it.
const NOT_AFTER: &str = "since until till from before after every each last of for to and or than \
    like about not no was were is are be it's that's once twice good black easter ash palm cyber \
    happy the a an my our your his her their this next";
/// Said before a day, these only join it on.
const JOINS: [&str; 3] = ["by", "due", "on"];

/// A day as a to-do names its own.
fn sign(day: &str, time: Option<&str>) -> String {
    time.map_or_else(|| format!("@{day}"), |time| format!("@{day} {time}"))
}

/// Said without a mark, these are words as often as days.
fn unsure(heard: &str) -> bool {
    match heard.split_once(' ') {
        None => matches!(heard, "sat" | "sun" | "wed"),
        Some(("next" | "this" | "last", unit)) => matches!(unit, "week" | "month" | "year"),
        Some(("the", nth)) => !nth.contains(' ') && nth.starts_with(|c: char| c.is_ascii_digit()),
        Some(_) => false,
    }
}

/// The first day a to-do that comes back is on, today included.
fn first_day(rule: &str, today: Day) -> Option<Day> {
    // The next one after yesterday; every other Monday begins with the first.
    let soonest = match repeat_of(&format!("x {rule}"))? {
        Repeat::Days(_) | Repeat::Weeks(_) | Repeat::Months(_, None) => return Some(today),
        Repeat::Weekdays(_, on) => Repeat::Weekdays(1, on),
        Repeat::Months(_, on) => Repeat::Months(1, on),
    };
    Some(soonest.next(None, Day(today.0 - 1)))
}

impl Reader<'_> {
    /// A time alone is the next time the clock says so.
    fn next_time(&self, when: When) -> When {
        let (Some(now), Some(time), false) = (self.now, &when.time, when.dated) else {
            return when;
        };
        let later = i64::from(time.as_str() <= now.clock);
        When {
            day: Day(now.today.0 + later).to_string(),
            dated: true,
            ..when
        }
    }

    /// Takes the words `from` to `to` for a day, written where the first of
    /// them stands with `rest` behind it.
    fn take(&mut self, when: When, from: usize, to: usize, rest: &str) -> bool {
        let heard = self.phrase(from, to);
        let key = format!("when:{}", bare(&heard).to_lowercase());
        let day = sign(&when.day, when.time.as_deref());
        let (day_said, time) = (when.day, when.time);
        let meaning = Meaning::When {
            day: day_said,
            time,
        };
        if !self.says(from, to) || !self.keep(key, &heard, meaning) {
            return false;
        }
        for word in &mut self.words[from..to] {
            word.out = None;
            word.mark = true;
        }
        self.words[from].out = Some(format!("{day}{rest}"));
        self.day = true;
        self.dated = true;
        true
    }

    /// `@friday 3pm`, wherever it stands: the most words after the sign that
    /// are a day.
    pub(super) fn day_with_a_sign(&mut self) {
        for i in 0..self.words.len() {
            if self.dated {
                return;
            }
            let signed = self.words[i].text.strip_prefix('@');
            if self.words[i].mark || !signed.is_some_and(|w| w.starts_with(char::is_alphanumeric)) {
                continue;
            }
            for to in (i + 1..=self.words.len().min(i + MOST)).rev() {
                if !self.free(i, to) || self.any_mark(i, to) {
                    continue;
                }
                let typed = self.phrase(i, to);
                let said = bare(&typed);
                if let Some(found) = self.when(&said[1..]) {
                    let when = self.next_time(found);
                    self.take(when, i, to, &typed[said.len()..]);
                    break;
                }
            }
        }
    }

    /// "every monday 9:00", at the very end.
    pub(super) fn repeats(&mut self, end: usize) {
        let Some(today) = self.now.map(|now| now.today) else {
            return;
        };
        let from = end.saturating_sub(MOST).max(1);
        let Some(rule) = (from..end)
            .rev()
            .find(|&i| self.words[i].text.to_lowercase() == "every" && self.free(i, end))
        else {
            return;
        };
        for to in (rule + 2..=end).rev() {
            let heard = self.phrase(rule, to);
            let mut time = None;
            if to < end {
                match self.when(&self.phrase(to, end)) {
                    Some(when) if !when.dated && !self.day => time = when.time,
                    _ => continue,
                }
            }
            let Some(first) = first_day(&heard, today) else {
                continue;
            };
            let key = format!("repeat:{}", heard.to_lowercase());
            let meaning = Meaning::Repeat {
                rule: heard.clone(),
            };
            if !self.says(rule, end) || !self.keep(key.clone(), &heard, meaning) {
                continue;
            }
            for word in &mut self.words[rule..end] {
                word.mark = true;
            }
            if !self.day {
                let day = first.to_string();
                for word in &mut self.words[to..end] {
                    word.out = None;
                }
                let last = &mut self.words[to - 1];
                last.out = Some(format!("{} {}", last.text, sign(&day, time.as_deref())));
                self.parts.push(Part {
                    key,
                    said: self.phrase(rule, end),
                    meaning: Meaning::When { day, time },
                });
                self.day = true;
            }
            self.dated = true;
            return;
        }
    }

    /// A day at the end, in words that can be nothing else.
    pub(super) fn day_at_the_end(&mut self, end: usize, doing: bool) {
        if self.day || self.dated {
            return;
        }
        for from in end.saturating_sub(MOST)..end {
            if !self.free(from, end) || self.any_mark(from, end) {
                continue;
            }
            let heard = self.phrase(from, end).to_lowercase();
            let Some(found) = self.when(&heard).filter(|_| !unsure(&heard)) else {
                continue;
            };
            let foreign = ForeignDay::of(&heard);
            if foreign.as_ref().is_some_and(|day| day.unsure) {
                continue;
            }
            let plan = if found.dated {
                self.ahead(&found)
            } else {
                doing && heard.starts_with("at ")
            };
            if !plan {
                continue;
            }
            // "What I learned today" is no plan.
            if in_english(&[&heard]) == ["today"] && !doing {
                return;
            }
            let lower = |i: usize| self.words[i].text.to_lowercase();
            let mut start = from;
            let joins = |word: &str| {
                JOINS.contains(&word) || foreign.as_ref().is_some_and(|day| day.joins(word))
            };
            while start > 0 && joins(&lower(start - 1)) {
                start -= 1;
            }
            if start > 0 {
                let before = lower(start - 1).replacen('’', "'", 1);
                if (foreign.is_some() && ForeignDay::not_after(&before))
                    || before.ends_with("'s")
                    || NOT_AFTER.split_whitespace().any(|w| w == before)
                {
                    return;
                }
            }
            let when = self.next_time(found);
            if self.take(when, start, end, "")
                && start > 0
                && let Some(before) = &mut self.words[start - 1].out
                && before.ends_with([',', ';', ':'])
            {
                before.pop();
            }
            return;
        }
    }

    /// Whether a day is today or later.
    fn ahead(&self, when: &When) -> bool {
        self.now
            .is_some_and(|now| Day::parse(&when.day) >= Some(now.today))
    }

    /// "Tomorrow 14:00 call Ana": a day first, with its time.
    pub(super) fn day_first(&mut self) {
        if self.day || self.dated {
            return;
        }
        for to in (2..=self.words.len().saturating_sub(1).min(MOST)).rev() {
            if !self.free(0, to) {
                continue;
            }
            let Some(found) = self.when(bare(&self.phrase(0, to))) else {
                continue;
            };
            if !found.dated || found.time.is_none() || !self.ahead(&found) {
                continue;
            }
            if !self.take(found, 0, to, "") {
                continue;
            }
            // Behind the last word that stays; without one it stays in front.
            let last = self.said_end(to + 1);
            let (days, others) = self.words.split_at_mut(to);
            if let Some(out) = others[..last - to]
                .iter_mut()
                .rev()
                .find_map(|word| word.out.as_mut())
                && let Some(day) = days[0].out.take()
            {
                *out = format!("{out} {day}");
            }
            return;
        }
    }
}
