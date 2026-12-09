//! The starters a person can make a Studio from. Each is a small, working page written for this
//! app (the app made it, so it is allowed to run as it is made) that an agent can then rewrite. All
//! of them use the smart kit for the theme (`smart://kit/1/`) and read only the Studio's own project.

use super::StudioManifest;

/// The starters: id, name and one line about it. `blank` is what a Studio is made from when no
/// starter is named.
pub const STARTERS: [(&str, &str, &str); 3] = [
    (
        "blank",
        "Blank",
        "An empty page for your agent to build on.",
    ),
    (
        "tasks",
        "Open tasks",
        "The project's open to-dos, each opening its note.",
    ),
    (
        "notes",
        "Recent notes",
        "The project's notes, newest first, with a search box.",
    ),
];

const STYLE: &str = r###"body {
  margin: 0;
  background: var(--color-canvas);
  color: var(--color-ink);
  font: var(--text-14) / 1.5 var(--font-sans);
}
main { max-width: 52rem; margin: 0 auto; padding: 1.5rem; }
.bar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
h1 { font-size: var(--text-20); margin: 0 0 1rem; }
button, input, select {
  font: inherit;
  color: inherit;
  background: var(--color-raised);
  border: 1px solid var(--color-line-strong);
  border-radius: var(--radius-md);
  padding: 0.25rem 0.75rem;
}
button { cursor: pointer; }
button:hover { background: var(--color-hover); }
button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.5rem; }
.task, .note { width: 100%; text-align: left; display: grid; gap: 0.125rem; padding: 0.5rem 0.75rem; box-shadow: var(--shadow-card); }
.meta { color: var(--color-muted); font-size: var(--text-12); }
[role="alert"] { color: var(--color-danger); }
"###;

/// The page: a heading with `bar` (controls) beside it, then `rest`.
fn page(heading: &str, bar: &str, rest: &str) -> String {
    format!(
        r###"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Studio</title>
<link rel="stylesheet" href="smart://kit/1/kit.css">
<link rel="stylesheet" href="style.css">
</head>
<body>
<main>
<header class="bar"><h1 id="title">{heading}</h1>{bar}</header>
{rest}
</main>
<script src="smart://kit/1/kit.js"></script>
<script src="app.js"></script>
</body>
</html>
"###
    )
}

const BLANK_JS: &str = r###"// This page is yours to rewrite. `kasten` is the app's bridge (see the Studio help): reads are
// limited to what manifest.json lists, and nothing here has network access.
kasten.ready().then(function (info) {
  document.documentElement.dataset.theme = info.theme;
});
"###;

const TASKS_BAR: &str = r###"<button id="refresh" type="button">Refresh</button>"###;

const TASKS_REST: &str = r###"<p id="empty" hidden>No open to-dos in this project.</p>
<ul id="tasks"></ul>
<p id="problem" role="alert" hidden></p>"###;

const TASKS_JS: &str = r###"(function () {
  "use strict";
  var list = document.getElementById("tasks");
  var empty = document.getElementById("empty");
  var problem = document.getElementById("problem");
  var title = document.getElementById("title");

  function say(text) {
    problem.textContent = text;
    problem.hidden = !text;
  }

  function render(rows) {
    list.textContent = "";
    empty.hidden = rows.length > 0;
    rows.forEach(function (row) {
      var item = document.createElement("li");
      var open = document.createElement("button");
      open.type = "button";
      open.className = "task";
      var text = document.createElement("span");
      text.textContent = row.text || "(empty to-do)";
      var meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent = row.title + (row.due ? " - due " + row.due : "");
      open.appendChild(text);
      open.appendChild(meta);
      open.addEventListener("click", function () {
        kasten.open(row.id || row.path).catch(function (e) { say(e.message); });
      });
      item.appendChild(open);
      list.appendChild(item);
    });
  }

  function load() {
    say("");
    return kasten.project().then(function (p) {
      if (p && p.title) title.textContent = p.title + ": open tasks";
      return kasten.tasks({ done: false, project: p ? p.slug : undefined });
    }).then(render).catch(function (e) { say(e.message); });
  }

  document.getElementById("refresh").addEventListener("click", load);
  load();
})();
"###;

