// The paper a PDF is read on: white as printed, warm, or dark. It changes
// only how the pages are drawn here, never the file. Kept in this browser.

import { create } from "zustand";

export const PAPERS = [
  { value: "white", label: "White paper" },
  { value: "warm", label: "Warm paper" },
  { value: "dark", label: "Dark paper" },
] as const;
export type Paper = (typeof PAPERS)[number]["value"];

const KEY = "kasten.readerPaper";

function saved(): Paper {
  try {
    const kept = localStorage.getItem(KEY);
    return PAPERS.find((p) => p.value === kept)?.value ?? "white";
  } catch {
    return "white";
  }
}

export const usePaper = create<{ paper: Paper; setPaper(paper: Paper): void }>()((set) => ({
  paper: saved(),
  setPaper(paper) {
    set({ paper });
    try {
      localStorage.setItem(KEY, paper);
    } catch {
      // White again, next time.
    }
  },
}));
