//! A skill to save, and its values checked (see `skills.rs`). A kind or a place
//! left out means "keep the old skill's", so a fix to a skill's text cannot
//! widen what it is for; a new skill has to say its kind and is for any place
//! when none is named.

use serde_json::{Map, Value, json};

use crate::error::{Error, Result};
use crate::frontmatter::split;
use crate::skills::{FORS, KINDS, MOST_BODY, STATUSES, Skill, WHEN};

/// The longest "When to use", in characters.
const MOST_WHEN: usize = 300;

/// A skill to save: a new one, or the one with this title.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SkillInput {
    pub title: String,
    /// `skill`, `style` or `memory`; an old skill keeps its own when none is given, a new one needs it.
    pub kind: Option<String>,
    /// Where it applies; an old skill keeps its own when none is given, a new one is for `any`.
    pub for_: Option<Vec<String>>,
    pub body: String,
    /// `active` or `draft`; a new skill is active and an old one keeps its own when none is given.
    pub status: Option<String>,
    pub example: Option<String>,
    /// When to use it, in one line; an old skill keeps its own when none is given.
    pub when: Option<String>,
}

/// A skill's values, checked: every word is one the database knows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CheckedSkill {
    pub title: String,
    pub kind: Option<String>,
    /// None when left out (or empty).
    pub for_: Option<Vec<String>>,
    pub status: Option<String>,
    pub example: Option<String>,
    pub when: Option<String>,
    /// The text, with `\n` line ends and no blank lines around it.
    pub body: String,
}

pub(crate) fn one_of(what: &str, value: &str, allowed: &[&str]) -> Result<String> {
    let word = value.trim().to_lowercase();
    if allowed.contains(&word.as_str()) {
        return Ok(word);
    }
    Err(Error::Invalid(format!(
        "{what} is one of {}; not “{}”",
        allowed.join(", "),
        value.trim()
    )))
}

/// "When to use" checked: one line, or none when it is blank.
pub(crate) fn one_line(when: Option<&str>) -> Result<Option<String>> {
    let line = when
        .unwrap_or_default()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if line.chars().count() > MOST_WHEN {
        return Err(Error::Invalid(format!(
            "“{WHEN}” is one line of at most {MOST_WHEN} characters"
        )));
    }
    Ok((!line.is_empty()).then_some(line))
}

/// The places named, each once; none when none is.
pub(crate) fn places(list: &[String]) -> Result<Option<Vec<String>>> {
    let mut for_: Vec<String> = Vec::new();
    for place in list {
        let place = one_of("For", place, &FORS)?;
        if !for_.contains(&place) {
            for_.push(place);
        }
    }
    Ok((!for_.is_empty()).then_some(for_))
}

/// A page's text without its frontmatter, with `\n` line ends and no blank lines around it.
pub(crate) fn body_of(text: &str) -> String {
    clean(split(text).body)
}

fn clean(text: &str) -> String {
    text.replace("\r\n", "\n").trim().to_owned()
}

impl SkillInput {
    /// The values checked, or why not. Nothing is written for a skill that is refused.
    pub fn checked(&self) -> Result<CheckedSkill> {
        let title = self.title.trim();
        if title.is_empty()
            || title.chars().count() > 200
            || title.contains(['[', ']', '|'])
            || title.chars().any(char::is_control)
        {
            return Err(Error::Invalid(
                "A skill's title is some text on one line, up to 200 characters, without [ ] or |"
                    .to_owned(),
            ));
        }
        let for_ = places(self.for_.as_deref().unwrap_or_default())?;
        let body = clean(&self.body);
        if body.is_empty() {
            return Err(Error::Invalid(
                "A skill needs some text: say what to do, in a few plain lines".to_owned(),
            ));
        }
        if body.len() > MOST_BODY {
            return Err(Error::Invalid(format!(
                "A skill is at most {} KB of text; this one is {} KB. Keep it short, or split it",
                MOST_BODY / 1000,
                body.len() / 1000
            )));
        }
        Ok(CheckedSkill {
            title: title.to_owned(),
            kind: self
                .kind
                .as_deref()
                .map(|k| one_of("Kind", k, &KINDS))
                .transpose()?,
            for_,
            status: self
                .status
                .as_deref()
                .map(|s| one_of("Status", s, &STATUSES))
                .transpose()?,
            example: self
                .example
                .as_deref()
                .map(str::trim)
                .filter(|e| !e.is_empty())
                .map(str::to_owned),
            when: one_line(self.when.as_deref())?,
            body,
        })
    }
}

impl CheckedSkill {
    /// The properties of a new skill: active unless said otherwise, for any place unless said otherwise.
    /// A new skill needs its kind.
    pub fn new_props(&self) -> Result<Map<String, Value>> {
        let Some(kind) = &self.kind else {
            return Err(Error::Invalid(
                "A new skill needs its kind: skill, style or memory".to_owned(),
            ));
        };
        let mut props = Map::new();
        props.insert("Kind".to_owned(), json!(kind));
        props.insert(
            "For".to_owned(),
            json!(self.for_.clone().unwrap_or_else(|| vec!["any".to_owned()])),
        );
        props.insert(
            "Status".to_owned(),
            json!(self.status.as_deref().unwrap_or("active")),
        );
        if let Some(example) = &self.example {
            props.insert("Example".to_owned(), json!(example));
        }
        if let Some(when) = &self.when {
            props.insert(WHEN.to_owned(), json!(when));
        }
        Ok(props)
    }

    fn fields(&self) -> Map<String, Value> {
        let mut props = Map::new();
        if let Some(kind) = &self.kind {
            props.insert("Kind".to_owned(), json!(kind));
        }
        if let Some(for_) = &self.for_ {
            props.insert("For".to_owned(), json!(for_));
        }
        if let Some(status) = &self.status {
            props.insert("Status".to_owned(), json!(status));
        }
        if let Some(example) = &self.example {
            props.insert("Example".to_owned(), json!(example));
        }
        if let Some(when) = &self.when {
            props.insert(WHEN.to_owned(), json!(when));
        }
        props
    }

    /// The properties that differ from `skill`'s, to be written; none when it is as it should be.
    /// What was left out is not in them: the old skill keeps its own.
    pub fn changes_from(&self, skill: &Skill) -> Map<String, Value> {
        let mut changes = self.fields();
        changes.retain(|key, value| {
            let now = match key.as_str() {
                "Kind" => skill.kind.as_ref().map(|k| json!(k)),
                "For" => Some(json!(skill.for_)),
                "Status" => skill.status.as_ref().map(|s| json!(s)),
                WHEN => skill.when.as_ref().map(|w| json!(w)),
                _ => skill.example.as_ref().map(|e| json!(e)),
            };
            now.as_ref() != Some(value)
        });
        changes
    }

    /// Whether `text` (a page's whole text) holds this skill's body already.
    pub fn is_body_of(&self, text: &str) -> bool {
        body_of(text) == self.body
    }
}
