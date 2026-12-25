//! Operations: every change to a deck is one of these. Each is defined once,
//! with a typed input and output, and the registry below turns them into the
//! WebAssembly calls, the `slides` subcommands, the MCP tools, the JSON Schema
//! and the TypeScript types. The engine applies an operation, remembers what
//! it changed so it can be undone, and reports what changed for the UI.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::Value;

use crate::citations::Refs;
use crate::error::{Error, Result};
use crate::ids::IdGen;
use crate::model::Deck;

mod access;
mod archive;
mod changes;
pub(crate) mod chart_data;
mod chart_table;
mod citations;
mod collapse;
mod comments;
mod composites;
mod create;
pub(crate) mod deck_words;
mod diagram;
mod elements;
mod engine;
mod footer;
pub(crate) mod geometry;
mod groups;
mod grow;
mod guides;
mod incoming;
mod layout;
mod layouts;
mod layouts_design;
mod layouts_import;
mod marks;
mod mermaid;
mod own_look;
mod page;
mod page_slides;
mod pages;
mod paragraphs;
mod parts;
mod picture;
mod present;
mod rearrange;
mod replace;
mod script_marks;
mod seated;
mod sections;
mod slides;
mod split;
mod step_fx;
mod steps;
mod storyboard;
mod tables;
mod talk;
mod templates;
mod text;
mod theme;
mod util;
mod validate;

#[cfg(test)]
mod tests;

pub use changes::{Changes, Meta, Scope, Snapshot};
pub(crate) use citations::cite_from_words;
pub use collapse::similar_runs;
pub use create::NewDeck;
pub(crate) use diagram::DiagramBox;
pub use engine::{Applied, Engine};
pub(crate) use layout::{CHART_ROLE, TABLE_ROLE, placeholder_element, put_on};
pub(crate) use mermaid::AddMermaid;
pub use steps::{MOST_STEPS, order_of, reading_order, steps_in_use, steps_required};
pub use templates::template_of;
pub(crate) use util::{assign_ids, ids_on, remap_anchors};

/// What an operation may touch. Its `run` gets the deck and a source of ids.
pub struct Cx<'a> {
    pub deck: &'a mut Deck,
    pub ids: &'a mut IdGen,
    /// The bibliography the host gave the engine, for what is drawn from it.
    pub refs: Option<&'a Refs>,
}

/// One kind of change to a deck.
pub trait Op: DeserializeOwned + JsonSchema {
    type Output: Serialize + JsonSchema;
    /// The name it is called by: in `slides op`, over MCP, in the editor.
    const NAME: &'static str;
    /// One paragraph telling an agent what it does and when to use it.
    const ABOUT: &'static str;
    /// The slides, order, theme or details it may change or create, so the
    /// engine can put them back on undo. Slides the run creates need only
    /// `order`; slides it deletes or edits must be named.
    fn scope(&self, deck: &Deck) -> Scope;
    fn run(self, cx: &mut Cx) -> Result<Self::Output>;
}

/// What a caller needs to offer an operation: its name, purpose and schemas.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpSpec {
    pub name: String,
    pub about: String,
    pub input: Value,
    pub output: Value,
}

impl OpSpec {
    fn of<T: Op>() -> OpSpec {
        OpSpec {
            name: T::NAME.to_owned(),
            about: T::ABOUT.to_owned(),
            input: schema_of::<T>(),
            output: schema_of::<T::Output>(),
        }
    }
}

/// The last segment of a type's path: `AddSlide` for `slides_core::ops::slides::AddSlide`.
fn short_name<T>() -> &'static str {
    let name = std::any::type_name::<T>();
    name.rsplit("::").next().unwrap_or(name)
}

fn schema_of<T: JsonSchema>() -> Value {
    serde_json::to_value(schemars::schema_for!(T)).unwrap_or(Value::Null)
}

/// Lists the operations, and runs one by name.
macro_rules! registry {
    ($($op:ty),+ $(,)?) => {
        /// Every operation, in the order an agent should read them.
        pub fn specs() -> Vec<OpSpec> {
            vec![$(OpSpec::of::<$op>()),+]
        }

        /// The names of the operations.
        pub fn names() -> Vec<&'static str> {
            vec![$(<$op as Op>::NAME),+]
        }

        /// Each operation's name with the names of its input and output types,
        /// for generating the TypeScript that ties them together.
        pub fn type_names() -> Vec<(&'static str, &'static str, &'static str)> {
            vec![$((<$op as Op>::NAME, short_name::<$op>(), short_name::<<$op as Op>::Output>())),+]
        }

        impl Engine {
            fn dispatch(&mut self, name: &str, input: Value) -> Result<(Value, Snapshot)> {
                $(
                    if name == <$op as Op>::NAME {
                        return self.run_one::<$op>(input);
                    }
                )+
                Err(Error::UnknownOp { name: name.to_owned() })
            }
        }
    };
}

