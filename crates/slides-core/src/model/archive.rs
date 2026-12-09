//! A slide put aside: it stays in the deck's file, out of the flow of the slides.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{Extra, Slide};

model! {
    /// A slide kept aside in the deck. It is not in the show, the exports, the checks or the numbering,
    /// and it is kept whole, so bringing it back loses nothing.
    #[serde(rename_all = "camelCase")]
    pub struct ArchivedSlide {
        pub slide: Slide,
        /// The id of the slide it stood after when it was put aside; absent when it was the first.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        pub after: Option<String>,
        #[serde(flatten, default, skip_serializing_if = "Extra::is_empty")]
        #[ts(skip)]
        #[schemars(skip)]
        pub extra: Extra,
    }
}
