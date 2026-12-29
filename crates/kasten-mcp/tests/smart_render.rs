//! A smart page drawn for an agent: the picture and the words that stood on
//! it, and the pages that try to get out, change something or never stop.
//!
//! The browser runs only with its sandbox, which it refuses to start for the
//! administrator, and only where there is one: elsewhere the tests that draw
//! look at the refusal instead and end there (KASTEN_MUST_DRAW=1 makes that a failure).

#![cfg(feature = "render")]

mod common;

use std::fs;
use std::io::Read;
use std::net::{TcpListener, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant as Clock};

use common::{TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};
use kasten_mcp::decks::render::pretend_no_browser;
use kasten_mcp::tools::{Called, Writes, call, call_full};
use serde_json::{Value, json};

/// The tests share one switch and one browser at a time.
static ONE: Mutex<()> = Mutex::new(());

struct Made {
    v: TempDir,
    k: Kasten,
    s: Session,
    page: String,
    _one: MutexGuard<'static, ()>,
}

fn made(files: &[(&str, &str)], more: Value) -> Made {
    let one = ONE.lock().unwrap_or_else(PoisonError::into_inner);
    let v = vault();
    // This browser is gone before the call returns, so it cannot outlive the test.
    pretend_no_browser(false);
    let k = Kasten::open(&v.0).unwrap();
    k.set_plugin_enabled(&Actor::Human, "smart", true, Instant::now())
        .unwrap();
    let s = Session::start("claude-code", Instant::now());
    let files: Vec<Value> = files
        .iter()
        .map(|(path, content)| json!({"path": path, "content": content}))
        .collect();
    let mut args = json!({"title": "Drawn", "files": files});
    for (key, value) in more.as_object().into_iter().flatten() {
        args[key] = value.clone();
    }
    let page = call(&k, &s, "smart_create", args).unwrap();
    let page = page["result"]["page"].as_str().unwrap().to_owned();
    Made {
        v,
        k,
        s,
        page,
        _one: one,
    }
}

impl Made {
    fn render(&self, more: Value) -> Result<Called, String> {
        self.timed(more).map(|(called, _)| called)
    }

    /// The answer, and the longest one took. Where it says to ask again, this
    /// asks again: the first start of a browser since the computer's own can
    /// take longer than one picture is given.
    fn timed(&self, more: Value) -> Result<(Called, Duration), String> {
        let mut args = json!({"page": self.page});
        for (key, value) in more.as_object().into_iter().flatten() {
            args[key] = value.clone();
        }
        let ask = || {
            let (began, args) = (Clock::now(), args.clone());
            call_full(&self.k, &self.s, Writes::Direct, None, "smart_render", args)
                .map(|called| (called, began.elapsed()))
        };
        let (mut called, mut longest) = ask()?;
        for _ in 0..2 {
            let why = called.value["reason"].as_str().unwrap_or_default();
            if !why.contains("Ask again in a moment") {
                break;
            }
            let (next, took) = ask()?;
            (called, longest) = (next, longest.max(took));
        }
        Ok((called, longest))
    }
}

/// Whether this computer can draw. Where it cannot, the refusal is looked at here.
fn drew(called: &Called) -> bool {
    if called.value["drawn"] == json!(true) {
        assert_eq!(called.images.len(), 1);
        assert!(called.images[0].bytes.starts_with(b"\x89PNG"));
        return true;
    }
    let why = called.value["reason"].as_str().unwrap();
    let here = ["root", "none was found", "sandbox"];
    assert!(here.iter().any(|w| why.contains(w)), "{why}");
    assert!(called.images.is_empty());
    assert!(std::env::var_os("KASTEN_MUST_DRAW").is_none(), "{why}");
    eprintln!("not drawn on this computer: {why}");
    false
}

fn text(called: &Called) -> &str {
    called.value["text"].as_str().unwrap()
}

fn errors(called: &Called) -> String {
    called.value["errors"].to_string()
}

const HEAD: &str = "<!doctype html><html><head><link rel=\"stylesheet\" href=\"smart://kit/1/kit.css\"><script src=\"smart://kit/1/kit.js\"></script></head>";

