/* KastenFlow smart kit: what every page needs around its content. kit.ui.notes()
   follows the notes with a tag and says so while there are none, while they load
   and when they can't be read; the rest are the parts it is made of. Load after
   kit.js and lib/dom.js, and add kit-visual.css. */
(function (root) {
  "use strict";
  const kit = root.kit;
  const h = kit.h;
  const LOADING_MS = 200;
  const SAY_MS = 4000;

  const find = (target) => (typeof target === "string" ? root.document.querySelector(target) : target);
  const messageOf = (error) => (error && error.message ? error.message : "unknown problem");

  /** A note's property, whichever way the app sent it; `fallback` when it is not there or empty. */
  function prop(note, key, fallback) {
    const props = (note && note.props) || {};
    const value = props[key] !== undefined ? props[key] : note ? note[key] : undefined;
    return value === undefined || value === null || value === "" ? fallback : value;
  }

  /** Open a note in the app; a note that can't be opened says why (a second click in the same second does not). */
  const open = (id) => root.kasten.open(id).catch((error) => error.retryable || say("Could not open it: " + messageOf(error), "failed"));

  /**
   * One place that says what is up instead of the content: `loading()` (after a
   * moment, so a quick page never flashes), `empty(title, text, action?)`,
   * `error(error, retry?)`, and `ready()`, which shows the content again.
   */
  function state(target, content) {
    const el = find(target);
    const shown = find(content);
    let timer = null;
    function put(kind, view) {
      clearTimeout(timer);
      timer = null;
      el.className = "kit-state";
      el.setAttribute("data-state", kind);
      el.setAttribute("role", kind === "error" ? "alert" : "status");
      kit.render(el, view);
      el.hidden = kind === "ready";
      if (shown) shown.hidden = kind !== "ready";
    }
    return {
      loading() {
        if (!timer) timer = setTimeout(() => put("loading", h("p", {}, "Loading…")), LOADING_MS);
      },
      empty: (title, text, action) => put("empty", [h("p.kit-state-title", { key: "title" }, title), text ? h("p", { key: "text" }, text) : null, action || null]),
      error: (error, retry) =>
        put("error", [h("p", { key: "text" }, "Could not read your notes: " + messageOf(error)), retry ? h("button.kit-btn", { key: "retry", type: "button", onClick: retry }, "Try again") : null]),
      ready: () => put("ready", []),
    };
  }

  /** Say something short at the foot of the page for a few seconds; `kind` "failed" for what went wrong. */
  let line = null;
  let lineTimer = null;
  function say(text, kind) {
    if (!line || !line.isConnected) line = root.document.body.appendChild(Object.assign(root.document.createElement("div"), { className: "kit-say" }));
    line.setAttribute("role", kind === "failed" ? "alert" : "status");
    if (kind) line.setAttribute("data-kind", kind);
    else line.removeAttribute("data-kind");
    line.textContent = text;
    line.hidden = false;
    clearTimeout(lineTimer);
    lineTimer = setTimeout(() => (line.hidden = true), SAY_MS);
  }

  /**
   * Wait for a change of a note and tell how it went: "done", "waiting" (the project
   * keeps changes for review, so the note is as it was), or "failed".
   */
  async function save(change, failed) {
    try {
      const answer = await change;
      if (!answer || answer.status !== "pending_review") return "done";
      say("Kept for your review in KastenFlow.");
      return "waiting";
    } catch (error) {
      say((failed || "Could not save that") + ": " + messageOf(error), "failed");
      return "failed";
    }
  }

  /**
   * A line to type a new note's title in, with its button. `run(title, date)` makes it.
   * Options: label, button, example (taken when the line is left empty), date (true
   * asks for a day too), quiet (no button until something is typed).
   */
  function addView(options) {
    const o = Object.assign({ button: "Add" }, options);
    const go = async (el) => {
      const box = el.closest(".kit-add");
      const [input, date] = box.querySelectorAll("input");
      const title = input.value.trim() || (o.example && !o.quiet ? o.example : "");
      if (!title || box.getAttribute("aria-busy") === "true") return input.focus();
      box.setAttribute("aria-busy", "true");
      const how = await o.run(title, date ? date.value : undefined);
      box.removeAttribute("aria-busy");
      if (how === "failed") return;
      input.value = "";
      if (input.isConnected) input.focus();
    };
    const onKeyDown = (e) => {
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();
      go(e.currentTarget);
    };
    return h(
      "div.kit-add",
      { key: "add", role: "group", "aria-label": o.label, "data-quiet": o.quiet ? "true" : null },
      h("input", { key: "title", type: "text", maxlength: 200, "aria-label": o.label, placeholder: o.quiet ? o.label : o.example || o.label, onKeyDown }),
      o.date ? h("input", { key: "date", type: "date", "aria-label": "Date", onKeyDown }) : null,
      h("button.kit-btn", { key: "go", type: "button", "data-kind": o.quiet ? null : "primary", onClick: (e) => go(e.currentTarget) }, o.button),
    );
  }

  /** A bar filled to `ratio` (0 to 1), with a name for screen readers. */
  function meterView(ratio, label) {
    const part = Math.max(0, Math.min(1, Number(ratio) || 0));
    return h("div.kit-meter", { role: "progressbar", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(part * 100) }, h("span", { style: { width: (part * 100).toFixed(1) + "%" } }));
  }

  /** Keep the block as tall as what it shows (a page opened on its own fills the window whatever it asks). */
  function fit() {
    if (!root.ResizeObserver || !root.kasten) return;
    let asked = 0;
    let timer = null;
    new root.ResizeObserver(() => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        const px = Math.ceil(root.document.body.getBoundingClientRect().height);
        if (px === asked || px === 0) return;
        asked = px;
        // The app may be busy for a moment; the next change of size asks again.
        root.kasten.resize(px).catch(() => (asked = 0));
      }, 50);
    }).observe(root.document.body);
  }

  /**
   * Follow the notes with one tag and draw them. The tag is the page's `tag` setting,
   * else `options.tag`. Options: content and state (the two elements), usable(note)
   * (false leaves a note out), sort(a, b), always(settings) (true draws with no notes too), empty { title, text(tag), add } (add:
   * addView's options and `props`, or `props(date)`), draw(notes, page).
   * Gives `page`: notes, tag, settings, redraw(), update(note, props), create(note), addView(options).
   */
  function notes(options) {
    const o = Object.assign({ content: "#content", state: "#empty", tag: "note" }, options);
    const at = state(o.state, o.content);
    const waiting = new Map(); // note id -> the properties sent and not yet kept
    let all = [];
    let ready = false;
    let stop = null;
    let queue = Promise.resolve();

    const page = {
      notes: [],
      settings: {},
      tag: o.tag,
      redraw() {
        if (!ready) return;
        page.notes = all.map(shown).filter((n) => !o.usable || o.usable(n));
        if (o.sort) page.notes.sort(o.sort);
        if (page.notes.length || (o.always && o.always(page.settings))) {
          at.ready();
          o.draw(page.notes, page);
        } else {
          const e = o.empty;
          at.empty(e.title, e.text(page.tag, all.length), e.add ? addNote(e.add) : null);
        }
      },
      /** Change a note's properties: shown at once, and taken back if it was not kept. */
      update(note, props) {
        const before = waiting.get(note.id);
        waiting.set(note.id, Object.assign({}, before, props));
        page.redraw();
        queue = queue.then(async () => {
          const how = await save(root.kasten.update({ id: note.id, props }));
          if (how === "done") all = all.map((n) => (n.id === note.id ? withProps(n, props) : n));
          const now = Object.assign({}, waiting.get(note.id));
          Object.keys(props).forEach((key) => now[key] === props[key] && delete now[key]);
          if (Object.keys(now).length) waiting.set(note.id, now);
          else waiting.delete(note.id);
          page.redraw();
          return how;
        });
        return queue;
      },
      /** Make a note with the page's tag. */
      create: (note) => save(root.kasten.createNote(Object.assign({}, note, { tags: [page.tag].concat(note.tags || []) })), "Could not make the note"),
      addView: (add) => addNote(Object.assign({ quiet: true }, add)),
    };
    const withProps = (note, props) => Object.assign({}, note, { props: Object.assign({}, note.props, props) });
    const shown = (note) => (waiting.has(note.id) ? withProps(note, waiting.get(note.id)) : note);
    const addNote = (add) =>
      addView(
        Object.assign({}, add, {
          run: (title, date) => {
            const props = typeof add.props === "function" ? add.props(date) : add.props;
            return page.create(props ? { title, props } : { title });
          },
        }),
      );

    function follow() {
      if (stop) stop();
      ready = false;
      at.loading();
      stop = root.kasten.watch(
        { tag: page.tag },
        (value) => {
          all = Array.isArray(value) ? value : [];
          ready = true;
          page.redraw();
        },
        (error) => at.error(error, follow),
      );
    }

    at.loading();
    root.kasten.onSettings((settings) => {
      const tag = String(settings.tag || o.tag).replace(/^#+/, "");
      page.settings = settings;
      if (stop && tag === page.tag) return page.redraw();
      page.tag = tag;
      follow();
    });
    fit();
    return page;
  }

  kit.ui = { prop, open, state, say, save, addView, meterView, fit, notes };
})(window);
