/* KastenFlow smart kit: kanban. Cards in columns by status. Load after kit.js,
   lib/dom.js, lib/keys.js, and add kit-visual.css.

   Data: [{ title, status, note?, tags?, id? }]
   Options: columns (names, or { key, label }), onSelect(item, index), onMove(item, status)
   (when onMove is given a card can be dragged to another column and has a "Move to" menu),
   limit (cards a column shows before "Show all"), label, empty. */
(function (root) {
  "use strict";
  const kit = root.kit;
  const h = kit.h;

  const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

  /** [{ key, label }] from the options, else the statuses in the order they first appear. */
  function columnsOf(items, opts) {
    let cols;
    if (Array.isArray(opts.columns) && opts.columns.length) {
      cols = opts.columns.map((c) => (typeof c === "string" ? { key: c, label: c } : { key: String(c.key), label: String(c.label || c.key) }));
      if (items.some((it) => !cols.some((c) => same(c.key, it.status)))) cols.push({ key: "", label: opts.otherLabel || "Other" });
    } else {
      cols = [];
      items.forEach((it) => {
        if (it.status && !cols.some((c) => same(c.key, it.status))) cols.push({ key: it.status, label: it.status });
      });
      if (items.some((it) => !it.status)) cols.push({ key: "", label: opts.otherLabel || "No status" });
    }
    return cols;
  }

  function open(item, index, opts) {
    if (opts.onSelect) return opts.onSelect(item, index);
    const bridge = opts.kasten || root.kasten;
    if (item.id && bridge) bridge.open(item.id).catch(() => {});
  }

  /**
   * Move a card with the mouse: it follows the pointer, the column under it is marked, and letting go
   * there calls onMove. Pointer events, because a page's frame does not get the system's own drags everywhere.
   */
  function drag(e, item, from, opts, api) {
    if (e.button !== 0 || e.pointerType === "touch" || e.target.closest("select")) return;
    const el = e.currentTarget;
    const start = [e.clientX, e.clientY];
    let over = null;
    let moving = false;
    const mark = (col) => {
      if (over) over.removeAttribute("data-over");
      over = col;
      if (over) over.setAttribute("data-over", "true");
    };
    const move = (m) => {
      const [dx, dy] = [m.clientX - start[0], m.clientY - start[1]];
      if (!moving && Math.abs(dx) + Math.abs(dy) < 6) return;
      moving = true;
      m.preventDefault();
      el.setAttribute("data-dragging", "true");
      el.style.transform = "translate(" + dx + "px," + dy + "px)";
      const under = root.document.elementFromPoint(m.clientX, m.clientY);
      const col = under && under.closest(".kit-kb-col");
      if (col !== over) mark(col && api.el.contains(col) ? col : null);
    };
    const end = (drop) => (u) => {
      ["pointermove", "pointerup", "pointercancel", "keydown"].forEach((t) => root.removeEventListener(t, heard[t], true));
      el.removeAttribute("data-dragging");
      el.style.transform = "";
      const to = over && over.getAttribute("data-col");
      mark(null);
      if (!moving) return;
      // The click that follows letting go is the end of the drag, not a wish to open the note.
      const swallow = (c) => (c.stopPropagation(), c.preventDefault());
      root.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => root.removeEventListener("click", swallow, true), 0);
      if (drop && to !== null && to !== from) opts.onMove(item, to);
      else if (u) u.preventDefault();
    };
    const heard = { pointermove: move, pointerup: end(true), pointercancel: end(false), keydown: (k) => k.key === "Escape" && end(false)(k) };
    Object.keys(heard).forEach((t) => root.addEventListener(t, heard[t], true));
  }

  function card(entry, cols, opts, api) {
    const item = entry.item;
    const title = String(item.title || "Untitled");
    const clickable = !!opts.onSelect || !!item.id;
    const head = clickable ? h("button.kit-link.kit-kb-title", { type: "button", "data-roving": "", onClick: () => open(item, entry.index, opts) }, title) : h("strong.kit-kb-title", {}, title);
    const move = opts.onMove
      ? h(
          "select.kit-kb-move",
          { "aria-label": "Move " + title + " to", onChange: (e) => { api._focus = item.id; opts.onMove(item, e.target.value); } },
          cols.map((c) => h("option", { key: c.key, value: c.key, selected: c.key === entry.col }, c.label)),
        )
      : null;
    const tags = Array.isArray(item.tags) && item.tags.length ? h("div.kit-row.kit-kb-tags", {}, item.tags.map((t) => h("span.kit-chip", { key: t }, String(t)))) : null;
    return h("li.kit-card.kit-kb-card", { key: item.id || "i" + entry.index, "data-id": item.id || null, "data-moves": move ? "true" : null, onPointerDown: opts.onMove ? (e) => drag(e, item, entry.col, opts, api) : null }, head, item.note ? h("p.kit-muted", {}, item.note) : null, tags, move);
  }

  kit.defineComponent("kanban", {
    view(data, opts, api) {
      const items = (Array.isArray(data) ? data : []).filter((x) => x && typeof x === "object");
      if (!items.length) return kit.emptyView(opts.empty || "No cards yet.");
      const cols = columnsOf(items, opts);
      const entries = items.map((item, index) => {
        const at = cols.find((c) => c.key !== "" && same(c.key, item.status));
        return { item, index, col: at ? at.key : "" };
      });
      return h(
        "div.kit-kb",
        { role: "group", "aria-label": opts.label || "Board" },
        cols.map((c) => {
          const mine = entries.filter((e) => e.col === c.key);
          const all = api._all && api._all[c.key];
          const shown = opts.limit && !all ? mine.slice(0, opts.limit) : mine;
          return h(
            "section.kit-kb-col",
            { key: "col-" + c.key, "data-col": c.key, "aria-label": c.label + ", " + mine.length + (mine.length === 1 ? " card" : " cards") },
            h("h3.kit-kb-head", {}, c.label, h("span.kit-badge", {}, String(mine.length))),
            mine.length ? h("ul.kit-kb-list", { role: "list" }, shown.map((e) => card(e, cols, opts, api))) : h("p.kit-muted.kit-kb-none", {}, opts.emptyColumn || "Nothing here."),
            kit.moreView(shown.length, mine.length, () => {
              api._all = Object.assign({}, api._all, { [c.key]: true });
              api.redraw();
            }),
          );
        }),
      );
    },
    after(el, opts, api) {
      // A card moved from the keyboard is drawn anew in its other column: the focus goes with it.
      const moved = api._focus && el.querySelector('[data-id="' + CSS.escape(api._focus) + '"] select');
      if (moved && root.document.activeElement === root.document.body) moved.focus();
      if (api._roving) api._roving.refresh();
      else api._roving = kit.keys.roving(el, { orientation: "vertical" });
    },
    teardown(api) {
      if (api._roving) api._roving.destroy();
    },
  });
})(window);
