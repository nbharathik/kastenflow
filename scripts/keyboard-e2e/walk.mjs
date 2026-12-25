// Going through a screen with the keys only: Tab from one end to the other, and
// at each button that opens something, open it, go through it and close it. The
// place must never be lost: the focus is always on something that shows, inside
// what is open, and back on the button afterwards.

/** What the keyboard is on, and what holds it. Runs in the page. */
function look() {
  const el = document.activeElement;
  const shown = (one) => {
    const box = one.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(one).visibility !== "hidden";
  };
  const inside = (box) => box.left >= -1 && box.top >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1;
  const popup = el.closest('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], .kasten-popup');
  // A deck's menu is taller than the box it scrolls in.
  const frame = popup?.closest(".ks-popover") ?? popup;
  const boxOf = (one) => {
    const { left, top, right, bottom } = one.getBoundingClientRect();
    return { left: Math.round(left), top: Math.round(top), right: Math.round(right), bottom: Math.round(bottom) };
  };
  window.__ids ??= new WeakMap();
  window.__next ??= 1;
  if (!window.__ids.has(el)) window.__ids.set(el, window.__next++);
  return {
    id: window.__ids.get(el),
    lost: el === document.body || el === document.documentElement,
    shown: shown(el),
    name: (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || el.tagName).trim().replace(/\s+/g, " ").slice(0, 50),
    kind: el.className?.toString().split(" ")[0] ?? "",
    // A search field over its list has it open all the time, and keeps the keys itself.
    opens: el.matches('input[aria-expanded="true"]') ? null : el.getAttribute("aria-haspopup"),
    expanded: el.getAttribute("aria-expanded"),
    // Enter goes to the page a crumb names; the down arrow opens what is beside it.
    byArrow: /down arrow/.test(el.getAttribute("aria-description") ?? ""),
    submenu: el.getAttribute("role") === "menuitem" && el.getAttribute("aria-haspopup") === "menu",
    popup: popup && { role: popup.getAttribute("role"), name: popup.getAttribute("aria-label") ?? "", inside: inside(frame.getBoundingClientRect()), box: boxOf(frame), opacity: getComputedStyle(frame).opacity },
    inside: inside(el.getBoundingClientRect()),
    // Nothing may ever scroll the window itself.
    scrolled: document.scrollingElement.scrollTop + document.body.scrollTop + (document.getElementById("root")?.scrollTop ?? 0),
  };
}

export const at = (page) => page.evaluate(look);

export async function press(page, ...keys) {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(30);
  }
}

/** Waits until `held` says yes to what the keyboard is on; gives back the last look. */
export async function until(page, held, ms = 4000) {
  const end = Date.now() + ms;
  let now = await at(page);
  while (!held(now) && Date.now() < end) {
    await page.waitForTimeout(50);
    now = await at(page);
  }
  return now;
}

/** Goes down through a menu that has the focus: every entry once, each submenu in and out again. Returns what is wrong. */
async function throughMenu(page, deep = true) {
  const wrong = [];
  // A menu may start on itself, with no entry chosen yet.
  if (await page.evaluate(() => document.activeElement?.getAttribute("role") === "menu")) await press(page, "ArrowDown");
  const first = await at(page);
  const seen = new Set();
  let now = first;
  for (let i = 0; i < 80 && !seen.has(now.id); i++) {
    seen.add(now.id);
    if (now.lost || now.popup?.role !== "menu") return [...wrong, `the keyboard left the menu after ${seen.size} entries (${now.name})`];
    if (!now.shown || !now.inside) wrong.push(`“${now.name}” is chosen but does not show`);
    if (now.submenu && deep) {
      const here = now;
      await press(page, "ArrowRight");
      const sub = await until(page, (n) => n.id !== here.id && n.popup?.opacity === "1", 1500);
      if (sub.id === here.id) wrong.push(`the submenu “${here.name}” does not open with the right arrow`);
      else {
        if (!sub.popup?.inside) wrong.push(`the submenu “${here.name}” is not inside the window (${JSON.stringify(sub.popup?.box)})`);
        wrong.push(...(await throughMenu(page, false)).map((w) => `in “${here.name}”: ${w}`));
        await press(page, "ArrowLeft");
        const back = await until(page, (n) => n.id === here.id, 1500);
        if (back.id !== here.id) return [...wrong, `the left arrow does not go back to “${here.name}”`];
      }
    }
    await press(page, "ArrowDown");
    now = await at(page);
  }
  if (now.id !== first.id) wrong.push("the arrows do not come round to the first entry");
  return wrong;
}

