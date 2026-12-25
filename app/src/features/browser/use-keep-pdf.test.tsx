import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { looksLikePdf } from "./address";
import { useKeepPdf } from "./use-keep-pdf";

const go = vi.fn();
const toast = vi.fn();
const fetchSource = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  useWorkspace.setState({ go, toast, client: { fetchSource, sources: async () => [], bibliography: async () => ({}) } as unknown as VaultClient });
});

it("knows a PDF by its address", () => {
  for (const yes of ["https://example.com/a/Paper.PDF?x=1#page=2", "https://arxiv.org/pdf/2401.00001v2"]) expect(looksLikePdf(yes)).toBe(true);
  for (const no of ["https://example.com/?file=a.pdf", "https://arxiv.org/abs/2401.00001", "nonsense"]) expect(looksLikePdf(no)).toBe(false);
});

it("keeps the PDF and opens it", async () => {
  fetchSource.mockResolvedValue({ path: "sources/paper.pdf", already: true });
  const { result } = renderHook(() => useKeepPdf("https://example.com/paper.pdf"));
  expect(result.current.shown).toBe(true);
  await act(() => result.current.keep());
  expect(fetchSource.mock.calls[0]?.[0]).toBe("https://example.com/paper.pdf");
  expect(go).toHaveBeenCalledWith({ view: "highlights", path: "sources/paper.pdf" }, "tab");
});

it("says why a PDF did not come, and offers it again", async () => {
  fetchSource.mockRejectedValue(new Error("It answered 403"));
  const { result } = renderHook(() => useKeepPdf("https://example.com/get?id=1"));
  expect(result.current.shown).toBe(false);
  await act(() => result.current.keep("https://example.com/get?id=1"));
  expect(toast).toHaveBeenCalledWith("The PDF was not kept: It answered 403", { failed: true, again: expect.any(Function) });
  expect(go).not.toHaveBeenCalled();
  expect(result.current).toMatchObject({ shown: true, busy: false });
});
