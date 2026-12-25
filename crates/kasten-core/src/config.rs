//! `.kasten/config.yaml`: the vault's name, the format it is written in,
//! backup remote, agent guardrail limits, AI endpoints and the journal's
//! template
//! (docs/vault-format.md). Missing keys take their defaults;
//! unknown keys are ignored. API keys never live here. A file that does not
//! read is never written over: it is kept beside the new one.

use std::fs;
use std::io;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::atomic::write_atomic;
use crate::error::{Error, Result};

/// The vault format this Kasten writes (docs/vault-format.md). A vault
/// written in a newer one is not opened, so an older app cannot damage it.
pub const FORMAT: u32 = 1;

/// Vaults from before formats were numbered.
fn first_format() -> u32 {
    1
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    pub name: String,
    /// The vault format the files follow.
    #[serde(default = "first_format")]
    pub format: u32,
    pub git: GitConfig,
    pub guardrails: Guardrails,
    pub ai: AiConfig,
    /// The template new journal days start from, by name
    /// (`templates/<name>.md`); none, or one that is not there, means
    /// `journal`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub journal_template: Option<String>,
    /// The language of every page that names none (`da`, `en-GB`); none until a person picks
    /// one. What is no language is read as none and never written.
    #[serde(skip_serializing_if = "Option::is_none", deserialize_with = "language")]
    pub language: Option<String>,
    /// Which plugins are on; left out of the file until set.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plugins: Option<crate::config_keys::PluginsConfig>,
    /// How much agents may change without asking; left out until set.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agents: Option<crate::config_keys::AgentsConfig>,
    /// How the backup brings in other computers' changes; left out until set.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub backup: Option<crate::backup::BackupConfig>,
}

/// A language tag, or none for anything else: a wrong value here never makes the whole file unreadable.
fn language<'de, D: serde::Deserializer<'de>>(
    from: D,
) -> std::result::Result<Option<String>, D::Error> {
    let value = Option::<serde_json::Value>::deserialize(from)?;
    Ok(value
        .as_ref()
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|tag| crate::ops::is_language(tag))
        .map(str::to_owned))
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct GitConfig {
    /// URL of the private backup remote; none means no pushes.
    pub remote: Option<String>,
    /// Push this long after the last commit.
    pub push_delay_seconds: u64,
    /// And at least this often while there is something to push.
    pub push_interval_minutes: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Guardrails {
    /// An agent edit removing more than this share of a note's text becomes a proposal.
    pub max_removed_fraction: f64,
    /// Notes one agent session may change in ten minutes before writes become proposals.
    pub max_notes_per_session_10min: u32,
    /// Trash ops per session before they become proposals.
    pub max_trash_per_session: u32,
    /// Board nodes one edit may remove before it becomes a proposal.
    pub max_board_nodes_removed: u32,
    /// Slides one agent session may take out of decks (remove, or leave with
    /// nothing on them) in ten minutes before its changes become proposals.
    /// A trusted session is held to this too; deleting a deck always waits.
    pub max_slides_removed: u32,
    /// Largest single agent write; larger ones are refused.
    pub max_write_bytes: u64,
    /// Largest picture or file an agent may add to `assets/`; a bigger one is refused.
    pub max_asset_bytes: u64,
    /// Pictures one agent session may add in ten minutes; past this they are refused.
    pub max_assets_per_session_10min: u32,
    /// Bytes of pictures one agent session may add in ten minutes; past this they are refused.
    pub max_asset_bytes_per_session_10min: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct AiConfig {
    pub providers: Vec<Provider>,
    /// Search by meaning, once chosen.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub embeddings: Option<Embeddings>,
}

/// The provider (an OpenAI-compatible one) and model that turn notes into
/// vectors for search by meaning.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Embeddings {
    pub provider: String,
    pub model: String,
}

/// An AI endpoint for chat. The key is in the OS keychain under `name`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Provider {
    pub name: String,
    /// `anthropic`, `openai` (any OpenAI-compatible endpoint, such as vLLM) or `chatgpt`
    /// (a ChatGPT sign-in: no address and no key, kept by the app).
    pub kind: String,
    pub base_url: String,
    pub model: String,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            name: "Kasten".to_owned(),
            format: FORMAT,
            git: GitConfig::default(),
            guardrails: Guardrails::default(),
            ai: AiConfig::default(),
            journal_template: None,
            language: None,
            plugins: None,
            agents: None,
            backup: None,
        }
    }
}

