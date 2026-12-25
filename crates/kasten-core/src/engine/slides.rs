//! Finding slides: the words of every deck's slides, from the index. The
//! decks that changed since are read when slides are looked for, for as long
//! as the caller gives; a search answers with what is known by then and says
//! how many decks wait, so the first look at a vault of hundreds of decks
//! holds nobody up.

use std::time::{Duration, Instant};

use super::Kasten;
use super::boards::project_of;
use crate::deck::{is_template, read_deck, slide_words, title_at};
use crate::error::Result;
use crate::index::DeckWords;
use crate::search::{SlideQuery, SlidesFound};
use crate::vault::FileStat;

/// Decks taken into the index in one go: what a save may have to wait for.
const AT_ONCE: usize = 16;

impl Kasten {
    /// Reads the decks the index is behind on, the latest changed first, for
    /// about as long as `budget` (one batch at least); returns how many wait.
    /// The files are read without holding the index.
    pub fn index_slides(&self, budget: Duration) -> Result<usize> {
        // The index holds every deck, whoever makes it look: one hidden from
        // AI would else count as gone.
        self.as_person(|| self.index_all_slides(budget))
    }

    fn index_all_slides(&self, budget: Duration) -> Result<usize> {
        let begun = Instant::now();
        let mut found = self.walked_files(&[".deck"])?;
        found.retain(|file| !is_template(&file.path));
        let (read, mut gone) = self.with_index(|index| index.slides_behind(found.clone()))?;
        let mut waiting = read.len();
        for batch in read.chunks(AT_ONCE) {
            // No single batch may go far over the time either: a deck can be large.
            let mut decks = Vec::with_capacity(batch.len());
            for file in batch {
                decks.push(self.deck_words(file));
                if begun.elapsed() >= budget {
                    break;
                }
            }
            self.with_index(|index| index.take_slides(&decks, &gone))?;
            gone.clear();
            waiting -= decks.len();
            if begun.elapsed() >= budget {
                break;
            }
        }
        if !gone.is_empty() {
            self.with_index(|index| index.take_slides(&[], &gone))?;
        }
        Ok(waiting)
    }

    fn deck_words(&self, file: &FileStat) -> DeckWords {
        // A file that cannot be read as a deck has no slides to find.
        let read = read_deck(&self.vault, &file.path)
            .ok()
            .and_then(|deck| slide_words(&deck.text));
        let (title, slides) = read.unwrap_or_default();
        DeckWords {
            title: title.unwrap_or_else(|| title_at(&self.vault, &file.path)),
            project: project_of(&file.path),
            stat: file.clone(),
            slides,
        }
    }

    /// The slides `ask` finds, by deck, the best first (`Index::find_slides`),
    /// after reading decks that changed for about as long as `budget`.
    pub fn search_slides(&self, ask: &SlideQuery, budget: Duration) -> Result<SlidesFound> {
        let waiting = self.index_slides(budget)?;
        let mut found = self.with_index(|index| index.find_slides(ask))?;
        found.waiting = waiting;
        Ok(found)
    }
}
