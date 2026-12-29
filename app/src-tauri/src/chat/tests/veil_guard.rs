//! Every text the app sends to an AI goes through one place, chat/veil. These
//! tests read the app's own sources: a new request to a model, an embedding
//! service or an agent's program that goes round it fails here, so it is a
//! decision and never a slip.

use std::fs;
use std::path::{Path, PathBuf};

/// Where each way out is used, how often, and why that is right.
const WAYS_OUT: [(&str, &str, usize); 19] = [
    // The one place that asks a model.
    ("chat/veil/mod.rs", ".reply(", 1),
    // "Test connection" asks for one word and sends nothing of the vault.
    ("chat/check.rs", ".reply(", 2),
    // An answer put together from what came in: nothing goes out.
    ("chat/http/reply.rs", ".reply(", 4),
    ("chat/http_wait.rs", ".reply(", 5),
    // The one place that says what may leave (texts, and words for an agent).
    ("chat/veil/mod.rs", "Sendable(", 3),
    // The provider's request (what `.reply(` came with), signing in to ChatGPT, embeddings, GitHub.
    ("chat/http.rs", ".post(", 6),
    ("chat/chatgpt/oauth.rs", ".post(", 1),
    ("meaning/mod.rs", ".post(", 1),
    ("git_host/github.rs", ".post(", 1),
    // Vectors take `Sendable` texts only.
    ("meaning/mod.rs", ".embed(", 2),
    // An agent's program: asked its version (detect), and sent what `for_agent` gives.
    ("chat/cli/detect.rs", "Process::start(", 1),
    // Asks a local server about a model; only the model's name goes.
    ("chat/local/ask.rs", ".post(", 1),
    ("chat/local/found.rs", ".post(", 1),
    ("chat/threads/cli_run.rs", "Process::start(", 1),
    ("chat/threads/cli_run.rs", "veil::for_agent(", 1),
    // An automation's chat: a turn counts what goes out, inside `veil::ask`.
    ("automations/engines/chat.rs", ".reply(", 1),
    // An automation's agent: started in an empty folder, and sent what `for_agent` gives.
    ("automations/engines/program.rs", "Process::start(", 1),
    ("automations/engines/program.rs", "veil::for_agent(", 1),
    // Chips become text in one place, which looks first whether they are hidden.
    ("chat/context.rs", " parts(kasten, session,", 1),
];

const MARKS: [&str; 7] = [
    ".reply(",
    "Sendable(",
    ".post(",
    ".embed(",
    "Process::start(",
    "veil::for_agent(",
    " parts(kasten, session,",
];

fn sources(folder: &Path, out: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(folder).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        if name == "tests" || name.ends_with("tests.rs") {
            continue;
        }
        if path.is_dir() {
            sources(&path, out);
        } else if name.ends_with(".rs") {
            out.push(path);
        }
    }
}

fn src() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src")
}

fn code(file: &Path) -> String {
    let text = fs::read_to_string(file).unwrap().replace("\r\n", "\n");
    text.split("#[cfg(test)]\nmod ")
        .next()
        .unwrap_or_default()
        .to_owned()
}

/// The kinds of chip `context.rs` knows.
pub(super) fn kinds() -> Vec<String> {
    let text = code(&src().join("chat/context.rs"));
    let arms = text.split("match chip.kind.as_str() {").nth(1).unwrap();
    let arms = arms.split("other =>").next().unwrap();
    arms.lines()
        .filter_map(|line| line.trim().strip_prefix('"')?.split_once("\" =>"))
        .map(|(kind, _)| kind.to_owned())
        .collect()
}

#[test]
fn nothing_goes_to_an_ai_round_the_veil() {
    let mut files = Vec::new();
    sources(&src(), &mut files);
    assert!(files.len() > 150, "the sources are where this test looks");
    let mut found = Vec::new();
    for file in &files {
        let text = code(file);
        let name = file
            .strip_prefix(src())
            .unwrap()
            .to_str()
            .unwrap()
            .replace('\\', "/");
        for mark in MARKS {
            let times = text.matches(mark).count();
            if times > 0 {
                found.push((name.clone(), mark, times));
            }
        }
    }
    found.sort();
    let mut named: Vec<(String, &str, usize)> = WAYS_OUT
        .iter()
        .map(|(file, mark, times)| ((*file).to_owned(), *mark, *times))
        .collect();
    named.sort();
    assert_eq!(
        found, named,
        "a way to an AI that is not on the list: send it through chat/veil, then name it here"
    );
}

#[test]
fn vectors_are_made_and_found_as_an_ai_sees_the_vault() {
    let text = code(&src().join("meaning/mod.rs"));
    let lines: Vec<&str> = text.lines().collect();
    for op in [
        "kasten.to_embed(",
        "kasten.nearest(",
        "kasten.embed_status(",
    ] {
        let at: Vec<usize> = (0..lines.len())
            .filter(|&i| lines[i].contains(op))
            .collect();
        assert!(!at.is_empty(), "{op}");
        for i in at {
            assert!(
                lines[i].contains("for_ai("),
                "{op} outside for_ai: {}",
                lines[i]
            );
        }
    }
}

#[test]
fn what_an_action_and_the_editor_send_say_which_page_they_are_from() {
    for file in ["chat/write.rs", "chat/actions/context.rs"] {
        assert!(
            code(&src().join(file)).contains("veil::refuse_text("),
            "{file}"
        );
    }
    for file in ["chat/threads/send.rs", "chat/threads/cli.rs"] {
        assert!(
            code(&src().join(file)).contains("may_go(&kasten, &request)?"),
            "{file}"
        );
    }
}
