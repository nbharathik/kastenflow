// What the box that asks for an animation and an answer of the chat both show: the animation itself, run from memory, the line that
// says what is being done, and what is left to put right.

import "../setup";

import { AnimationView, type CheckResult } from "@kasten-slides/animation";
import { useEffect, useMemo, useState } from "react";

import { Disclosure } from "../../../ui/Disclosure";
import { useWorkspace } from "../../workspace/store";
import { fileOf } from "../draw";
import { Remarks } from "../panel/Remarks";
import { assetInputs } from "../use-animation";
import { usePageTheme } from "../VaultAnimation";
import { type Doing, inWords, leftIn, type Program } from "./writer";

/** A program that is not in the vault, alive. */
export function Living({ program }: { program: Program }) {
  const client = useWorkspace((s) => s.client);
  const theme = usePageTheme();
  const { settings, code } = program;
  const file = useMemo(() => {
    try {
      return fileOf(settings, code);
    } catch {
      return null;
    }
  }, [settings, code]);
  const [inputs, setInputs] = useState<Record<string, string>>();
  useEffect(() => {
    if (!client || !file?.settings.inputs?.some((input) => input.asset)) return;
    let gone = false;
    void assetInputs(client, file).then((found) => !gone && setInputs(found));
    return () => {
      gone = true;
    };
  }, [client, file]);
  if (!file) return <p role="status">This program cannot be shown.</p>;
  return <AnimationView file={file} inputs={inputs} theme={theme} trusted />;
}

export function DoingLine({ now }: { now: Doing }) {
  return (
    <span role="status" className="kasten-animation-doing">
      <span className="ui-spinner" aria-hidden="true" />
      {inWords(now)}
    </span>
  );
}

/** What is left to put right, folded into one line. A program that does not run says so openly. */
export function Remains({ result }: { result: Pick<CheckResult, "error" | "warnings"> | null }) {
  if (!result) return null;
  const left = leftIn(result);
  if (left === 0) return null;
  if (result.error) return <Remarks result={result} />;
  return (
    <Disclosure title={left === 1 ? "One thing left to put right" : `${left} things left to put right`}>
      <Remarks result={result} />
    </Disclosure>
  );
}
