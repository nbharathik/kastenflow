//! A refused answer in plain words. The API says why in `stop_details`: a
//! category (an open set, so a name nobody here knows yet is shown as it
//! came) and sometimes an explanation of its own.

/// What to tell the person when the answer was refused.
pub(super) fn words(category: Option<&str>, explanation: Option<&str>) -> String {
    let why = match category.map(str::trim) {
        Some("cyber") => "it touches on computer security".to_owned(),
        Some("bio") => "it touches on biology safety".to_owned(),
        Some("frontier_llm") => "it touches on building AI models".to_owned(),
        Some("reasoning_extraction") => "it asked for the model's own reasoning".to_owned(),
        Some("general_harms") => "it could cause harm".to_owned(),
        Some(other) if !other.is_empty() => format!("of its safety rules ({other})"),
        _ => "of its safety rules".to_owned(),
    };
    let mut out = format!(
        "Claude declined this request because {why}. Try rewording it, or ask for something else."
    );
    if let Some(explanation) = explanation.map(str::trim).filter(|e| !e.is_empty()) {
        out.push(' ');
        out.push_str(explanation);
    }
    out.push_str(" This reply stays in the chat but is not sent back with your next message.");
    out
}
