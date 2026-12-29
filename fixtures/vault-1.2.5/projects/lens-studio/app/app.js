(function () {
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
