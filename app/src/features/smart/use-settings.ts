// The settings of a smart page as a person changes them: the page shows the
// new value at once, the app keeps it after, and Undo puts the old one back.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { settingValues, type PageSetting, type SettingValue, type SettingValues } from "../../lib/vault/smart-types";
import { useWorkspace } from "../workspace/store";
import type { SmartBackend } from "./backend";
import { failureWords } from "./words";

export interface Settings {
  /** What the page declares, with the values shown now. */
  list: PageSetting[];
  /** The same as the page is told them; nothing when it declares none. */
  values: SettingValues | undefined;
  /** Shows a value in the page without keeping it: a word that is still being typed. */
  show(key: string, value: SettingValue): void;
  /** Shows a value and keeps it. */
  save(key: string, value: SettingValue): void;
}

const NONE: PageSetting[] = [];

export function useSettings(pagePath: string, declared: PageSetting[] | undefined, backend: SmartBackend): Settings {
  const kept = declared ?? NONE;
  const [mine, setMine] = useState<SettingValues>({});
  const known = useRef(kept);
  /** What was asked to be kept last, for each key: what a next change goes back to. */
  const asked = useRef<SettingValues>({});
  const saving = useRef(new Map<string, number>());

  // The app's word replaces the window's, except for a value that is still on its way there.
  useEffect(() => {
    known.current = kept;
    setMine((was) => Object.fromEntries(Object.entries(was).filter(([key, value]) => (saving.current.get(key) ?? 0) > 0 || (asked.current[key] !== undefined && asked.current[key] !== value))));
    for (const key of Object.keys(asked.current)) if (!saving.current.get(key)) delete asked.current[key];
  }, [kept]);
  // Another page in the same place has settings of its own.
  useEffect(() => {
    asked.current = {};
    setMine({});
  }, [pagePath]);

  const show = useCallback((key: string, value: SettingValue) => setMine((was) => (was[key] === value ? was : { ...was, [key]: value })), []);

  const keep = useCallback(
    async (key: string, value: SettingValue) => {
      const setting = known.current.find((one) => one.key === key);
      if (!setting) return false;
      const count = (by: number) => saving.current.set(key, (saving.current.get(key) ?? 0) + by);
      const before = asked.current[key] ?? setting.value;
      asked.current[key] = value;
      show(key, value);
      count(1);
      try {
        // The default is not written down, so a later version of the page may choose another.
        await backend.setSetting?.(pagePath, key, value === setting.default ? null : value);
        return true;
      } catch (err) {
        asked.current[key] = before;
        show(key, before);
        throw new Error(failureWords(err), { cause: err });
      } finally {
        count(-1);
      }
    },
    [backend, pagePath, show],
  );

  const save = useCallback(
    (key: string, value: SettingValue) => {
      const setting = known.current.find((one) => one.key === key);
      if (!setting) return;
      const before = asked.current[key] ?? setting.value;
      if (before === value) return show(key, value);
      const { toast } = useWorkspace.getState();
      keep(key, value).then(
        () => toast(`Changed “${setting.label}”`, { label: "Undo", run: () => keep(key, before), again: () => keep(key, value) }),
        (err: unknown) => toast(`Could not change “${setting.label}”. ${failureWords(err)}`, "failed"),
      );
    },
    [keep, show],
  );

  const list = useMemo(() => kept.map((one) => (mine[one.key] === undefined ? one : { ...one, value: mine[one.key]! })), [kept, mine]);
  const values = useMemo(() => (list.length > 0 ? settingValues(list) : undefined), [list]);
  return useMemo(() => ({ list, values, show, save }), [list, values, show, save]);
}
