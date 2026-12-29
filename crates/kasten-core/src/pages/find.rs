//! Finding the block a step names, and never another one: a hash proves that a
//! block is as it was read, and for words that stand more than once on a page
//! it also says which of them was read.

use std::collections::HashMap;

use super::blocks::{Block, Page, short_hash};
use super::steps::BlockRef;
use crate::error::{Error, Result};

impl Page<'_> {
    /// The hash of a block among others with the same bytes: the headings it
    /// stands under and which of its twins there it is (from 0) are in it.
    fn twin_hash(block: &Block, nth: usize) -> String {
        let path = block.heading_path.join("\n");
        short_hash(&format!("{}\n{nth}\n{path}", block.bytes))
    }

    /// Which of the blocks with its bytes under its headings each block is.
    fn turns(&self) -> Vec<usize> {
        let mut seen: HashMap<(&str, &[String]), usize> = HashMap::new();
        self.blocks
            .iter()
            .map(|block| {
                let turn = seen
                    .entry((block.bytes.as_str(), block.heading_path.as_slice()))
                    .or_default();
                *turn += 1;
                *turn - 1
            })
            .collect()
    }

    pub(super) fn tell_twins_apart(&mut self) {
        let mut count: HashMap<&str, usize> = HashMap::new();
        for block in &self.blocks {
            *count.entry(block.bytes.as_str()).or_default() += 1;
        }
        if count.values().all(|n| *n == 1) {
            return;
        }
        let twins: Vec<Option<String>> = self
            .blocks
            .iter()
            .zip(self.turns())
            .map(|(block, nth)| {
                (count[block.bytes.as_str()] > 1).then(|| Page::twin_hash(block, nth))
            })
            .collect();
        for (block, hash) in self.blocks.iter_mut().zip(twins) {
            if let Some(hash) = hash {
                block.hash = hash;
            }
        }
    }

    /// The block a step names, if the page still has it as it was read. A block
    /// that only stands elsewhere now (one was added above it) is known by its
    /// hash when its words stood once on the page then and do so now. One that
    /// had twins when it was read is never looked for: another block with the
    /// same words is not the one that was meant. A block that is not as it was
    /// refuses the step, saying what is there now.
    pub(crate) fn find(&self, reference: &BlockRef) -> Result<&Block> {
        let id = reference.block.trim();
        let hash = reference.hash.trim();
        let at = id
            .strip_prefix('b')
            .and_then(|n| n.parse::<usize>().ok())
            .and_then(|n| n.checked_sub(1))
            .filter(|at| *at < self.blocks.len());
        let named = at.map(|at| &self.blocks[at]);
        let is = |known: &str| known.eq_ignore_ascii_case(hash);
        if let Some(block) = named.filter(|block| is(&block.hash)) {
            return Ok(block);
        }
        // Its last twin went or changed since: the place and the words are still the ones that were read.
        if let (Some(at), Some(block)) = (at, named)
            && is(&Page::twin_hash(block, self.turns()[at]))
        {
            return Ok(block);
        }
        // A twin's hash is never that of its bytes, so this finds only words that stand once.
        if let Some(block) = self
            .blocks
            .iter()
            .find(|block| is(&block.hash) && is(&block.bytes))
        {
            return Ok(block);
        }
        let Some(now) = named else {
            return Err(Error::Invalid(format!(
                "There is no block “{id}” on this page, which has {} blocks. Nothing was written. Read the page again with read_page_blocks",
                self.blocks.len()
            )));
        };
        Err(Error::Invalid(format!(
            "Block {id} changed since you read it, so nothing was written. It now has the hash {} and reads: “{}”. If your change still fits, send it again with that hash; else read the page again with read_page_blocks",
            now.hash, now.text
        )))
    }
}
