// "Hand in": looks over a paper (what is cited but missing, references to nothing, pictures that are not there, notes to oneself,
// fonts of this computer), then puts everything it uses, and nothing else, into one zip. The document itself is never changed.

import "./pack.css";

import { useEffect, useId, useState } from "react";

import { Button } from "../../../ui/Button";
import { Disclosure } from "../../../ui/Disclosure";
import { Modal } from "../../../ui/Modal";
import { Words } from "../../../ui/Words";
import { type LatexBackend, sentence } from "../backend";
import type { LatexDoc, PackFinding, PackReport } from "../types";
import { count, inside, said, size } from "./words";

interface Props {
  doc: LatexDoc;
  backend: LatexBackend;
  /** Saves what was typed and not saved yet: the pack is made from the files. */
  saved(): Promise<unknown>;
  onGo(file: string, line: number): void;
  onDone(path: string): void;
  onClose(): void;
}

export function PackDialog({ doc, backend, saved, onGo, onDone, onClose }: Props) {
  const id = useId();
  const [report, setReport] = useState<PackReport | null>(null);
  const [bare, setBare] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    saved()
      .then(() => backend.packCheck(doc.folder))
      .then(
        (found) => !gone && setReport(found),
        (err: unknown) => !gone && setError(sentence(err)),
      );
    return () => {
      gone = true;
    };
  }, [backend, doc.folder]);

  const pack = async () => {
    if (!report || busy) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await backend.packSave(doc.folder, bare && report.comments > 0));
    } catch (err) {
      setError(sentence(err));
      setBusy(false);
    }
  };

  const go = (finding: PackFinding) => {
    onClose();
    onGo(finding.file, finding.line);
  };

  return (
    <Modal labelledBy={`${id}-title`} describedBy={`${id}-about`} onClose={onClose} className="ui-dialog latex-pack">
      <h2 id={`${id}-title`} className="ui-dialog-title">
        Hand in “{doc.title}”
      </h2>
      <p id={`${id}-about`} className="latex-pack-about">
        One zip with everything this paper uses and nothing else. Your files stay as they are.
      </p>
      {!report && !error && (
        <p role="status" className="latex-pack-about">
          Looking through the paper…
        </p>
      )}
      {report && (
        <>
          {report.findings.length > 0 ? (
            <section aria-labelledby={`${id}-look`}>
              <h3 id={`${id}-look`}>{count(report.findings.length, "thing")} to look at first</h3>
              <ul className="latex-pack-list">
                {report.findings.map((finding, n) => (
                  <li key={n}>
                    <button type="button" onClick={() => go(finding)}>
                      <span>{said(finding)}</span>
                      <span className="latex-pack-at">
                        {finding.file}, line {finding.line}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="latex-pack-good">Nothing is missing: every citation, reference and picture was found.</p>
          )}
          <Disclosure title="In the zip" meta={inside(report)}>
            <ul className="latex-pack-files">
              {report.files.map((file) => (
                <li key={file.name}>
                  <span>{file.name}</span>
                  <span>{size(file.bytes)}</span>
                </li>
              ))}
            </ul>
          </Disclosure>
          {report.leftOut.length > 0 && (
            <Disclosure title="Left out" meta={`${count(report.leftOut.length, "file")} the paper does not use`}>
              <ul className="latex-pack-files">
                {report.leftOut.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </Disclosure>
          )}
          {report.comments > 0 && (
            <label className="latex-pack-check">
              <input type="checkbox" checked={bare} onChange={(event) => setBare(event.target.checked)} />
              Leave out your comments ({count(report.comments, "line")})
            </label>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="latex-pack-error">
          {error}
        </p>
      )}
      <footer className="ui-dialog-foot">
        <Button onClick={onClose}>Cancel</Button>
        <Button autoFocus tone="primary" disabled={!report || busy} onClick={() => void pack()}>
          <Words room="Save the zip">{busy ? "Packing…" : "Save the zip"}</Words>
        </Button>
      </footer>
    </Modal>
  );
}