use access::SetSlideAccess;
use archive::PutSlide;
use citations::AddCitation;
use collapse::CollapseSlides;
use comments::{AddDeckComment, ReplyDeckComment, ResolveDeckComment};
use composites::ExpandComposite;
use deck_words::{SetDeckFonts, SetDeckLanguage, SetDictionary};
use diagram::AddDiagram;
use elements::*;
use footer::SetHeaderFooter;
use groups::*;
use grow::GrowPart;
use guides::SetGuides;
use incoming::{AddSlides, ReplaceDeck};
use layout::*;
use layouts::{AddLayout, DeleteLayout, EditLayout, MoveLayout};
use layouts_design::{ResetSlides, SaveLayout, SetLayoutDesign};
use layouts_import::ImportLayouts;
use marks::AcceptMarks;
use mermaid::UpdateMermaid;
use page::SetPageSize;
use page_slides::AddPageSlides;
use pages::{AddPageContents, UpdatePageContents};
use paragraphs::FormatParagraphs;
use parts::AddPart;
use picture::ReplacePicture;
use present::SetPresent;
use rearrange::RearrangeSlide;
use replace::*;
use script_marks::MarkScript;
use sections::{AddSection, RemoveSection, RenameSection};
use slides::*;
use split::SplitSlide;
use step_fx::SetStepFx;
use steps::{BuildSteps, SetSlideSteps, SetStepStates};
use storyboard::{AcknowledgeSource, AddStoryboardSlides};
use tables::{
    ClearCells, DeleteColumns, DeleteRows, DistributeTable, InsertColumns, InsertRows, MergeCells,
    ResizeColumn, SetCellBorders, SetCellFill, SetCells, SetTableStyle, UnmergeCells,
};
use talk::UpdateTalkSlides;
use templates::ApplyTemplate;
use text::*;
use theme::*;

registry![
    SetTitle,
    ApplyTheme,
    EditTheme,
    SetLogo,
    SetPresent,
    SetPageSize,
    AddSlide,
    AddSlides,
    ReplaceDeck,
    PutSlide,
    DuplicateSlides,
    DeleteSlides,
    MoveSlides,
    AddSection,
    RenameSection,
    RemoveSection,
    SetSlideFlags,
    SetTransition,
    SetSlideSteps,
    SetStepStates,
    SetStepFx,
    BuildSteps,
    CollapseSlides,
    SetLayout,
    AddLayout,
    SaveLayout,
    EditLayout,
    SetLayoutDesign,
    DeleteLayout,
    MoveLayout,
    ImportLayouts,
    ResetSlides,
    ApplyTemplate,
    SetNotes,
    SetBackground,
    AddElements,
    AddPart,
    GrowPart,
    RearrangeSlide,
    SplitSlide,
    AddDiagram,
    AddMermaid,
    UpdateMermaid,
    AddCitation,
    AddPageContents,
    UpdatePageContents,
    AddPageSlides,
    AddStoryboardSlides,
    AcknowledgeSource,
    UpdateTalkSlides,
    PatchElements,
    TransformElements,
    DeleteElements,
    ReorderElements,
    GroupElements,
    UngroupElement,
    ExpandComposite,
    DuplicateElements,
    PasteElements,
    AlignElements,
    DistributeElements,
    SetText,
    SetRichText,
    FormatParagraphs,
    SetCells,
    ClearCells,
    InsertRows,
    DeleteRows,
    InsertColumns,
    DeleteColumns,
    MergeCells,
    UnmergeCells,
    SetCellFill,
    SetTableStyle,
    SetCellBorders,
    DistributeTable,
    ResizeColumn,
    SetHeaderFooter,
    SetGuides,
    SetDictionary,
    SetDeckFonts,
    SetDeckLanguage,
    ReplacePicture,
    ReplaceAll,
    AcceptMarks,
    MarkScript,
    AddDeckComment,
    ReplyDeckComment,
    ResolveDeckComment,
    SetSlideAccess,
];

/// Writes `Output` types as TypeScript with the input types. (ts-rs needs one
/// derive per type; the operation modules use this for each.)
macro_rules! op_types {
    ($($item:item)*) => {
        $(
            #[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema, TS)]
            #[serde(rename_all = "camelCase")]
            #[ts(export)]
            $item
        )*
    };
}
pub(crate) use op_types;
