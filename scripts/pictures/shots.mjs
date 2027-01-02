// The pictures of the app, one entry each: the size of the window, the place that is open, what is done there first, and the folder
// and width it is written with. A picture without a place is one of the phone viewer, and `wide` puts it on a wide ground. `part`
// cuts a part out of the window, and `example` opens the example vault. The guides show the light ones only; `themes` names those a
// picture is taken in.

const SITE = { width: 1200, height: 750 };
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 780 };
const CARD = { width: 1200, height: 900 };

const BOTH = ["light", "dark"];

const site = (name, place, more = {}) => ({ name, place, size: SITE, folder: "site/img", width: 1600, themes: BOTH, ...more });
const docs = (name, place, more = {}) => ({ name, place, size: WIDE, folder: "docs/screenshots", width: 2000, themes: ["light"], ...more });

/** A part of the window, as wide to its height as the others, that `from` names by its left, its top and its width. */
const card = (name, then, from, more = {}) => ({
  name,
  place: { view: "home" },
  size: CARD,
  folder: "site/img",
  width: 960,
  themes: BOTH,
  then,
  part: async (page) => {
    const [x, y, width] = await from(page);
    return { x, y: Math.max(0, y), width, height: width / 1.6 };
  },
  ...more,
});

/** Types into the search of Ctrl+K and takes the first thing it finds. */
const find = async (page, words) => {
  await page.keyboard.press("Control+k");
  await page.keyboard.type(words);
  await page.waitForTimeout(700);
  await page.keyboard.press("Enter");
};
/** Without the ring that shows where the keyboard is. */
const noRing = (page) => page.evaluate(() => document.activeElement?.blur());
const boardReady = async (page) => {
  await page.locator(".react-flow").waitFor();
  await noRing(page);
  await page.waitForTimeout(1000);
};

/** Every page of the tag as a table, and, when a title is given, that page beside it. */
const tableOf = (beside) => async (page) => {
  await page.getByRole("tab", { name: "All", exact: true }).click();
  await page.waitForTimeout(600);
  if (!beside) return;
  // The button takes the place of the page's icon once the mouse rests on the name, and only a press of the mouse there reaches it.
  await page.getByText(beside).first().hover();
  const { x, y, width, height } = await page.getByRole("button", { name: `Open ${beside} beside` }).boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2);
  await page.mouse.move(WIDE.width - 4, WIDE.height - 4);
  await page.waitForTimeout(1200);
};

/** The sample talk, on its second slide, and what is done there. */
const inTheDeck = (act) => async (page) => {
  await find(page, "Tool use in language");
  await page.getByRole("option", { name: /^Slide 2/ }).click();
  await page.waitForTimeout(2500);
  return act(page);
};
const designIdeas = async (page) => {
  await page.getByRole("button", { name: "Design ideas" }).first().click();
  await page.waitForTimeout(1500);
};
const animations = async (page) => {
  await page.getByRole("menuitem", { name: "Insert", exact: true }).click();
  await page.getByRole("menuitem", { name: "Media" }).click();
  await page.getByRole("menuitem", { name: "Animation…" }).click();
  await page.waitForTimeout(3000);
};
/** The presenter's own window. */
const presenter = async (page) => {
  const [window] = await Promise.all([page.waitForEvent("popup"), page.keyboard.press("Alt+F5")]);
  await window.setViewportSize({ width: 1280, height: 800 });
  await window.waitForTimeout(3000);
  return window;
};
/** A page written as a talk, with its slides beside it. */
const talkPage = async (page) => {
  await find(page, "Write a talk");
  await page.getByText("A heading starts a slide").first().waitFor();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(3000);
};

/** The search view with what it found, and no blinking cursor. */
const searchFor = (words) => async (page) => {
  await page.keyboard.press("Control+Shift+f");
  await page.waitForTimeout(700);
  await page.keyboard.type(words);
  await page.waitForTimeout(1500);
};

/** A quick note as one writes it, with what the box understood, and nothing of the app behind it. */
const quickNote = async (page) => {
  await page.keyboard.press("Control+n");
  await page.getByRole("dialog", { name: "Quick note" }).waitFor();
  await page.addStyleTag({ content: "#root { opacity: 0 } .ui-overlay::before { background: var(--color-panel) }" });
  await page.keyboard.type("Call Ana tomorrow 14:00 #work");
  await page.waitForTimeout(700);
};
const roundTheNote = async (page) => {
  const box = await page.locator(".kasten-capture-box").boundingBox();
  const width = box.width + 48;
  return [box.x - 24, box.y + box.height / 2 - width / 3.2, width];
};

