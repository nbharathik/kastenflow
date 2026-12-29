// What somebody who sees little, uses no mouse or listens would stumble over on
// the screen as it stands. `lookAt` runs in the page and gives back lines, each
// "what kind: where"; the kinds are listed in scripts/easy-e2e.mjs.

/** Runs in the page, so it holds all it needs. */
function lookAt({ forced }) {
  const found = [];
  const add = (kind, el, more = "") => found.push(`${kind}: ${where(el)}${more && ` (${more})`}`);
  /** A place that stays the same from run to run: the class nearest to the thing, and its words without numbers. */
  function where(el) {
    const named = el.closest("[class]");
    const cls = (named?.getAttribute("class") ?? "").split(/\s+/).find((c) => /^(kasten|kc|ks|ui|side|smart|block)-/.test(c)) ?? el.closest('[class*="kasten-"], [class*="ui-"], [class*="ks-"], [class*="side-"]')?.getAttribute("class").split(/\s+/).find((c) => /^(kasten|kc|ks|ui|side)-/.test(c)) ?? "";
    const words = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").replace(/\d+/g, "#").slice(0, 28);
    return `<${el.tagName.toLowerCase()}> .${cls}${words && ` “${words}”`}`;
  }
  const style = (el, part) => getComputedStyle(el, part);
  const onScreen = (el) => {
    const box = el.getBoundingClientRect();
    return box.width >= 1 && box.height >= 1 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
  };
  const shown = (el) => onScreen(el) && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  /** What is on top there belongs to `el`: not something lying over it, nor a part scrolled out of its box. */
  const onTop = (el, x, y) => {
    const top = document.elementFromPoint(x, y);
    return top !== null && (el.contains(top) || top.contains(el));
  };

  // Colours, as the browser worked them out.
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const known = new Map();
  const rgba = (colour) => {
    if (!known.has(colour)) {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = "#000";
      canvas.fillStyle = colour;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
      known.set(colour, [r, g, b, a / 255]);
    }
    return known.get(colour);
  };
  const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a), 1];
  const light = ([r, g, b]) => {
    const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * x + 0.7152 * y + 0.0722 * z;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  /** The colour behind `el`; null over a picture, which cannot be worked out here. */
  function behind(el) {
    const layers = [];
    for (let at = el; at; at = at.parentElement) {
      const s = style(at);
      if (s.backgroundImage !== "none") return null;
      const colour = rgba(s.backgroundColor);
      if (colour[3] > 0) layers.push(colour);
      if (colour[3] === 1) break;
    }
    return layers.reduceRight((under, layer) => over(layer, under), rgba(style(document.documentElement).colorScheme.includes("dark") ? "#000" : "#fff"));
  }
  const faded = (el) => {
    let all = 1;
    for (let at = el; at; at = at.parentElement) all *= Number(style(at).opacity);
    return all;
  };

  // What the person made keeps its own colours: slides, pictures, boards' drawings, the graph.
  const OWN = ".ks-slide, .ks-paper, svg, canvas, .kasten-graph, [data-slide-page], .kasten-talk-paper, .kasten-smart-frame, .katex-mathml";
  const off = (el) => el.closest(':disabled, [aria-disabled="true"], [inert]') !== null;

  // 1. Words that are hard to read.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const read = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!/[\p{L}\p{N}]/u.test(node.data) || !el || read.has(el) || el.closest(OWN) || off(el) || !shown(el)) continue;
    read.add(el);
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width < 2 || !onTop(el, box.left + Math.min(box.width / 2, 20), box.top + box.height / 2)) continue;
    const s = style(el);
    const ground = behind(el);
    if (!ground) continue;
    const [r, g, b, a] = rgba(s.color);
    const text = over([r, g, b, a * faded(el)], ground);
    const large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
    const has = ratio(text, ground);
    if (has < (large ? 3 : 4.5) - 0.01) add("hard to read", el, has.toFixed(1));
  }

  // 2. What can be pressed.
  const PRESS = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="checkbox"], [role="switch"], [role="radio"], [role="tab"], [role="menuitem"], [role="slider"], [role="separator"][tabindex], [role="combobox"], [role="option"]';
  /** Also what waits for the pointer: it is there and can be hit, and only not drawn yet. */
  const waits = (el) => shown(el) || (el.checkVisibility({ visibilityProperty: true }) && style(el).pointerEvents !== "none" && !el.closest('.sr-only, [aria-hidden="true"], [inert]') && !el.matches("input") && onScreen(el));
  const pressed = [...document.querySelectorAll(PRESS)].filter((el) => waits(el) && !el.closest(".ks-slide, .ks-paper"));
  const boxes = pressed.map((el) => el.getBoundingClientRect());
  pressed.forEach((el, i) => {
    if (off(el)) return;
    const box = boxes[i];
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    if (!onTop(el, x, y)) return;
    // Too small to hit: under 24 px, with no larger place round it that answers, and another thing within reach.
    // At the edge of the window what lies round it cannot be asked for.
    const edge = Math.min(x, y, innerWidth - x, innerHeight - y) < 12;
    const inWords = el.matches("a") && style(el).display === "inline";
    if ((box.width < 23.5 || box.height < 23.5) && !edge && !inWords && !el.matches('[role="separator"], .sr-only, input[type="file"]')) {
      const reach = (dx, dy) => document.elementFromPoint(x + dx, y + dy);
      const larger = (box.width >= 23.5 || (el.contains(reach(-11.5, 0)) && el.contains(reach(11.5, 0)))) && (box.height >= 23.5 || (el.contains(reach(0, -11.5)) && el.contains(reach(0, 11.5))));
      // A label or a row that does the same counts as part of it; a row's checkbox takes the press of the whole column it stands in.
      const label = el.closest("label, .ui-search, [data-row], [role='option'], [role='menuitem'], .ui-row");
      const close = boxes.some((other, j) => {
        if (j === i || pressed[j].contains(el) || el.contains(pressed[j]) || other.width < 1) return false;
        const dx = Math.max(other.left - x, x - other.right, 0);
        const dy = Math.max(other.top - y, y - other.bottom, 0);
        return Math.hypot(dx, dy) < 12;
      });
      if (!larger && close && !(label && label.getBoundingClientRect().height >= 23.5 && el.matches("input, [data-pick] > *"))) add("small to press", el, `${Math.round(box.width)}×${Math.round(box.height)}`);
    }
    // States that are drawn and not told.
    const role = el.getAttribute("role");
    if (["checkbox", "switch", "radio", "menuitemcheckbox", "menuitemradio"].includes(role) && !el.matches("input") && !el.hasAttribute("aria-checked")) add("no state", el, role);
    if (role === "tab" && !el.hasAttribute("aria-selected")) add("no state", el, role);
    if (el.matches('[role="menuitem"], [role="option"], [role="tab"]') && !el.closest('[role="menu"], [role="menubar"], [role="listbox"], [role="tablist"], [role="grid"], [role="group"]')) add("wrong role", el, `${role} on its own`);
  });

  // 3. Things that answer a click and say nothing about it.
  for (const el of document.querySelectorAll("div, span, li, p, img")) {
    if (style(el).cursor !== "pointer" || !shown(el) || el.closest(`${PRESS}, label, [data-row], [role], svg, .ProseMirror, ${OWN}`)) continue;
    if (el.parentElement && style(el.parentElement).cursor === "pointer") continue;
    if (el.querySelector(PRESS)) continue;
    add("wrong role", el, "answers a click, has no role");
  }

  // 4. The window: nothing sticks out, and there is one heading of the first level.
  const heads = [...document.querySelectorAll('h1, [role="heading"][aria-level="1"]')].filter((h) => ((style(h).display === "contents" && h.firstElementChild) || h).checkVisibility({ visibilityProperty: true }) && !h.closest(OWN));
  const ofPage = heads.filter((h) => !h.closest(".ProseMirror"));
  if (heads.length === 0) found.push(`no heading: ${document.querySelector(".kasten-pane [class]")?.className.toString().split(" ")[0] ?? "a view"} has none of the first level`);
  if (ofPage.length > 1) found.push(`no heading: the view has ${ofPage.length} of the first level`);
  for (const el of pressed) {
    if (off(el) || el.closest(".kasten-board, .react-flow, .ks-stage, .ks-canvas")) continue;
    const box = el.getBoundingClientRect();
    if (box.right > innerWidth + 1 || box.left < -1) {
      let scrolls = false;
      for (let at = el.parentElement; at; at = at.parentElement) if (/auto|scroll/.test(style(at).overflowX) && at.scrollWidth > at.clientWidth) scrolls = true;
      if (!scrolls) add("cut off", el);
    }
  }
  for (const el of document.querySelectorAll(":is(button, h1, h2, h3, label, [role='tab'], [role='menuitem'])")) {
    if (!shown(el) || el.closest(OWN) || el.querySelector("input, .truncate, [class*='truncate']")) continue;
    const s = style(el);
    if (el.scrollWidth > el.clientWidth + 2 && s.overflowX !== "visible" && s.textOverflow !== "ellipsis" && el.clientWidth > 2 && el.innerText?.trim()) add("cut off", el, "its words");
  }

  // 5. With the system's own colours: what is chosen must not look like the rest.
  if (forced) {
    const LOOK = ["color", "backgroundColor", "borderTopColor", "borderTopWidth", "borderTopStyle", "borderLeftColor", "borderLeftWidth", "borderBottomColor", "borderBottomWidth", "borderBottomStyle", "outlineStyle", "outlineColor", "outlineWidth", "fontWeight", "textDecorationLine", "content", "transform", "left"];
    const looks = (el) => ["", "::before", "::after"].map((part) => LOOK.map((p) => style(el, part || undefined)[p]).join("|")).join("‖") + [...el.children].map((c) => `${c.tagName}${LOOK.slice(0, 4).map((p) => style(c)[p]).join("|")}${c.innerHTML.startsWith("<path") ? c.innerHTML : ""}`).join("‖");
    const STATES = [["aria-checked", "true"], ["aria-selected", "true"], ["aria-pressed", "true"], ["aria-current", null]];
    for (const [name, on] of STATES)
      for (const el of document.querySelectorAll(on ? `[${name}="${on}"]` : `[${name}]:not([${name}="false"])`)) {
        if (!shown(el) || el.matches("input") || el.closest(".ks-slide, .ks-paper")) continue;
        const rest = [...(el.parentElement?.parentElement ?? document).querySelectorAll(el.tagName)].find((o) => o !== el && shown(o) && !(on ? o.getAttribute(name) === on : o.hasAttribute(name)) && o.getAttribute("role") === el.getAttribute("role") && o.classList[0] === el.classList[0] && !o.matches(":hover"));
        if (rest && looks(rest) === looks(el)) add("looks like the rest", el, name);
      }
    // An input drawn by hand: on and off, tried on the thing itself, must not be painted the same. Whether a knob moved does
    // not count, as it may have the colour of its track. The ids that are nowhere make the rule stronger than any other.
    const still = document.createElement("style");
    still.textContent = ":is(#-a#-b#-c#-d, *), :is(#-a#-b#-c#-d, *)::before, :is(#-a#-b#-c#-d, *)::after { transition: none !important; }";
    document.head.append(still);
    const PAINT = ["color", "backgroundColor", "borderTopColor", "borderTopStyle", "backgroundImage", "outlineStyle", "content", "display", "opacity"];
    const paints = (el) => [el, ...(el.parentElement?.querySelectorAll("*") ?? [])].map((one) => ["", "::before", "::after"].map((part) => PAINT.map((p) => style(one, part || undefined)[p]).join("|")).join("‖")).join("‖");
    for (const el of document.querySelectorAll('input:is([type="checkbox"], [type="radio"])')) {
      const drawn = el.closest("label") ?? el;
      if (!shown(drawn) || drawn.closest(".ks-slide, .ks-paper") || (shown(el) && style(el).appearance !== "none")) continue;
      const was = [el, ...document.querySelectorAll('input[type="radio"]:checked')].map((one) => [one, one.checked]);
      const now = [true, false].map((on) => {
        el.checked = on;
        return paints(el);
      });
      // Trying one of a group takes the choice from the others.
      for (const [one, on] of was) one.checked = on;
      if (now[0] === now[1]) add("looks like the rest", el, "on or off");
    }
    still.remove();
    for (const el of document.querySelectorAll('[role="progressbar"], [role="meter"], progress')) {
      if (!shown(el) || el.closest("svg")) continue;
      const bar = el.firstElementChild ?? el;
      if (style(bar).backgroundColor === style(el).backgroundColor && style(bar).borderTopStyle === "none") add("looks like the rest", el, "progress");
    }
  }
  return found;
}

