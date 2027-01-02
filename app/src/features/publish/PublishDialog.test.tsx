// The dialog against a stand-in for the desktop app: nothing goes out before
// it was shown and chosen, and what goes out is what was shown.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useWorkspace } from "../workspace/store";
import { setPublishApi, type PublishApi } from "./api";
import PublishDialog from "./PublishDialog";
import { usePublish } from "./request";
import type { SiteBuild } from "./site/build";
import type { Published, PublishSource } from "./types";

const PAGE = { path: "library/a.md", id: "1", title: "Alpha", slug: "", mark: "m" };
const SOURCE: PublishSource = { kind: "page", path: PAGE.path, title: "Alpha", slug: "alpha", pages: [{ ...PAGE, icon: null, cover: null, parent: null, body: "Hello [[Secret]]" }], leftOut: [] };
const FILES = [{ path: "alpha/index.html", text: "<p>Hello</p>" }];
const BUILD: SiteBuild = {
  files: FILES,
  pages: [{ path: PAGE.path, title: "Alpha", address: "alpha/", page: PAGE }],
  pictures: [],
  slides: [],
  plain: [{ page: "Alpha", words: "Secret" }],
  dropped: [],
  preview: () => "<p>Hello</p>",
};
vi.mock("./site/build", () => ({ buildSite: vi.fn(async () => BUILD) }));

const SITE = { repo: "ada/pages", url: "https://ada.github.io/pages/", public: false, mark: "s" };
let state: Published;
let api: { [K in keyof PublishApi]: ReturnType<typeof vi.fn> };

beforeEach(() => {
  state = { site: null, items: [] };
  api = {
    source: vi.fn(async () => SOURCE),
    published: vi.fn(async () => state),
    account: vi.fn(async () => ({ signedIn: true, login: "ada", suggested: "pages", site: state.site })),
    createSite: vi.fn(async () => ((state = { ...state, site: SITE }), { result: "ready", site: SITE })),
    useSite: vi.fn(),
    makePublic: vi.fn(async () => ((state = { ...state, site: { ...SITE, public: true } }), { result: "ready", site: state.site })),
    again: vi.fn(),
    send: vi.fn(async () => {
      const item = { id: "i", kind: "page" as const, path: PAGE.path, title: "Alpha", slug: "alpha", subpages: false, skip: [], listed: false, pages: [PAGE], pictures: [], at: "2026-10-01T10:00:00Z" };
      state = { ...state, items: [{ ...item, changed: 0, added: 0, gone: 0, missing: false, locked: false }] };
      return item;
    }),
    takeBack: vi.fn(async () => void (state = { ...state, items: [] })),
    live: vi.fn(async () => ({ state: "live", said: null })),
  };
  setPublishApi(api as unknown as PublishApi);
  useWorkspace.setState({ client: { assets: async () => [], diagrams: async () => [] } as never });
  usePublish.setState({ published: null, request: { kind: "page", path: PAGE.path, title: "Alpha" } });
});
afterEach(() => {
  cleanup();
  setPublishApi(null);
  usePublish.getState().forget();
});

const press = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));

it("shows the page and what becomes of its links first, and sends just those files", async () => {
  render(<PublishDialog />);
  expect(await screen.findByText("1 link will be plain text")).toBeTruthy();
  const frame = screen.getByLabelText("Alpha, as others see it");
  expect(frame.getAttribute("sandbox")).toBe("");
  expect(api.createSite).not.toHaveBeenCalled();
  expect(api.send).not.toHaveBeenCalled();

  await press("Publish");
  await waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
  expect(api.createSite).toHaveBeenCalledWith("pages");
  expect(api.send.mock.calls[0]![0]).toMatchObject({ id: null, slug: "alpha", listed: false, files: FILES });
  // The vault was read once, for the preview: nothing new can slip in after it.
  expect(api.source).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("It is on the web")).toBeTruthy();
});

it("a public repository is asked for with GitHub's words, and nothing is sent before the answer", async () => {
  api.createSite.mockResolvedValue({ result: "needsPublic", repo: "ada/pages", said: "Upgrade to enable Pages" });
  render(<PublishDialog />);
  await press("Publish");
  expect(await screen.findByText(/Upgrade to enable Pages/)).toBeTruthy();
  expect(screen.getByText(/can also be read in this public repository/)).toBeTruthy();
  expect(api.send).not.toHaveBeenCalled();
  expect(api.makePublic).not.toHaveBeenCalled();

  await press("Make it public and publish");
  await waitFor(() => expect(api.send).toHaveBeenCalledTimes(1));
  expect(api.makePublic).toHaveBeenCalledWith("ada/pages");
});