const NOTES_BAR: &str = r###"<span>
<input id="search" type="search" placeholder="Search" aria-label="Search the notes">
<select id="sort" aria-label="Order">
<option value="updated">Newest first</option>
<option value="title">By title</option>
</select>
</span>"###;

const NOTES_REST: &str = r###"<p id="empty" hidden>No notes to show.</p>
<ul id="notes"></ul>
<p id="problem" role="alert" hidden></p>"###;

const NOTES_JS: &str = r###"(function () {
  "use strict";
  var list = document.getElementById("notes");
  var empty = document.getElementById("empty");
  var problem = document.getElementById("problem");
  var title = document.getElementById("title");
  var search = document.getElementById("search");
  var sortBy = document.getElementById("sort");
  var rows = [];

  function say(text) {
    problem.textContent = text;
    problem.hidden = !text;
  }

  function shown() {
    var q = search.value.trim().toLowerCase();
    var out = rows.filter(function (r) {
      return !q || (r.title + " " + (r.excerpt || "")).toLowerCase().indexOf(q) >= 0;
    });
    if (sortBy.value === "title") out.sort(function (a, b) { return a.title.localeCompare(b.title); });
    return out;
  }

  function render() {
    var found = shown();
    list.textContent = "";
    empty.hidden = found.length > 0;
    found.forEach(function (row) {
      var item = document.createElement("li");
      var open = document.createElement("button");
      open.type = "button";
      open.className = "note";
      var name = document.createElement("strong");
      name.textContent = row.title;
      var excerpt = document.createElement("span");
      excerpt.className = "meta";
      excerpt.textContent = row.excerpt || "";
      open.appendChild(name);
      open.appendChild(excerpt);
      open.addEventListener("click", function () {
        kasten.open(row.id || row.path).catch(function (e) { say(e.message); });
      });
      item.appendChild(open);
      list.appendChild(item);
    });
  }

  search.addEventListener("input", render);
  sortBy.addEventListener("change", function () {
    render();
    kasten.data.set("view", { sort: sortBy.value }).catch(function () {});
  });

  Promise.all([
    kasten.project(),
    kasten.data.get("view").catch(function () { return null; }),
  ]).then(function (all) {
    var p = all[0];
    var view = all[1];
    if (p && p.title) title.textContent = p.title;
    if (view && (view.sort === "title" || view.sort === "updated")) sortBy.value = view.sort;
    return kasten.list({ project: p ? p.slug : undefined });
  }).then(function (found) {
    rows = found || [];
    render();
  }).catch(function (e) { say(e.message); });
})();
"###;

/// The files of the starter `id` for the Studio named `title` in the project folder `folder`, by
/// path inside the project's folder; none when there is no such starter.
pub fn starter_files(id: &str, folder: &str, title: &str) -> Option<Vec<(String, String)>> {
    let manifest = StudioManifest {
        name: title.to_owned(),
        reads: vec![super::Grant {
            project: Some(folder.to_owned()),
            ..super::Grant::default()
        }],
        data: id == "notes",
        ..StudioManifest::default()
    }
    .to_text()
    .ok()?;
    let (html, js) = match id {
        "blank" => (
            page(
                "Empty Studio",
                "",
                "<p>Ask your agent to build this page: it is the files in the app folder of this project.</p>",
            ),
            BLANK_JS,
        ),
        "tasks" => (page("Open tasks", TASKS_BAR, TASKS_REST), TASKS_JS),
        "notes" => (page("Notes", NOTES_BAR, NOTES_REST), NOTES_JS),
        _ => return None,
    };
    Some(vec![
        ("app/index.html".to_owned(), html),
        ("app/style.css".to_owned(), STYLE.to_owned()),
        ("app/app.js".to_owned(), js.to_owned()),
        ("app/manifest.json".to_owned(), manifest),
    ])
}
