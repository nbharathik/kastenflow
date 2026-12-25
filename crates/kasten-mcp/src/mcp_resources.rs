//! The resources the server offers: reference text an agent reads when it
//! needs it, instead of carrying it in every conversation. Two: the smart
//! kit, `kasten://smart/kit`, and the user's active skills, `kasten://skills`.

use kasten_core::Kasten;
use rmcp::model::{
    ErrorData, ReadResourceResponse, ReadResourceResult, Resource, ResourceContents,
};

use crate::door;
use crate::smart_kit;
use crate::tools;

/// The address of the user's active skills, styles and memory.
pub(crate) const SKILLS_URI: &str = "kasten://skills";

/// Every resource, as `resources/list` shows them. The smart kit belongs to
/// the Smart pages plugin: it is offered only while `smart` pages are on. The
/// skills are offered always: with none set up, the text says so.
pub(crate) fn listed(smart: bool) -> Vec<Resource> {
    let mut found = vec![
        Resource::new(SKILLS_URI, "Skills, styles and memory")
            .with_description(
                "The user's active skills, styles and memory: how they want pages, slides and boards written. Read before writing.",
            )
            .with_mime_type("text/markdown"),
    ];
    if smart {
        found.push(
            Resource::new(smart_kit::URI, smart_kit::NAME)
                .with_description(smart_kit::DESCRIPTION)
                .with_mime_type("text/markdown"),
        );
    }
    found
}

/// A resource's text, or a plain error for an address that is not one (or
/// whose plugin is off).
pub(crate) fn read(
    uri: &str,
    smart: bool,
    kasten: &Kasten,
) -> Result<ReadResourceResponse, ErrorData> {
    if uri == SKILLS_URI {
        let text = tools::resource_text(kasten)
            .map_err(|e| ErrorData::internal_error(door::told(kasten, e.to_string()), None))?;
        return Ok(text_of(door::told(kasten, text), SKILLS_URI));
    }
    if uri == smart_kit::URI && !smart {
        return Err(ErrorData::resource_not_found(
            "Smart pages are off in this vault, so there is no smart kit. Ask the person with request_smart_pages",
            None,
        ));
    }
    if uri == smart_kit::URI {
        return Ok(text_of(smart_kit::reference(), smart_kit::URI));
    }
    Err(ErrorData::resource_not_found(
        format!(
            "There is no resource {uri}. The ones there are: {SKILLS_URI}, {}",
            smart_kit::URI
        ),
        None,
    ))
}

fn text_of(text: impl Into<String>, uri: &str) -> ReadResourceResponse {
    ReadResourceResult::new(vec![
        ResourceContents::text(text, uri).with_mime_type("text/markdown"),
    ])
    .into()
}
