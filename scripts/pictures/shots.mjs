// The pictures of the app, one entry each: the size of the window, the place that is open, what is done there first, and the folder
// and width it is written with. A picture without a place is one of the phone viewer; `wide` names a second one of
// it on a wide ground, in docs/screenshots.

const SITE = { width: 1200, height: 750 };
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 780 };

const site = (name, place, more = {}) => ({ name, place, size: SITE, folder: "site/img", width: 1600, ...more });
const docs = (name, place, more = {}) => ({ name, place, size: WIDE, folder: "docs/screenshots", width: 2000, ...more });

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
  await page.getByText(beside).first().hover();
  await page.getByRole("button", { name: `Open ${beside} beside the table` }).click();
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

/** The chat over the page with a question written: the example has only answers of its own, so none is shown, and no name of its model. */
const askTheChat = async (page) => {
  await page.keyboard.press("Control+Shift+a");
  await page.getByRole("textbox", { name: "Message" }).fill("What is still open before we go?");
  await page.getByRole("button", { name: /^Model:/ }).evaluate((button) => (button.style.visibility = "hidden"));
  await page.waitForTimeout(500);
};

export const SHOTS = [
  site("page", { view: "page", path: "library/seaside-trip.md" }),
  site("inbox", { view: "inbox" }),
  site("library", { view: "library" }),
  site("database", { view: "tags", path: "#paper" }),
  site("pdf", { view: "home" }, {
    then: async (page) => {
      await find(page, "zettelkasten-primer");
      await page.waitForTimeout(4000);
      await noRing(page);
    },
  }),
  site("references", { view: "references" }),
  site("agents", { view: "agents" }),
  site("talk-page", { view: "home" }, { size: WIDE, then: talkPage }),
  { name: "phone", size: PHONE, folder: "site/img", width: 660, wide: "on-a-phone", then: (page) => page.getByText("Notes", { exact: true }).last().click() },
  docs("home", { view: "home" }),
  docs("project", { view: "page", path: "projects/photo-organiser/_project.md" }),
  docs("whiteboard", { view: "boards", path: "projects/photo-organiser/boards/brainstorm.canvas" }, { then: boardReady }),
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
  docs("presenter-view", { view: "home" }, { then: inTheDeck(presenter) }),
];