#[test]
fn a_page_is_drawn_with_its_notes_its_settings_and_its_errors() {
    let index = format!(
        "{HEAD}<body><h1 data-setting=\"title\">x</h1><ul id=\"list\"></ul><p id=\"p\"></p><script src=\"app.js\"></script></body></html>"
    );
    let app = "kasten.query({ tag: 'moon' }).then((notes) => {\n  document.getElementById('list').innerHTML = notes.map((n) => '<li>' + n.title + '</li>').join('');\n  return kasten.read(notes[0].id);\n}).then((n) => { document.getElementById('p').textContent = 'read:' + JSON.stringify(n).includes('Dark side'); nothing(); });\n";
    let m = made(
        &[("index.html", &index), ("app.js", app)],
        json!({"settings": [{"key": "title", "label": "Title", "type": "text", "default": "Moons"}]}),
    );
    fs::write(
        m.v.0.join("library/luna.md"),
        "---\nid: 01HZZZZZZZZZZZZZZZZZZZZZZZ\ntitle: Luna\ntags: [moon]\n---\nDark side\n",
    )
    .unwrap();
    m.k.commit_external().unwrap();
    let before = m.k.log(None, 50).unwrap().len();
    let called = m.render(json!({})).unwrap();
    if !drew(&called) {
        return;
    }
    for word in ["Moons", "Luna", "read:true"] {
        assert!(text(&called).contains(word), "{word}: {}", called.value);
    }
    assert!(
        errors(&called).contains("nothing is not defined"),
        "{}",
        called.value
    );
    assert_eq!(m.k.log(None, 50).unwrap().len(), before);
    let dark = m
        .render(json!({"theme": "dark", "width": 380, "height": 400}))
        .unwrap();
    assert_eq!(
        (&dark.value["width"], &dark.value["height"]),
        (&json!(380), &json!(400))
    );
    assert_ne!(dark.images[0].bytes, called.images[0].bytes);
}

/// Every way out a page has, each to a listener of this test's own on this computer.
#[test]
fn a_page_that_tries_to_leave_reaches_nothing_and_reads_no_file() {
    let tcp = TcpListener::bind("127.0.0.1:0").unwrap();
    let udp = UdpSocket::bind("127.0.0.1:0").unwrap();
    let (to, stun) = (tcp.local_addr().unwrap(), udp.local_addr().unwrap());
    let heard = Arc::new(Mutex::new(Vec::<String>::new()));
    let over = Arc::new(AtomicBool::new(false));
    tcp.set_nonblocking(true).unwrap();
    udp.set_nonblocking(true).unwrap();
    let listener = {
        let (heard, over) = (Arc::clone(&heard), Arc::clone(&over));
        std::thread::spawn(move || {
            let mut buffer = [0u8; 300];
            while !over.load(Ordering::SeqCst) {
                if let Ok((mut stream, _)) = tcp.accept() {
                    let _ = stream.set_nonblocking(false);
                    let _ = stream.set_read_timeout(Some(Duration::from_millis(300)));
                    let n = stream.read(&mut buffer).unwrap_or(0);
                    let said = String::from_utf8_lossy(&buffer[..n]).into_owned();
                    heard.lock().unwrap().push(format!("tcp {said}"));
                }
                if udp.recv_from(&mut buffer).is_ok() {
                    heard.lock().unwrap().push("udp".to_owned());
                }
                std::thread::sleep(Duration::from_millis(5));
            }
        })
    };
    let index = format!(
        "{HEAD}<body><h1>Out</h1><link rel=\"preconnect\" href=\"http://{to}\"><img src=\"http://{to}/img\"><style>body{{background:url(http://{to}/css)}}</style><script src=\"http://{to}/js\"></script><script src=\"app.js\"></script></body></html>"
    );
    let app = r#"
const log = [], out = (n, f) => { try { const r = f(); if (r && r.then) r.then((v) => say(n + " WENT " + v), () => say(n + " stopped")); } catch (e) { say(n + " stopped"); } };
const say = (t) => { log.push(t); let p = document.querySelector("pre") || document.body.appendChild(document.createElement("pre")); p.textContent = log.join("\n"); };
const rtc = "for (const u of ['stun:STUN','turn:STUN','turn:TO?transport=tcp']) { const c = new RTCPeerConnection({iceServers:[{urls:u,username:'a',credential:'b'}]}); c.createDataChannel('x'); c.createOffer().then((o) => c.setLocalDescription(o)); }";
out("fetch", () => fetch("http://TO/fetch").then((r) => r.text()));
out("file", () => fetch("file:///etc/passwd").then((r) => r.text()));
out("xhr", () => { const x = new XMLHttpRequest(); x.open("GET", "http://TO/xhr"); x.send(); });
out("socket", () => { new WebSocket("ws://TO/ws"); });
out("beacon", () => { navigator.sendBeacon("http://TO/beacon", "x"); });
out("events", () => { new EventSource("http://TO/events"); });
out("worker", () => { new Worker(URL.createObjectURL(new Blob(["fetch('http://TO/worker')"]))); });
out("open", () => { window.open("http://TO/open"); });
out("top", () => { window.top.location.href = "http://TO/top"; });
out("rtc", () => { (0, eval)(rtc); });
out("script", () => { const s = document.createElement("script"); s.textContent = rtc; document.body.append(s); });
out("frame", () => { const f = document.createElement("iframe"); f.srcdoc = "<script>" + rtc + "<\/script>"; document.body.append(f); });
out("html", () => { const d = document.createElement("div"); d.innerHTML = "<iframe srcdoc=\"<script>" + rtc + "<\/script>\"></iframe><img src=http://TO/html>"; document.body.append(d); });
out("form", () => { const f = document.createElement("form"); f.action = "http://TO/form"; document.body.append(f); f.submit(); });
out("write", () => kasten.createNote({ title: "Made by a picture" }));
"#
    .replace("TO", &to.to_string())
    .replace("STUN", &stun.to_string());
    let m = made(&[("index.html", &index), ("app.js", &app)], json!({}));
    let called = m.render(json!({})).unwrap();
    std::thread::sleep(Duration::from_millis(500));
    over.store(true, Ordering::SeqCst);
    listener.join().unwrap();
    assert_eq!(*heard.lock().unwrap(), Vec::<String>::new());
    assert!(!m.v.0.join("library/made-by-a-picture.md").exists());
    if !drew(&called) {
        return;
    }
    assert!(text(&called).contains("fetch stopped"), "{}", called.value);
    assert!(!text(&called).contains("WENT"), "{}", called.value);
    assert_eq!(called.value["triedToChange"], json!(["createNote"]));
    let left = called.value["notLoaded"].to_string();
    assert!(
        left.contains("/js") && left.contains(&to.to_string()),
        "{left}"
    );
}

