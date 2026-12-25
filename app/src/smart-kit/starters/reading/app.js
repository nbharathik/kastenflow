// Reading list: the notes with the tag on three shelves. Each note can have "status"
// (Reading, To read or Read), "author", "page" and "pages" (how far you are) and
// "rating" (1 to 5). Moving a book or typing a page changes the note.
(function () {
  "use strict";
  const { h } = kit;
  const { prop } = kit.ui;
  const content = document.getElementById("content");
  const SHELVES = ["Reading", "To read", "Read"];
  const SHOWN = 8;
  const open = {};

  /** The shelf a note is on; a status in other words lands on the nearest one. */
  function shelfOf(note) {
    const status = String(prop(note, "status", "")).trim().toLowerCase();
    if (["read", "done", "finished"].includes(status)) return "Read";
    return ["reading", "doing", "in progress"].includes(status) ? "Reading" : "To read";
  }

  function progress(note, page) {
    const total = Number(prop(note, "pages", 0));
    const at = Number(prop(note, "page", 0));
    const set = (e) => {
      const n = Math.max(0, Math.round(Number(e.target.value)));
      if (isFinite(n) && n !== at) page.update(note, { page: total ? Math.min(total, n) : n });
    };
    const input = h("input", { type: "number", min: 0, max: total || null, value: String(at), "aria-label": "Page of " + note.title, onChange: set });
    return h("div.far", {}, total ? kit.ui.meterView(at / total, note.title + ", how far") : h("span"), h("span", {}, "Page ", input, total ? " of " + kit.format.number(total) : ""));
  }

  function book(note, shelf, page) {
    const rating = Math.max(0, Math.min(5, Math.round(Number(prop(note, "rating", 0))) || 0));
    const by = [prop(note, "author"), shelf === "Read" && rating ? h("span.stars", { role: "img", "aria-label": rating + " of 5" }, "★".repeat(rating)) : null].filter(Boolean);
    return h(
      "li.book",
      { key: note.id },
      h("div", {}, h("button.kit-link", { type: "button", onClick: () => kit.ui.open(note.id) }, note.title), by.length ? h("div.by", {}, by[0], by[1] ? [" ", by[1]] : null) : null),
      h(
        "select.shelf",
        { "aria-label": "Shelf of " + note.title, onChange: (e) => page.update(note, { status: e.target.value }) },
        SHELVES.map((s) => h("option", { value: s, selected: s === shelf }, s)),
      ),
      shelf === "Reading" ? progress(note, page) : null,
    );
  }

  function draw(notes, page) {
    kit.render(content, [
      SHELVES.map((shelf) => {
        const mine = notes.filter((n) => shelfOf(n) === shelf);
        if (!mine.length) return null;
        const shown = open[shelf] ? mine : mine.slice(0, SHOWN);
        return h(
          "section",
          { key: shelf, "aria-label": shelf },
          h("h2", {}, shelf + " · " + mine.length),
          h("ul", { role: "list" }, shown.map((n) => book(n, shelf, page))),
          kit.moreView(shown.length, mine.length, () => {
            open[shelf] = true;
            page.redraw();
          }),
        );
      }),
      page.addView({ label: "Add a book", props: { status: "To read" } }),
    ]);
  }

  kit.ui.notes({
    tag: "book",
    empty: {
      title: "No books yet",
      text: (tag) => "Add the first one here, or tag a note #" + tag + ". Its author, pages and rating are properties of the note.",
      add: { label: "Title of the book", example: "The next good book", button: "Add book", props: { status: "To read" } },
    },
    draw,
  });
})();
