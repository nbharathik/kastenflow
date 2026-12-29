//! A GitHub that keeps repositories in memory, as far as publishing asks of
//! one: files, trees, commits, branches, Pages. It refuses what GitHub
//! refuses: a branch moved off its line without force, a private repository's
//! pages where the plan has none.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, Mutex, MutexGuard};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::git_host::endpoints::Endpoints;
use crate::git_host::tests::mock::{Mock, Req, Resp, client};
use crate::publish::blob::blob_id;
use crate::publish::hub::Hub;

pub const TOKEN: &str = "tok-secret";

#[derive(Debug, Clone)]
pub struct Commit {
    pub tree: String,
    pub parents: Vec<String>,
    pub message: String,
    pub author: Value,
}

#[derive(Debug, Clone, Default)]
pub struct FakeRepo {
    pub private: bool,
    pub description: Option<String>,
    /// Pages are on, with this source branch.
    pub pages: Option<String>,
    pub blobs: BTreeMap<String, Vec<u8>>,
    /// Path to blob.
    pub trees: BTreeMap<String, BTreeMap<String, String>>,
    pub commits: BTreeMap<String, Commit>,
    pub branches: BTreeMap<String, String>,
    pub tags: BTreeMap<String, String>,
    /// What stands beside the files: `wiki`, `discussions`, `issues` (they
    /// are on), `issue`, `pull` (there is one), `no rights` (to look at the
    /// issues), `silent` (nothing is said).
    pub beside: Vec<&'static str>,
}

impl FakeRepo {
    pub fn commit(
        &mut self,
        tree: BTreeMap<String, String>,
        parents: &[String],
        commit: &Value,
    ) -> String {
        let tree_id = blob_id(format!("tree{tree:?}").as_bytes());
        self.trees.insert(tree_id.clone(), tree);
        self.commit_of(&tree_id, parents, commit)
    }

    fn commit_of(&mut self, tree: &str, parents: &[String], commit: &Value) -> String {
        let n = self.commits.len();
        let id = blob_id(format!("commit{n}{tree}").as_bytes());
        self.commits.insert(
            id.clone(),
            Commit {
                tree: tree.to_owned(),
                parents: parents.to_vec(),
                message: commit["message"].as_str().unwrap_or("").to_owned(),
                author: commit["author"].clone(),
            },
        );
        id
    }

    /// Commits `files` on `main` over what is there, as a person would by hand.
    pub fn push(&mut self, files: &[(&str, &str)]) {
        let before = self.branches.get("main").cloned();
        let mut tree = self.files();
        for (path, text) in files {
            let sha = blob_id(text.as_bytes());
            self.blobs.insert(sha.clone(), text.as_bytes().to_vec());
            tree.insert((*path).to_owned(), sha);
        }
        let parents: Vec<String> = before.into_iter().collect();
        let id = self.commit(tree, &parents, &json!({"message": "by hand"}));
        self.branches.insert("main".into(), id);
    }

    /// The files on `main`.
    pub fn files(&self) -> BTreeMap<String, String> {
        self.branches
            .get("main")
            .map(|id| self.trees[&self.commits[id].tree].clone())
            .unwrap_or_default()
    }

    pub fn bytes(&self, path: &str) -> Vec<u8> {
        self.blobs[&self.files()[path]].clone()
    }

    pub fn text(&self, path: &str) -> String {
        String::from_utf8(self.bytes(path)).unwrap()
    }

    /// Everything the branch leads to, as one text to look for words in.
    pub fn everything(&self) -> String {
        let mut out = String::new();
        let mut next: Vec<String> = self.branches.values().cloned().collect();
        while let Some(id) = next.pop() {
            let commit = &self.commits[&id];
            out.push_str(&format!("{commit:?}\n"));
            for (path, sha) in &self.trees[&commit.tree] {
                out.push_str(path);
                out.push_str(&String::from_utf8_lossy(&self.blobs[sha]));
            }
            next.extend(commit.parents.iter().cloned());
        }
        out
    }
}

/// What GitHub says to "turn Pages on".
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Plan {
    /// Pages from any repository.
    Pro,
    /// Only from a public one.
    Free,
    /// The token may not turn them on.
    NotAllowed,
}

pub struct State {
    pub repos: BTreeMap<String, FakeRepo>,
    pub plan: Plan,
    /// Requests answered with a 500: the method and the end of the path.
    pub broken: Option<(&'static str, &'static str)>,
    /// How often somebody else pushes just before the branch is moved.
    pub others: usize,
    /// Runs once, when the branch has been moved.
    pub then: Option<Box<dyn FnOnce() + Send>>,
    /// What the last build came to.
    pub build: Value,
    /// Whether the site's own address still shows its pages.
    pub up: bool,
}

pub struct Fake {
    pub mock: Mock,
    state: Arc<Mutex<State>>,
}