impl Default for GitConfig {
    fn default() -> Self {
        GitConfig {
            remote: None,
            push_delay_seconds: 30,
            push_interval_minutes: 60,
        }
    }
}

impl Default for Guardrails {
    fn default() -> Self {
        Guardrails {
            max_removed_fraction: 0.4,
            max_notes_per_session_10min: 25,
            max_trash_per_session: 5,
            max_board_nodes_removed: 10,
            max_slides_removed: 3,
            max_write_bytes: 204_800,
            max_asset_bytes: 10 * 1024 * 1024,
            max_assets_per_session_10min: 30,
            max_asset_bytes_per_session_10min: 50 * 1024 * 1024,
        }
    }
}

pub const CONFIG_PATH: &str = ".kasten/config.yaml";

/// Whether a config file with these bytes holds nothing at all, not even a
/// comment.
pub(crate) fn is_blank(bytes: &[u8]) -> bool {
    std::str::from_utf8(bytes)
        .is_ok_and(|text| text.trim_start_matches('\u{feff}').trim().is_empty())
}

impl Config {
    /// The vault's config, or the defaults when it has none. `Error::Invalid`
    /// says that the file is damaged, `Error::Io` that it could not be read
    /// now, also after waiting a moment for a program that has it locked.
    pub fn load(root: &Path) -> Result<Config> {
        Config::from_file(crate::in_use::read_if_there(&root.join(CONFIG_PATH)))
    }

    /// `load` without waiting, for a look that is taken again and again.
    pub(crate) fn look(root: &Path) -> Result<Config> {
        Config::from_file(crate::atomic::read_if_there(&root.join(CONFIG_PATH)))
    }

    fn from_file(read: io::Result<Option<Vec<u8>>>) -> Result<Config> {
        match read {
            Ok(Some(bytes)) => Config::parse(&bytes),
            Ok(None) => Ok(Config::default()),
            Err(err) => Err(in_the_way(&err)),
        }
    }

    /// The config a file with these bytes holds.
    pub(crate) fn parse(bytes: &[u8]) -> Result<Config> {
        let text = std::str::from_utf8(bytes)
            .map_err(|_| Error::Invalid(format!("{CONFIG_PATH}: it is not a text file")))?;
        if text.trim().is_empty() {
            return Ok(Config::default());
        }
        serde_saphyr::from_str(text).map_err(|e| {
            // Where and what, without the lines of the file it quotes below.
            let why = e.to_string();
            let why = why.lines().next().unwrap_or_default();
            let why = why.strip_prefix("error: ").unwrap_or(why);
            Error::Invalid(format!("{CONFIG_PATH}: {why}"))
        })
    }

    /// The format a config file names on a line of its own, for a file that
    /// does not read as a whole.
    pub(crate) fn named_format(root: &Path) -> Option<u32> {
        let bytes = fs::read(root.join(CONFIG_PATH)).ok()?;
        String::from_utf8_lossy(&bytes).lines().find_map(|line| {
            let value = line.strip_prefix("format:")?.trim();
            let end = value.find(|c: char| !c.is_ascii_digit());
            value[..end.unwrap_or(value.len())].parse().ok()
        })
    }

    /// Writes the config. The old file's comments, the keys this version does
    /// not know and the order of the keys stay wherever the value is the same
    /// (`config_merge`). One that is damaged, or written in a way that cannot be
    /// changed key by key, is kept beside the new one, and the vault path of
    /// that copy is returned; one that cannot be read now, or that a newer
    /// version wrote, is an error and stays as it is.
    pub fn save(&self, root: &Path) -> Result<Option<String>> {
        let yaml = serde_saphyr::to_string(self).map_err(|e| Error::Invalid(e.to_string()))?;
        let path = root.join(CONFIG_PATH);
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let old = crate::in_use::read_if_there(&path).map_err(|err| in_the_way(&err))?;
        let Some(old) = old else {
            write_atomic(&path, yaml.as_bytes())?;
            return Ok(None);
        };
        match Config::parse(&old) {
            Ok(before) if before.format > FORMAT => Err(Error::Invalid(format!(
                "{CONFIG_PATH} was made by a newer version of KastenFlow (format {}), so it was left as it is. Update KastenFlow to change the settings",
                before.format
            ))),
            Ok(_)
                if let Some(merged) =
                    crate::config_merge::merge(&String::from_utf8_lossy(&old), &yaml) =>
            {
                write_atomic(&path, merged.as_bytes())?;
                Ok(None)
            }
            _ => {
                let copy = crate::keep_aside(&path, &old)?;
                write_atomic(&path, yaml.as_bytes())?;
                let name = copy.file_name().unwrap_or_default().to_string_lossy();
                Ok(Some(format!(".kasten/{name}")))
            }
        }
    }
}

