import { beforeEach, expect, it } from "vitest";

import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { useWorkspace } from "../workspace/store";
import { openManyInTabs } from "./open-tabs";

const pages = (n: number) => Array.from({ length: n }, (_, i) => `library/p${i}.md`);
const opened = () => useWorkspace.getState().layout.panes[0]!.tabs.filter((t) => t.place.view === "page").length;

beforeEach(() => useWorkspace.setState({ ...derive(initialLayout()), toasts: [] }));

it("opens a few at once, and of many the first twenty, offering the rest", () => {
  openManyInTabs(pages(3));
  expect(opened()).toBe(3);
  useWorkspace.setState({ ...derive(initialLayout()) });
  openManyInTabs(pages(140));
  expect(opened()).toBe(20);
  const notice = useWorkspace.getState().toasts.at(-1)!;
  expect(notice.text).toBe("Opened the first 20 of 140 in tabs");
  expect(notice.action?.label).toBe("Open all 140");
  notice.action!.run();
  expect(opened()).toBe(140);
});
