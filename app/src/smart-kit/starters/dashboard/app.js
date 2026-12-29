// Dashboard: numbers, a chart and a table from the notes with one tag. The tag and
// the property that is counted are settings (smart.yaml), so nothing here needs to
// change to follow other notes. A note can also have "due" (a date).
(function () {
  "use strict";
  const { prop } = kit.ui;
  const DONE = ["done", "complete", "completed", "finished"];
  const dueOf = (n) => kit.dates.dateInfo(prop(n, "due")).iso;

  const stats = kit.components.stat("#stats", { label: "Summary", data: [] });
  const chart = kit.components.donut("#chart", { label: "Notes by status", data: [] });
  const table = kit.components.table("#table", { label: "Notes", limit: 25, onRowClick: (row) => kit.ui.open(row.id), data: [] });

  function draw(notes, page) {
    const group = page.settings.group || "status";
    const name = group.charAt(0).toUpperCase() + group.slice(1);
    const valueOf = (n) => String(prop(n, group, "No " + group));
    const isDone = (n) => DONE.includes(String(prop(n, "status", "")).toLowerCase());
    const counts = {};
    notes.forEach((n) => {
      const v = valueOf(n);
      counts[v] = (counts[v] || 0) + 1;
    });
    const done = notes.filter(isDone).length;
    const soon = notes.filter((n) => {
      const days = kit.dates.daysUntil(dueOf(n));
      return days !== null && days >= 0 && days <= 7 && !isDone(n);
    }).length;
    document.getElementById("h-status").textContent = "By " + group;
    stats.update([
      { label: "Notes", value: notes.length },
      { label: "Done", value: done, hint: kit.format.percent(done / notes.length) },
      { label: "Due this week", value: soon },
    ]);
    chart.setOptions({ label: "Notes by " + group });
    chart.update(Object.keys(counts).map((k) => ({ label: k, value: counts[k] })));
    table.setOptions({ columns: [{ key: "title", label: "Note" }, { key: "group", label: name }, { key: "due", label: "Due", format: (iso) => kit.dates.formatDate(iso) }] });
    table.update(notes.map((n) => ({ id: n.id, title: n.title, group: valueOf(n), due: dueOf(n) })));
  }

  kit.ui.notes({
    tag: "tracked",
    empty: {
      title: "Nothing to count yet",
      text: (tag) => "Tag a note #" + tag + " and give it a status, or make the first one here.",
      add: { label: "Name of the note", example: "My first note", button: "Add note", props: { status: "to do" } },
    },
    draw,
  });
})();
