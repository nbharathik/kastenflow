// The in-browser preview's vault: the samples, or a synthetic vault to check
// speed with, kept in memory and in this browser's storage; and the example,
// which the desktop app shows too, in memory only. The desktop app parses this
// code and its files only for the example.

import { inDemo } from "../../../demo/flag";
import { exampleOpen } from "../../../lib/example";
import type { Connection } from "../vault";
import { sampleWork, standInsFor } from "./agents-at-work";
import { bigBoard, bigBoardSize } from "./big-board";
import { answerFormulas, databaseSize, withDatabase } from "./big-database";
import { bigVault, bigVaultSize, longPage, longPageSize } from "./big-vault";
import { MemoryVault, type PreviewStorage } from "./memory-vault";
import { PREVIEW_KEY } from "./fresh-start";
import { readStored } from "./stored";
import { devSources, loadAnimations, loadDevSamples, loadSamples } from "./samples";

/** The preview's notes in this browser's storage, so edits survive reloads. */
export const browserStorage: PreviewStorage = {
  load: () => {
    try {
      const text = localStorage.getItem(PREVIEW_KEY);
      // Saved notes that cannot be read are set aside, not written over
      // by the fresh start.
      if (text && !readStored(text)) localStorage.setItem(`${PREVIEW_KEY}.unreadable`, text);
      return text;
    } catch {
      return null;
    }
  },
  save: (data) => {
    try {
      localStorage.setItem(PREVIEW_KEY, data);
    } catch {
      // Full or blocked storage: the preview keeps working in memory.
    }
  },
};

/** Forgets the preview's edits and starts again from the samples. */
export function resetPreview(): void {
  try {
    localStorage.removeItem(PREVIEW_KEY);
  } catch {
    // Nothing stored.
  }
}

/** The example: the samples in memory, with no storage behind them, so nothing written there outlives the window. */
async function connectExample(): Promise<Connection> {
  const client = new MemoryVault(await loadSamples()).datedAsWritten();
  await client.setConfig({ ...(await client.getConfig()), name: "Example" });
  void leaveDeck();
  return { client };
}

/** Loaded later: it needs the store, which waits for this vault. */
const leaveDeck = async () => (await import("./sample-left")).leaveSampleDeck();

export async function connectPreview(): Promise<Connection> {
  if (exampleOpen()) return connectExample();
  // `?big=10000` swaps in a synthetic vault (`&tagged=3000` makes a database of so many of its notes), `?blocks=5000` adds a page of that
  // many blocks, `?board=500` a synthetic whiteboard and `?samples=dev` the dev vault's fuller samples, all kept
  // in memory only, to check speed, demo and take screenshots.
  const big = bigVaultSize(location.search);
  const tagged = databaseSize(location.search, big);
  const board = bigBoardSize(location.search);
  const blocks = longPageSize(location.search);
  const dev = new URLSearchParams(location.search).get("samples") === "dev";
  // `?samples=dev&week` has a week of work in those samples, for the reviews.
  const week = dev && new URLSearchParams(location.search).has("week") ? await import("./demo-week") : null;
  const clock = week && new week.SetClock();
  const animations = await loadAnimations();
  // Projects with weeks of life in them, but not where a week of its own or a vault of another size is shown.
  const life = big || board || blocks || week || inDemo() ? { files: {}, times: {}, lately: [] } : (await import("./samples-projects")).projectSamples();
  const samples = { ...(dev ? { ...(await loadDevSamples()), ...animations.page } : await loadSamples()), ...life.files };
  const client = big || board || blocks || dev ? new MemoryVault({ ...samples, ...(tagged ? withDatabase(bigVault(big), big, tagged) : big ? bigVault(big) : {}), ...(board ? bigBoard(board) : {}), ...(blocks ? longPage(blocks) : {}) }, undefined, clock?.now, life.times) : new MemoryVault(samples, browserStorage, undefined, life.times).datedAsWritten();
  if (tagged) answerFormulas(client);
  client.atWork = standInsFor(samples);
  if (!dev) void leaveDeck();
  // Only the vault that is gone on a reload gets changes nobody made.
  if (dev) client.addVersions(sampleWork(samples, Date.now(), life.lately));
  if (dev) for (const [path, load] of devSources()) client.addSampleSource(path, load);
  // In a development build the console can have an agent propose a change: `kastenPropose("library/a.md", { after: "New text\n" })`.
  if (import.meta.env.DEV) proposeFromConsole(client);
  // Pictures are kept for the session only, so they are put there each time. These programs came with the app and may start.
  for (const [name, text] of animations.files) {
    const { path } = await client.addAsset(name, new TextEncoder().encode(text));
    await client.allowAnimation((await client.animation(path)).codeHash);
  }
  if (week && clock) await week.liveAWeek(client, clock);
  // `?demo=1.2.2` puts canned stand-ins behind the real screens of the 1.2.2 promo video; its code loads only then.
  if (inDemo()) await (await import("../../../demo")).installDemo(client);
  return { client };
}

// A development build connects twice (React's strict mode), and the window keeps one of the two: the proposal goes to every vault that has the page.
const vaults: MemoryVault[] = [];
function proposeFromConsole(client: MemoryVault): void {
  vaults.push(client);
  const propose = (...[path, wants]: Parameters<MemoryVault["propose"]>) =>
    vaults.flatMap((vault) => {
      try {
        return [vault.propose(path, wants)];
      } catch {
        // Not in this one.
        return [];
      }
    });
  Object.assign(window, { kastenPropose: propose });
}