impl Fake {
    pub fn start(plan: Plan) -> Fake {
        let state = Arc::new(Mutex::new(State {
            repos: BTreeMap::new(),
            plan,
            broken: None,
            others: 0,
            then: None,
            build: json!({"status": "built"}),
            up: true,
        }));
        let inner = Arc::clone(&state);
        let mock = Mock::start(move |req| answer(&mut inner.lock().unwrap(), req));
        Fake { mock, state }
    }

    pub fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap()
    }

    pub fn repo(&self, full: &str) -> FakeRepo {
        self.state().repos[full].clone()
    }

    pub fn add(&self, full: &str, repo: FakeRepo) {
        self.state().repos.insert(full.into(), repo);
    }

    pub fn hub(&self, backups: &[&str]) -> Hub {
        Hub {
            http: client(),
            ep: Endpoints::at(&self.mock.base()),
            token: TOKEN.into(),
            login: "ada".into(),
            backups: backups
                .iter()
                .map(|b| (*b).to_owned())
                .collect::<BTreeSet<_>>(),
            shown_at: Some(format!("{}/shown/", self.mock.base())),
        }
    }

    /// How many requests changed something.
    pub fn writes(&self) -> usize {
        self.mock
            .seen()
            .iter()
            .filter(|r| r.method != "GET")
            .count()
    }
}

fn shown(full: &str, repo: &FakeRepo) -> Value {
    let (owner, name) = full.split_once('/').unwrap();
    let mut shown = crate::git_host::tests::repo(owner, name, repo.private);
    shown["description"] = json!(repo.description);
    shown["default_branch"] = json!("main");
    shown["has_pages"] = json!(repo.pages.is_some());
    if !repo.beside.contains(&"silent") {
        for name in ["wiki", "discussions", "issues"] {
            shown[format!("has_{name}")] = json!(repo.beside.contains(&name));
        }
    }
    shown
}

fn said(status: u16, words: &str) -> Resp {
    Resp::json(status, json!({ "message": words }))
}

fn pages(full: &str, branch: &str) -> Value {
    let (owner, name) = full.split_once('/').unwrap();
    json!({
        "html_url": format!("https://{owner}.github.io/{name}/"),
        "build_type": "legacy",
        "source": {"branch": branch, "path": "/"},
    })
}

