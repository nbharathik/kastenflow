//! Giving a slide another look, made of what is on it.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::util::slide_mut;
use super::{Cx, Op, Scope, op_types};
use crate::arrange::{Look, arrange};
use crate::error::{Error, Result};
use crate::model::Deck;

op_types! {
    /// Gives a slide another look, made of what is on it.
    pub struct RearrangeSlide {
        pub slide: String,
        pub look: Look,
    }

    pub struct RearrangedSlide {
        /// The layout the slide is on now.
        pub layout: String,
    }
}

impl Op for RearrangeSlide {
    type Output = RearrangedSlide;
    const NAME: &'static str = "rearrange_slide";
    const ABOUT: &'static str = "Give a slide another look, made of what is on it: its list as `steps`, a `timeline`, a `comparison`, a `two-by-two`, `columns` or a `table`; its figure as a `key-number`; its words as a `quote`; its picture as `picture-right`, `picture-left`, `picture-large` or `picture-full`. Every word and picture stays. It is refused when the look does not fit what the slide holds.";

    fn scope(&self, _: &Deck) -> Scope {
        Scope::slide(&self.slide)
    }

    fn run(self, cx: &mut Cx) -> Result<RearrangedSlide> {
        let Deck { theme, size, .. } = &*cx.deck;
        let slide = cx
            .deck
            .slide(&self.slide)
            .ok_or_else(|| Error::no_slide(&self.slide))?;
        let made = arrange(cx.ids, theme, size, slide, self.look)
            .ok_or_else(|| Error::refused("That look does not fit what is on the slide."))?;
        let layout = made.layout.clone();
        *slide_mut(cx.deck, &self.slide)? = made;
        Ok(RearrangedSlide { layout })
    }
}