/** The furniture of the example's reading room, on a board. */
const furniture = async (page) => {
  await find(page, "#furniture");
  await page.getByRole("tab", { name: "By status", exact: true }).click();
  await page.waitForTimeout(900);
  await noRing(page);
};
const twoColumns = async (page) => {
  const [first, second] = await Promise.all(["Found", "In the room"].map((name) => page.getByRole("rowgroup", { name }).boundingBox()));
  return [first.x - 8, first.y - 6, second.x + second.width + 8 - (first.x - 8)];
};

/** A PDF, larger, with its marked sentences. */
const marked = async (page) => {
  await find(page, "zettelkasten-primer");
  await page.waitForTimeout(4000);
  await page.keyboard.press("Control+=");
  await page.waitForTimeout(600);
  await page.keyboard.press("Control+=");
  await page.waitForTimeout(2500);
  await noRing(page);
};
const roundTheMarks = async (page) => {
  const title = await page.getByText("1. One idea per note").first().boundingBox();
  return [title.x - 37, title.y - 16, 640];
};

/** The chat over the page with a question written: the example has only answers of its own, so none is shown, and no name of its model. */
const askTheChat = async (page) => {
  await page.keyboard.press("Control+Shift+a");
  await page.getByRole("textbox", { name: "Message" }).fill("What is still open before we go?");
  await page.getByRole("button", { name: /^Model:/ }).evaluate((button) => (button.style.visibility = "hidden"));
  await page.waitForTimeout(500);
};

export const SHOTS = [
  site("page", { view: "page", path: "library/seaside-trip.md" }),
  site("database", { view: "tags", path: "#paper" }),
  site("pdf", { view: "home" }, {
    then: async (page) => {
      await find(page, "zettelkasten-primer");
      await page.waitForTimeout(4000);
      await noRing(page);
    },
  }),
  site("agents", { view: "agents" }, { themes: ["dark"] }),
  site("talk-page", { view: "home" }, { size: WIDE, then: talkPage }),
  card("card-note", quickNote, roundTheNote),
  card("card-board", furniture, twoColumns, { example: true }),
  card("card-pdf", marked, roundTheMarks),
  { name: "on-a-phone", size: PHONE, folder: "docs/screenshots", width: 1600, wide: true, themes: BOTH, then: (page) => page.getByText("Notes", { exact: true }).last().click() },
  docs("home", { view: "home" }, { themes: BOTH }),
  docs("project", { view: "page", path: "projects/photo-organiser/_project.md" }, { themes: BOTH }),
  docs("whiteboard", { view: "boards", path: "projects/photo-organiser/boards/brainstorm.canvas" }, { themes: BOTH, then: boardReady }),
  docs("database-table", { view: "tags", path: "#paper" }, { then: tableOf() }),
  docs("side-peek", { view: "tags", path: "#paper" }, { then: tableOf("Photo organiser roadmap") }),
  docs("inbox", { view: "inbox" }),
  docs("search", { view: "home" }, { then: searchFor("photo") }),
  docs("chat-over-page", { view: "page", path: "library/seaside-trip.md" }, { then: askTheChat }),
  docs("pdf-reader", { view: "home" }, {
    then: async (page) => {
      await find(page, "zettelkasten-primer");
      await page.waitForTimeout(4000);
      await page.keyboard.press("n");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
      // Without the name of the colour that has the keyboard.
      await noRing(page);
    },
  }),
  docs("import", { view: "home" }, {
    then: async (page) => {
      await find(page, "Import notes");
      await page.getByText("Notion", { exact: true }).first().click();
    },
  }),
  docs("write-a-talk", { view: "home" }, { then: talkPage }),
  docs("design-ideas", { view: "home" }, { then: inTheDeck(designIdeas) }),
  docs("animation-gallery", { view: "home" }, { then: inTheDeck(animations) }),
  docs("presenter-view", { view: "home" }, { themes: BOTH, then: inTheDeck(presenter) }),
];