/// `err` with the name of the file it is about. It stays an `Error::Io`.
fn in_the_way(err: &io::Error) -> Error {
    io::Error::new(
        err.kind(),
        format!("{CONFIG_PATH} could not be read: {err}"),
    )
    .into()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_dev_vault_config_and_fills_defaults() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/dev-vault");
        let config = Config::load(&root).unwrap();
        assert_eq!(config.name, "Dev vault");
        assert_eq!(config.git.remote, None);
        assert_eq!(config.guardrails, Guardrails::default());
        assert!(config.ai.providers.is_empty());
        assert_eq!(config.ai.embeddings, None);
        let partial: Config =
            serde_saphyr::from_str("name: X\nguardrails:\n  max_trash_per_session: 2\n").unwrap();
        assert_eq!(partial.guardrails.max_trash_per_session, 2);
        assert_eq!(partial.guardrails.max_write_bytes, 204_800);
        assert_eq!(partial.git.push_delay_seconds, 30);
    }

    #[test]
    fn a_file_that_does_not_read_is_said_in_one_line() {
        let said = Config::parse(b"name: [x\n").unwrap_err().to_string();
        assert!(
            said.starts_with(".kasten/config.yaml: line 1 column "),
            "{said}"
        );
        assert!(!said.contains('\n'), "{said}");
    }

    #[test]
    fn save_keeps_comments_and_unknown_top_level_keys() {
        let dir = std::env::temp_dir().join(format!("kasten-config-keep-{}", std::process::id()));
        fs::create_dir_all(dir.join(".kasten")).unwrap();
        let old = "# my notes\nname: Notes # the title\nfuture:\n  deep: [1, 2]\nplugins:\n  latex: true\n  new_one: yes\n";
        fs::write(dir.join(CONFIG_PATH), old).unwrap();
        let mut config = Config::load(&dir).unwrap();
        config.save(&dir).unwrap();
        let first = fs::read_to_string(dir.join(CONFIG_PATH)).unwrap();
        assert!(
            first.starts_with(
                "# my notes\nname: Notes # the title\nfuture:\n  deep: [1, 2]\nplugins:\n"
            ),
            "{first}"
        );
        config.journal_template = Some("daily".into());
        config.save(&dir).unwrap();
        let second = fs::read_to_string(dir.join(CONFIG_PATH)).unwrap();
        assert!(
            second.contains("# the title") && second.contains("deep: [1, 2]"),
            "{second}"
        );
        assert!(second.contains("journal_template: daily"), "{second}");
        assert_eq!(Config::load(&dir).unwrap(), config);
        config.save(&dir).unwrap();
        assert_eq!(fs::read_to_string(dir.join(CONFIG_PATH)).unwrap(), second);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_language_is_a_tag_or_nothing() {
        let named = |yaml: &str| Config::parse(yaml.as_bytes()).unwrap().language;
        assert_eq!(named("name: X\nlanguage: da\n").as_deref(), Some("da"));
        assert_eq!(named("language: zh-Hant\n").as_deref(), Some("zh-Hant"));
        for none in [
            "name: X\n",
            "language:\n",
            "language: 7\n",
            "language: da dk\n",
            "language: [da]\n",
        ] {
            assert_eq!(named(none), None, "{none}");
        }
        let text = serde_saphyr::to_string(&Config::default()).unwrap();
        assert!(!text.contains("language"), "left out until set");
    }

    #[test]
    fn writes_what_it_reads() {
        let dir = std::env::temp_dir().join(format!("kasten-config-{}", std::process::id()));
        let mut config = Config::default();
        config.git.remote = Some("git@example.org:me/notes.git".into());
        config.ai.providers.push(Provider {
            name: "claude".into(),
            kind: "anthropic".into(),
            base_url: "https://api.anthropic.com".into(),
            model: "model-small".into(),
        });
        config.save(&dir).unwrap();
        assert_eq!(Config::load(&dir).unwrap(), config);
        assert!(
            !fs::read_to_string(dir.join(".kasten/config.yaml"))
                .unwrap()
                .contains("embeddings"),
            "left out until chosen"
        );
        config.ai.embeddings = Some(Embeddings {
            provider: "openai".into(),
            model: "text-embedding-3-small".into(),
        });
        config.save(&dir).unwrap();
        assert_eq!(Config::load(&dir).unwrap(), config);
        let _ = fs::remove_dir_all(&dir);
    }
}
