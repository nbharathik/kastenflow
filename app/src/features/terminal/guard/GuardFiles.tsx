// The files the app keeps for agents, each unfolding to what is written: the
// lines that are added, or the whole file where there is nothing to add.

import "../../review/review.css";

import { useMemo } from "react";

import { Disclosure } from "../../../ui/Disclosure";
import { diffLines } from "../../review/diff";
import { DiffView } from "../../review/DiffView";
import type { GuardFile } from "../types";
import { FILE_STATE, unreadable } from "./words";

/** `writing`: they are about to be written, so what is ready already says so and nothing else needs a word. */
export function GuardFiles({ files, writing = false }: { files: readonly GuardFile[]; writing?: boolean }) {
  return (
    <ul className="kg-files">
      {files.map((file) => (
        <li key={file.path}>
          <Disclosure title={<span className="font-mono text-12 text-ink">{file.path}</span>} meta={writing && file.state !== "unreadable" ? (file.state === "ready" ? "Already there" : undefined) : FILE_STATE[file.state]}>
            <p className="kg-files-about">{file.about}</p>
            {file.state !== "unreadable" && <Text file={file} />}
          </Disclosure>
          {file.state === "unreadable" && (
            <p role="alert" className="kg-files-bad">
              {unreadable(file.path)}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function Text({ file }: { file: GuardFile }) {
  const lines = useMemo(() => diffLines(file.before, file.after), [file]);
  const adds = lines.some((line) => line.kind !== "same");
  return (
    <div className="kg-files-text" tabIndex={0} role="region" aria-label={file.path}>
      {adds ? <DiffView lines={lines} mode="unified" context={2} label={`What is written to ${file.path}`} /> : <pre>{file.after}</pre>}
    </div>
  );
}
