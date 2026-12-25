// Status board: the notes with the tag as cards, in columns by their "status". Drag a
// card, or use the menu on it, and the note's status changes. The columns are a
// setting; a status that is none of them is shown in a column of its own.
(function () {
  "use strict";
  const { prop } = kit.ui;
  const add = document.getElementById("add");
  let page = null;

  const board = kit.components.kanban("#board", {
    label: "Board",
    data: [],
    limit: 20,
    emptyColumn: "Drop a card here.",
    onMove: (item, status) => page.update(item.source, { status: status || null }),
  });

  /** The columns asked for: names with commas between them, each once. */
  function columnsOf(settings) {
    const names = String(settings.columns || "To do, Doing, Done").split(",").map((s) => s.trim()).filter(Boolean);
    return names.filter((name, i) => names.findIndex((n) => n.toLowerCase() === name.toLowerCase()) === i);
  }

  function noteLine(n) {
    const due = kit.dates.dateInfo(prop(n, "due"));
    return [prop(n, "owner"), due.iso ? "Due " + kit.dates.formatDate(due.iso, { format: { year: undefined } }) : null].filter(Boolean).join(" · ");
  }

  page = kit.ui.notes({
    tag: "task",
    empty: {
      title: "No cards yet",
      text: (tag) => "Tag a note #" + tag + ", or make the first card here. Its column is the note's status.",
      add: { label: "Name of the card", example: "My first task", button: "Add card" },
    },
    draw(notes, live) {
      const columns = columnsOf(live.settings);
      board.setOptions({ columns, otherLabel: notes.some((n) => prop(n, "status") && !columns.some((c) => c.toLowerCase() === String(prop(n, "status")).toLowerCase())) ? "Other" : "No status" });
      board.update(notes.map((n) => ({ id: n.id, title: n.title, status: prop(n, "status", ""), note: noteLine(n), source: n })));
      kit.render(add, live.addView({ label: "Add a card", props: { status: columns[0] } }));
    },
  });
})();