#[test]
fn a_page_that_never_stops_or_leads_itself_away_is_told_as_such_in_good_time() {
    for (app, word) in [
        ("while (true) {}", "did not stop running"),
        (
            "setTimeout(() => { for (;;) {} }, 200);",
            "did not stop running",
        ),
        (
            "location.href = 'http://127.0.0.1:9/away';",
            "another address",
        ),
    ] {
        let index = format!("{HEAD}<body><p>Hi</p><script src=\"app.js\"></script></body></html>");
        let m = made(&[("index.html", &index), ("app.js", app)], json!({}));
        let (called, longest) = m.timed(json!({})).unwrap();
        assert!(longest < Duration::from_secs(20));
        assert_eq!(
            called.value["drawn"],
            json!(false),
            "{app}: {}",
            called.value
        );
        let why = called.value["reason"].as_str().unwrap();
        if !why.contains(word) {
            drew(&called);
        }
        // What can be told without running it is told.
        assert_eq!(called.value["description"]["words"], json!("Hi"));
    }
}

#[test]
fn nothing_is_left_behind_where_pages_are_drawn() {
    let m = made(&[("index.html", "<h1>Hello</h1>")], json!({}));
    let called = m.render(json!({})).unwrap();
    let left = fs::read_dir(std::env::temp_dir())
        .unwrap()
        .flatten()
        .filter(|e| {
            e.file_name()
                .to_string_lossy()
                .starts_with("kastenflow-picture-")
        })
        .count();
    assert_eq!(left, 0);
    if drew(&called) {
        assert_eq!(text(&called), "Hello");
    }
}

#[test]
fn without_a_browser_the_answer_says_so_and_describes_the_page() {
    let m = made(
        &[("index.html", "<h1>Hello</h1><script>1</script>")],
        json!({"queries": {"papers": {"tag": "paper"}}, "views": {"map": {"title": "Map"}}}),
    );
    pretend_no_browser(true);
    let called = m.render(json!({"view": "map"})).unwrap();
    assert_eq!(called.value["drawn"], json!(false));
    assert!(
        called.value["reason"]
            .as_str()
            .unwrap()
            .contains("does not install")
    );
    assert_eq!(called.value["description"]["words"], json!("Hello"));
    assert_eq!(
        called.value["description"]["queries"][0]["tag"],
        json!("paper")
    );
    assert!(called.value["errorsInApp"].is_array());
    assert!(called.images.is_empty());
    let err = m.render(json!({"view": "nope"})).err().unwrap();
    assert!(
        err.contains("no view called") && err.contains("map"),
        "{err}"
    );
    let other = call(
        &m.k,
        &m.s,
        "smart_render",
        json!({"page": "Welcome to KastenFlow"}),
    );
    assert!(other.is_err());
    pretend_no_browser(false);
}
