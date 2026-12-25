import { useEffect, useState } from "react";

import { studioReadFile, type StudioFile } from "./studio-backend";

/** What a person reads before they allow code to run: the Studio's files, each as plain text. Nothing here runs. `version` is the code the question is about: when it is another, the files are read again, so nobody allows code while looking at older code. */
export function ViewSource({ project, files, version }: { project: string; files: StudioFile[]; version: string }) {
  const readable = files.filter((f) => !f.path.startsWith("data/") || f.path.endsWith(".json"));
  const [path, setPath] = useState<string | null>(readable[0]?.path ?? null);
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!path) return;
    let live = true;
    setText(null);
    setProblem(null);
    studioReadFile(project, path).then(
      (found) => live && setText(found),
      (err: unknown) => live && setProblem(err instanceof Error ? err.message : typeof err === "string" ? err : "That file could not be read."),
    );
    return () => {
      live = false;
    };
  }, [project, path, version]);

  if (readable.length === 0) return <p className="kasten-studio-note">This Studio has no files yet.</p>;
  return (
    <section className="kasten-studio-source" aria-label="Source of this Studio">
      <ul className="kasten-studio-files" aria-label="Files">
        {readable.map((file) => (
          <li key={file.path}>
            <button type="button" aria-current={file.path === path ? "true" : undefined} onClick={() => setPath(file.path)}>
              {file.path}
              <span className="kasten-studio-size"> {file.size < 1024 ? `${file.size} B` : `${Math.round(file.size / 1024)} kB`}</span>
            </button>
          </li>
        ))}
      </ul>
      {problem ? (
        <p role="alert" className="kasten-studio-problem">
          {problem}
        </p>
      ) : (
        <pre className="kasten-studio-code" tabIndex={0} aria-label={path ? `Source of ${path}` : "Source"}>
          {text ?? "Loading…"}
        </pre>
      )}
    </section>
  );
}