it("without a sign-in there is nothing to press but the sign-in", async () => {
  api.account.mockResolvedValue({ signedIn: false, login: null, suggested: "pages", site: null });
  render(<PublishDialog />);
  expect(await screen.findByRole("region", { name: "Sign in to GitHub" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement).disabled).toBe(true);
});

it("a failure is said, and what was shown stays", async () => {
  api.send.mockRejectedValue({ kind: "offline", message: "Could not reach GitHub" });
  render(<PublishDialog />);
  await press("Publish");
  expect((await screen.findByRole("alert")).textContent).toContain("Could not reach GitHub");
  expect(screen.getByLabelText("Alpha, as others see it")).toBeTruthy();
});

it("taking back asks first", async () => {
  state = { ...state, site: SITE };
  await (api.send as unknown as () => Promise<unknown>)();
  render(<PublishDialog />);
  await press("Take back…");
  expect(api.takeBack).not.toHaveBeenCalled();
  await press("Take back");
  await waitFor(() => expect(api.takeBack).toHaveBeenCalledWith("i"));
});

it("a picture that changed under the same name can be sent", async () => {
  await (api.send as unknown as PublishApi["send"])({} as never);
  state.items[0]!.pictures = ["1111111111111111.png"];
  BUILD.pictures = [{ from: "assets/a.png", file: "alpha/files/1111111111111111.png", on: ["Alpha"] }];
  try {
    const { unmount } = render(<PublishDialog />);
    expect(await screen.findByText("Nothing changed since it was published")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Update" }).disabled).toBe(true);
    unmount();
    BUILD.pictures[0]!.file = "alpha/files/2222222222222222.png";
    render(<PublishDialog />);
    expect(await screen.findByText("Pictures changed")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Update" }).disabled).toBe(false);
  } finally {
    BUILD.pictures = [];
  }
});

it("sends a page that is a project by now as it went out, alone", async () => {
  await (api.send as unknown as () => Promise<unknown>)();
  const path = "projects/alpha/_project.md";
  state.items[0]!.path = path;
  usePublish.setState({ request: { kind: "project", path, title: "Alpha" } });
  render(<PublishDialog />);
  const all = await screen.findByRole<HTMLInputElement>("checkbox", { name: "With its sub-pages" });
  expect(all.checked).toBe(false);
  expect(api.source).toHaveBeenLastCalledWith({ kind: "page", path, subpages: false, skip: [] });
  expect(screen.getByText("Nothing changed since it was published")).toBeTruthy();
  fireEvent.click(all);
  await waitFor(() => expect(api.source).toHaveBeenLastCalledWith({ kind: "page", path, subpages: true, skip: [] }));
});

it("publishes a project whole, or its page alone", async () => {
  const path = "projects/alpha/_project.md";
  usePublish.setState({ request: { kind: "project", path, title: "Alpha" } });
  render(<PublishDialog />);
  const all = await screen.findByRole<HTMLInputElement>("checkbox", { name: "With its sub-pages" });
  expect(all.checked).toBe(true);
  expect(api.source).toHaveBeenLastCalledWith({ kind: "project", path, subpages: true, skip: [] });
  fireEvent.click(all);
  await waitFor(() => expect(api.source).toHaveBeenLastCalledWith({ kind: "page", path, subpages: false, skip: [] }));
});

it("a project published by an earlier version has nothing to send until something changed", async () => {
  await (api.send as unknown as () => Promise<unknown>)();
  Object.assign(state.items[0]!, { kind: "project", path: "projects/alpha/_project.md" });
  usePublish.setState({ request: { kind: "project", path: "projects/alpha/_project.md", title: "Alpha" } });
  render(<PublishDialog />);
  expect((await screen.findByRole<HTMLInputElement>("checkbox", { name: "With its sub-pages" })).checked).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Update" }).disabled).toBe(true);
});

it("names the repository the pages are kept in", async () => {
  state.site = { ...SITE, public: true };
  render(<PublishDialog />);
  expect(await screen.findByText(/Kept in ada\/pages, a public repository/)).toBeTruthy();
});