/** Waits for what is on its way, such as a name that fades in: it is looked at where it ends. What never ends is not waited for. */
const settled = (page) =>
  page.evaluate(() => {
    const ending = document.getAnimations().filter((one) => one.effect?.getComputedTiming().endTime !== Infinity);
    return Promise.race([Promise.allSettled(ending.map((one) => one.finished)), new Promise((done) => setTimeout(done, 1500))]).then(() => {});
  });

export const lookOver = async (page, forced) => {
  await settled(page);
  return page.evaluate(lookAt, { forced });
};

/** What the browser tells a screen reader: things to press that have no name. */
export async function nameless(page, cdp) {
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const NEEDS = new Set(["button", "link", "checkbox", "switch", "radio", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "textbox", "searchbox", "combobox", "slider", "spinbutton", "listbox", "grid", "tree", "treegrid", "dialog", "alertdialog", "img", "image", "progressbar", "option", "treeitem", "heading"]);
  const found = [];
  for (const node of nodes) {
    if (node.ignored || !NEEDS.has(node.role?.value) || node.name?.value?.trim() || !node.backendDOMNodeId) continue;
    try {
      const { object } = await cdp.send("DOM.resolveNode", { backendNodeId: node.backendDOMNodeId });
      const { result } = await cdp.send("Runtime.callFunctionOn", {
        objectId: object.objectId,
        returnByValue: true,
        functionDeclaration: `function () { const el = this.nodeType === 1 ? this : this.parentElement; if (!el || el.closest(".ks-slide, .ks-paper, .react-flow__background")) return null; const c = el.closest("[class]"); return "<" + el.tagName.toLowerCase() + "> ." + ((c && c.getAttribute("class")) || "").split(/\\s+/).slice(0, 2).join(".").replace(/\\d+/g, "#"); }`,
      });
      if (result.value) found.push(`no name: ${result.value} (${node.role.value})`);
    } catch {
      // It went away while it was looked at.
    }
  }
  return found;
}