fn answer(state: &mut State, req: &Req) -> Resp {
    let route = req.route().to_owned();
    if let Some((method, end)) = state.broken
        && req.method == method
        && route.ends_with(end)
    {
        return said(500, "Something went wrong with tok-secret");
    }
    if route.starts_with("/shown/") {
        assert!(!format!("{req:?}").contains(TOKEN), "a reader has no token");
        return said(if state.up { 200 } else { 404 }, "");
    }
    let body = req.json();
    if (req.method.as_str(), route.as_str()) == ("POST", "/user/repos") {
        let full = format!("ada/{}", body["name"].as_str().unwrap());
        if state.repos.contains_key(&full) {
            return said(422, "name already exists on this account");
        }
        let repo = FakeRepo {
            private: body["private"] == true,
            description: body["description"].as_str().map(str::to_owned),
            ..FakeRepo::default()
        };
        let answer = shown(&full, &repo);
        state.repos.insert(full, repo);
        return Resp::json(201, answer);
    }
    let parts: Vec<&str> = route.trim_start_matches('/').splitn(4, '/').collect();
    let (full, rest) = match parts[..] {
        ["repos", owner, name] => (format!("{owner}/{name}"), ""),
        ["repos", owner, name, rest] => (format!("{owner}/{name}"), rest),
        _ => return said(404, "Not Found"),
    };
    let plan = state.plan;
    let build = state.build.clone();
    let Some(repo) = state.repos.get_mut(&full) else {
        return said(404, "Not Found");
    };
    let empty = repo.branches.is_empty();
    match (req.method.as_str(), rest) {
        ("GET", "") => Resp::json(200, shown(&full, repo)),
        ("PATCH", "") => {
            repo.private = body["private"] == true;
            Resp::json(200, shown(&full, repo))
        }
        ("GET", "issues") if repo.beside.contains(&"no rights") => {
            said(403, "Resource not accessible by personal access token")
        }
        ("GET", "issues") => {
            let there = repo.beside.contains(&"issue").then(|| json!({"number": 1}));
            Resp::json(200, there.into_iter().collect())
        }
        ("GET", "git/matching-refs/pull/") => {
            let there = repo.beside.contains(&"pull");
            let there = there.then(|| json!({"ref": "refs/pull/1/head"}));
            Resp::json(200, there.into_iter().collect())
        }
        ("GET", "commits") if empty => said(409, "Git Repository is empty."),
        ("PUT", path) if path.starts_with("contents/") => {
            let path = &path["contents/".len()..];
            if repo.files().contains_key(path) {
                return said(422, "\"sha\" wasn't supplied.");
            }
            let bytes = STANDARD.decode(body["content"].as_str().unwrap()).unwrap();
            let sha = blob_id(&bytes);
            repo.blobs.insert(sha.clone(), bytes);
            let mut tree = repo.files();
            tree.insert(path.to_owned(), sha);
            let parents: Vec<String> = repo.branches.get("main").cloned().into_iter().collect();
            let id = repo.commit(tree, &parents, &body);
            repo.branches.insert("main".into(), id);
            Resp::json(201, json!({}))
        }
        ("POST", "pages") => match plan {
            Plan::NotAllowed => said(403, "Resource not accessible by personal access token"),
            _ if repo.pages.is_some() => said(409, "GitHub Pages is already enabled."),
            Plan::Free if repo.private => said(
                422,
                "Your current plan does not support GitHub Pages for this repository.",
            ),
            _ => {
                let branch = body["source"]["branch"].as_str().unwrap().to_owned();
                let answer = pages(&full, &branch);
                repo.pages = Some(branch);
                Resp::json(201, answer)
            }
        },
        ("GET", "pages") => match &repo.pages {
            Some(_) if plan == Plan::NotAllowed => said(403, "Resource not accessible"),
            Some(branch) => Resp::json(200, pages(&full, branch)),
            None => said(404, "Not Found"),
        },
        ("GET", "pages/builds/latest") => Resp::json(200, build),
        ("GET", "git/ref/heads/main") => match repo.branches.get("main") {
            Some(id) => Resp::json(200, json!({"object": {"sha": id, "type": "commit"}})),
            None => said(409, "Git Repository is empty."),
        },
        ("GET", "git/matching-refs/heads/") => refs(&repo.branches),
        ("GET", "git/matching-refs/tags/") => refs(&repo.tags),
        ("GET", path) if path.starts_with("git/commits/") => {
            let commit = &repo.commits[&path["git/commits/".len()..]];
            let parents: Vec<Value> = commit.parents.iter().map(|p| json!({"sha": p})).collect();
            Resp::json(
                200,
                json!({"tree": {"sha": commit.tree}, "parents": parents}),
            )
        }
        ("GET", path) if path.starts_with("git/trees/") => {
            let tree = &repo.trees[&path["git/trees/".len()..]];
            let mut list = vec![json!({
                "path": "look", "mode": "040000", "type": "tree", "sha": blob_id(b"x"),
            })];
            list.extend(tree.iter().map(
                |(path, sha)| json!({"path": path, "mode": "100644", "type": "blob", "sha": sha}),
            ));
            Resp::json(200, json!({"tree": list, "truncated": false}))
        }
        ("GET", path) if path.starts_with("git/blobs/") => {
            // GitHub breaks the lines of what it sends.
            let mut text = STANDARD.encode(&repo.blobs[&path["git/blobs/".len()..]]);
            text.insert(text.len().min(4), '\n');
            Resp::json(200, json!({"content": text, "encoding": "base64"}))
        }
        ("POST", "git/blobs") => {
            let bytes = STANDARD.decode(body["content"].as_str().unwrap()).unwrap();
            let sha = blob_id(&bytes);
            repo.blobs.insert(sha.clone(), bytes);
            Resp::json(201, json!({"sha": sha}))
        }
        ("POST", "git/trees") => {
            assert!(body["base_tree"].is_null(), "a new state is whole");
            let mut tree = BTreeMap::new();
            for entry in body["tree"].as_array().unwrap() {
                let sha = entry["sha"].as_str().unwrap();
                if !repo.blobs.contains_key(sha) {
                    return said(422, "tree.sha is not a valid blob");
                }
                tree.insert(entry["path"].as_str().unwrap().to_owned(), sha.to_owned());
            }
            let id = blob_id(format!("tree{tree:?}").as_bytes());
            repo.trees.insert(id.clone(), tree);
            Resp::json(201, json!({"sha": id}))
        }
        ("POST", "git/commits") => {
            let parents: Vec<String> = body["parents"]
                .as_array()
                .unwrap()
                .iter()
                .map(|p| p.as_str().unwrap().to_owned())
                .collect();
            let id = repo.commit_of(body["tree"].as_str().unwrap(), &parents, &body);
            if state.others > 0 {
                state.others -= 1;
                repo.push(&[("other/index.html", "from another computer")]);
            }
            Resp::json(201, json!({"sha": id}))
        }
        ("PATCH", "git/refs/heads/main") => {
            if body["force"] != true {
                return said(422, "Update is not a fast forward");
            }
            repo.branches
                .insert("main".into(), body["sha"].as_str().unwrap().to_owned());
            if let Some(then) = state.then.take() {
                then();
            }
            Resp::json(200, json!({}))
        }
        _ => said(404, "Not Found"),
    }
}

fn refs(refs: &BTreeMap<String, String>) -> Resp {
    Resp::json(200, refs.keys().map(|name| json!({"ref": name})).collect())
}