/** Opens what the keyboard is on with Enter (or the down arrow, where that does it), goes through it and closes it with Escape. Returns what is wrong. */
export async function openAndClose(page, opener) {
  await press(page, opener.byArrow ? "ArrowDown" : "Enter");
  const now = await until(page, (n) => n.popup !== null && n.id !== opener.id && n.popup.opacity === "1", 5000);
  if (now.lost) return ["the focus is nowhere after opening it"];
  if (now.id === opener.id || !now.popup) {
    if (now.expanded === "true") {
      await press(page, "Escape");
      return ["it opens, but the keyboard stays outside"];
    }
    return ["nothing opens"];
  }
  const wrong = [];
  if (!now.popup.inside) wrong.push(`it is not inside the window (${JSON.stringify(now.popup.box)})`);
  if (now.popup.role === "menu") wrong.push(...(await throughMenu(page)));
  const scrolled = (await at(page)).scrolled;
  if (scrolled) wrong.push(`the window itself scrolled by ${scrolled}`);
  // One thing at a time: a dialog may first let go of something of its own.
  let back = await at(page);
  for (let i = 0; i < 3 && back.id !== opener.id; i++) {
    await press(page, "Escape");
    back = await until(page, (n) => n.id === opener.id, 700);
  }
  if (back.id !== opener.id) wrong.push(`the focus did not come back (it is on “${back.name}”${back.lost ? ", nowhere" : ""})`);
  return wrong;
}

/** To "Go to the page", the first stop of the window: F6 to the sidebar, then back to the top. */
export async function toStart(page) {
  const inside = (selector) => page.evaluate((s) => document.activeElement?.closest(s) !== null, selector);
  for (let i = 0; i < 10 && !(await inside('nav[aria-label="Sidebar"]')); i++) await press(page, "F6");
  for (let i = 0; i < 160; i++) {
    if ((await at(page)).name === "Go to the page") return;
    await press(page, "Shift+Tab");
  }
  throw new Error("Shift+Tab never came to “Go to the page”");
}

/** What a button is, without the day or the row it stands beside: one of each is walked. */
const kindOf = (now) => `${now.name.replace(/ (?:on|for|of) .*| “.*/, "")} ${now.kind}`;

/** Tabs through the whole screen once and opens one of each thing not in `done` yet. */
export async function walkScreen(page, screen, done, check, { most = 170 } = {}) {
  const stops = new Set();
  let opened = 0;
  await toStart(page);
  for (let i = 0; i < most; i++) {
    // Tab in the text of a page, on a whiteboard and on a slide is their own; F6 goes on from there.
    const writing = await page.evaluate(() => document.activeElement?.matches(".ProseMirror, .cm-content, .kasten-board, .ks-stage, .ks-stage *"));
    await press(page, writing ? "F6" : "Tab");
    const now = await at(page);
    if (now.lost) continue; // Past the last stop: the next Tab starts again at the first.
    if (stops.has(now.id)) break;
    stops.add(now.id);
    if (!now.shown) check(`${screen}: what Tab comes to shows`, false, now.name);
    if (!now.opens || now.opens === "listbox" || done.has(kindOf(now))) continue;
    done.add(kindOf(now));
    const wrong = await openAndClose(page, now);
    opened++;
    check(`${screen}: “${now.name}” opens, is walked through and closes`, wrong.length === 0, wrong.join("; "));
  }
  check(`${screen}: Tab goes through it`, stops.size > 3, `${stops.size} stops, ${opened} opened`);
}

/** A palette command by its name: Ctrl+K, the name, Enter. A deck has a search of its own on that key, so F6 leaves it first. */
export async function command(page, label) {
  for (let i = 0; i < 8 && (await page.evaluate(() => document.activeElement?.closest(".ks-editor") !== null)); i++) await press(page, "F6");
  await press(page, "Control+k");
  await until(page, (n) => n.popup?.name === "Search and commands");
  await page.keyboard.type(label, { delay: 5 });
  await page.waitForFunction((name) => [...document.querySelectorAll('.kasten-palette [role="option"][aria-selected="true"], .kasten-palette [aria-selected="true"]')].some((r) => r.textContent.includes(name)), label, { timeout: 8000 });
  await press(page, "Enter");
}

/** What has been read out so far, since the page opened. */
export const heard = (page) => page.evaluate(() => window.__heard ?? []);
export const listen = (page) =>
  page.addInitScript(() => {
    window.__heard = [];
    new MutationObserver((changes) => {
      for (const change of changes) {
        const target = change.target.nodeType === 1 ? change.target : change.target.parentElement;
        const text = target?.closest("[data-say]")?.textContent;
        if (text && window.__heard.at(-1) !== text) window.__heard.push(text);
      }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
