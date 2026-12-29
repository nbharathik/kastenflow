//! Whether an agent could connect: the server is started as the setup line
//! starts it, does its handshake and lists its tools, all within ten seconds,
//! and is stopped again. What is said of it is what the server itself said.

use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{Receiver, RecvTimeoutError, channel};
use std::time::{Duration, Instant};

use kasten_mcp::presence::TEST_CLIENT;
use serde::Serialize;
use serde_json::{Value, json};

use crate::chat::cli::mcp::McpServer;

const LIMIT: Duration = Duration::from_secs(10);
/// The most of the server's own words that are shown.
const MOST_SAID: usize = 300;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ServerTest {
    pub ok: bool,
    pub tools: usize,
    /// A sentence for the person.
    pub message: String,
}

fn failed(message: impl Into<String>) -> ServerTest {
    ServerTest {
        ok: false,
        tools: 0,
        message: message.into(),
    }
}

/// The program that was started, stopped whatever happens.
struct Started(Child);

impl Drop for Started {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn start(server: &McpServer) -> std::io::Result<Started> {
    let mut command = Command::new(&server.command);
    command
        .args(&server.args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // No console window for a moment's check.
        command.creation_flags(0x0800_0000);
    }
    command.spawn().map(Started)
}

/// The lines a pipe gives, read on a thread of their own so that waiting for one can end.
fn lines_of(pipe: impl Read + Send + 'static) -> Receiver<String> {
    let (send, lines) = channel();
    std::thread::spawn(move || {
        for line in BufReader::new(pipe).lines().map_while(Result::ok) {
            if send.send(line).is_err() {
                return;
            }
        }
    });
    lines
}

/// Why no answer came.
#[derive(Debug, PartialEq, Eq)]
enum Silence {
    Late,
    Closed,
}

/// The answer to request `id`; what else the server says meanwhile is passed over.
fn answer(lines: &Receiver<String>, id: u64, until: Instant) -> Result<Value, Silence> {
    loop {
        let left = until.saturating_duration_since(Instant::now());
        let line = lines.recv_timeout(left).map_err(|err| match err {
            RecvTimeoutError::Timeout => Silence::Late,
            RecvTimeoutError::Disconnected => Silence::Closed,
        })?;
        if let Ok(message) = serde_json::from_str::<Value>(&line)
            && message["id"] == json!(id)
        {
            return Ok(message);
        }
    }
}

fn handshake() -> Value {
    json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
        "protocolVersion": "2025-06-18",
        "capabilities": {},
        "clientInfo": {"name": TEST_CLIENT, "version": kasten_core::VERSION},
    }})
}

/// The last thing the server said of why it stopped.
fn last_words(errors: &Receiver<String>) -> String {
    let mut last = String::new();
    // The pipe closes with the server, so this ends; not longer than a moment in any case.
    while let Ok(line) = errors.recv_timeout(Duration::from_millis(500)) {
        if !line.trim().is_empty() {
            last = line;
        }
    }
    let said = last.trim().trim_start_matches("kasten-mcp: ");
    said.chars().take(MOST_SAID).collect()
}

pub fn test_server(server: &McpServer) -> ServerTest {
    test_within(server, LIMIT)
}

fn test_within(server: &McpServer, limit: Duration) -> ServerTest {
    let until = Instant::now() + limit;
    let mut started = match start(server) {
        Ok(started) => started,
        Err(err) => return failed(format!("The server could not be started: {err}")),
    };
    let child = &mut started.0;
    let (Some(mut input), Some(output), Some(errors)) =
        (child.stdin.take(), child.stdout.take(), child.stderr.take())
    else {
        return failed("The server could not be started");
    };
    let (lines, errors) = (lines_of(output), lines_of(errors));
    // A server that has stopped takes nothing more: its silence says so below.
    let mut tell = |message: Value| {
        let _ = writeln!(input, "{message}").and_then(|()| input.flush());
    };
    tell(handshake());
    let listed = answer(&lines, 1, until).and_then(|hello| {
        if hello["result"].is_null() {
            return Ok(hello);
        }
        tell(json!({"jsonrpc": "2.0", "method": "notifications/initialized"}));
        tell(json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}));
        answer(&lines, 2, until)
    });
    match listed {
        Ok(said) => match said["result"]["tools"].as_array().map_or(0, Vec::len) {
            0 => failed("The server started, but it offers no tools"),
            tools => ServerTest {
                ok: true,
                tools,
                message: format!("It works. An agent that connects gets {tools} tools."),
            },
        },
        Err(Silence::Late) => failed(format!(
            "The server started, but did not answer within {} seconds",
            limit.as_secs()
        )),
        Err(Silence::Closed) => match last_words(&errors) {
            words if words.is_empty() => failed("The server stopped before it answered"),
            words => failed(format!("The server stopped: {words}")),
        },
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    fn shell(script: &str) -> McpServer {
        McpServer {
            command: "/bin/sh".to_owned(),
            args: vec!["-c".to_owned(), script.to_owned()],
        }
    }

    #[test]
    fn a_server_that_answers_works_and_its_tools_are_counted() {
        let server = shell(
            r#"read a; echo 'not json'; echo '{"jsonrpc":"2.0","id":1,"result":{"serverInfo":{}}}'
               read b; read c; echo '{"jsonrpc":"2.0","method":"notifications/x"}'
               echo '{"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"a"},{"name":"b"}]}}'; sleep 60"#,
        );
        let begun = Instant::now();
        let told = test_within(&server, Duration::from_secs(5));
        assert!(told.ok && told.tools == 2, "{told:?}");
        assert!(
            begun.elapsed() < Duration::from_secs(5),
            "it is stopped, not waited for"
        );
    }

    #[test]
    fn one_that_does_not_says_why() {
        let stopped = test_within(
            &shell("echo 'kasten-mcp: this vault keeps no history' >&2; exit 2"),
            Duration::from_secs(5),
        );
        assert_eq!(
            stopped.message,
            "The server stopped: this vault keeps no history"
        );
        let silent = test_within(&shell("exec sleep 60"), Duration::from_secs(1));
        assert_eq!(
            silent.message,
            "The server started, but did not answer within 1 seconds"
        );
        let missing = test_server(&McpServer {
            command: "/no/such/program".to_owned(),
            args: vec![],
        });
        assert!(
            missing
                .message
                .starts_with("The server could not be started")
        );
        assert!(!stopped.ok && !silent.ok && !missing.ok);
    }
}