/** Whether the keyboard's place shows: Tab through the screen, and what each stop draws round itself. */
export async function ring(page, stops = 40) {
  const found = [];
  let words = null;
  for (let i = 1; i <= stops; i++) {
    await page.keyboard.press("Tab");
    const now = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return { lost: true };
      const text = el.matches(".ProseMirror, .cm-content");
      const place = `<${el.tagName.toLowerCase()}> .${(el.getAttribute("class") ?? "").split(/\s+/)[0]} “${(el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").replace(/\d+/g, "#").slice(0, 28)}”`;
      const draws = (one, part) => {
        const s = getComputedStyle(one, part);
        return (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 1) || s.boxShadow !== "none";
      };
      // A title is a line of the page: the caret says where. A grip between two panes fills its line.
      let shows = text || el.matches(".ks-stage, .kasten-board, .kasten-page-title") || (el.matches('[role="separator"]') && getComputedStyle(el, "::after").backgroundColor !== "rgba(0, 0, 0, 0)");
      // It may be drawn on what holds the thing, or on the row the list is on.
      for (let at = el, up = 0; at && up < 3 && !shows; at = at.parentElement, up++) shows = draws(at) || draws(at, "::before") || draws(at, "::after");
      const active = el.getAttribute("aria-activedescendant");
      if (!shows && active) {
        const row = document.getElementById(active);
        // Or on a part of the row, such as a card's picture.
        const ringed = (one) => getComputedStyle(one).outlineStyle !== "none" && parseFloat(getComputedStyle(one).outlineWidth) >= 1;
        shows = row !== null && (draws(row) || draws(row, "::before") || draws(row, "::after") || [...row.querySelectorAll("*")].some(ringed));
      }
      return { text, shows, place };
    });
    if (now.lost) continue;
    if (now.text) {
      words ??= i;
      break;
    }
    if (!now.shows) found.push(`no ring: ${now.place}`);
  }
  return { found, words };
}
