// The notes behind "Look around with sample notes": the project's sample
// vault, with a journal, tasks and captures round today.

import files from "virtual:sample-vault";

import type { Account } from "../app/session";
import { makeCapture } from "../capture/file";
import { addDays, dayOf } from "../core/dates";
import { FakeGitHub } from "./github";

export const SAMPLE_ACCOUNT: Account = { owner: "sam", name: "notes", branch: "main", token: "github_pat_sample" };

const HARBOUR = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320"><rect width="640" height="320" fill="#cfe5f2"/><circle cx="500" cy="80" r="34" fill="#f7d58b"/><path d="M0 200q80-22 160 0t160 0 160 0 160 0v120H0z" fill="#5f9dbd"/><path d="M0 236q80-22 160 0t160 0 160 0 160 0v84H0z" fill="#3f7c9e"/><path d="M120 196V84h26v112z" fill="#fff"/><path d="M120 112h26v22h-26zm0 44h26v22h-26z" fill="#c4544b"/><path d="M114 84h38L133 62z" fill="#44474d"/><path d="M330 208h120l-22 34h-78z" fill="#8a5a3c"/><path d="M388 112v88h-54zm8 14v74h42z" fill="#fff"/></svg>`;

export function sampleGitHub(now: Date): FakeGitHub {
  const today = dayOf(now);
  const day = (n: number) => addDays(today, n);
  const at = (n: number, hour: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, hour, 12);
  const hub = new FakeGitHub(files);
  const note = (path: string, front: string, body: string) => hub.set(path, `---\n${front}\n---\n${body}\n`);
  const stamp = (n: number) => `created: ${day(n)}T09:12:00Z\nupdated: ${day(n)}T09:12:00Z`;
  hub.set(".kasten/config.yaml", "name: Sample notes\n");
  hub.set("assets/harbour.svg", HARBOUR);
  note(
    `journal/${today.slice(0, 4)}/${today}.md`,
    `title: ${today}\ntype: journal\n${stamp(0)}`,
    `- [ ] Pack for the [[Seaside trip]] [[${today}]] 18:00\n- [x] Water the plants\n\nThe forecast looks good for the week.`,
  );
  note(`journal/${day(-1).slice(0, 4)}/${day(-1)}.md`, `title: ${day(-1)}\ntype: journal\n${stamp(-1)}`, `- [ ] Send Sam the photos @${day(-1)}\n\nFound the old map of the harbour in a drawer.`);
  note(
    "library/how-far-is-the-horizon.md",
    `title: How far is the horizon?\ntype: page\nicon: 🌊\ntags: [travel]\n${stamp(-2)}`,
    [
      '![0.90](../assets/harbour.svg "The harbour from the hill")',
      "Standing on the beach, the horizon is closer than it looks[^1]. With eyes $h$ metres above the sea, it is about",
      "$$\nd \\approx \\sqrt{2 R h} \\approx 3.57\\,\\sqrt{h} \\text{ km}\n$$",
      "| Where | Height | Distance |\n| --- | ---: | ---: |\n| On the beach | 1.7 m | 4.7 km |\n| From the lighthouse | 30 m | 19.6 km |",
      "> [!tip] Try it\n> Climb the lighthouse at dusk and count the ships that were not there a minute ago.",
      "<details>\n<summary>Why it works</summary>\n\nThe line of sight touches the Earth, so it makes a right angle with the radius there.\n\n</details>",
      `<!-- columns 50/50 -->\n\n**Bring**\n\n- [ ] Binoculars [[${day(3)}]]\n- [ ] A warm coat\n\n<!-- column -->\n\n**See also**\n\n[[Seaside trip]]\n\n<!-- /columns -->`,
      '```python\nfrom math import sqrt\n\ndef horizon(h):\n    """Distance in km for eyes h metres up."""\n    return 3.57 * sqrt(h)\n```',
      "[^1]: Light bends a little on its way, so in truth one sees about 8% further.",
    ].join("\n\n"),
  );
  for (const [text, when, journal] of [
    ["Ask at the harbour when the last boat goes back", at(0, 8), ""],
    ["The lighthouse and how it was built\nhttps://example.com/lighthouse", at(-1, 20), ""],
    ["Saw three herons by the river this morning", at(0, 7), today],
  ] as const) {
    const capture = makeCapture(text, { now: when, day: journal });
    hub.set(capture.path, capture.text);
  }
  return hub;
}
