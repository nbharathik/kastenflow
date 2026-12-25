// Settings → Pages → Templates: how many there are, the gallery, the template new
// journal days start from, and starter templates a newer Kasten added
// since this vault was made.

import { useEffect, useState } from "react";

import { useShell } from "../../../../lib/store";
import { Button } from "../../../../ui/Button";
import { useWorkspace } from "../../store";
import { templateLabel } from "../../../templates/catalog";
import { templateName, templates } from "../../tree";
import { Group, resetOf, Row } from "./parts";

export function TemplateSettings() {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const [missing, setMissing] = useState<string[]>([]);
  const [journal, setJournal] = useState<string | null>(null);

  useEffect(() => {
    client?.getConfig().then((config) => setJournal(config.journal_template ?? "journal"), () => {});
  }, [client]);

  const chooseJournal = async (name: string) => {
    if (!client) return;
    try {
      // Read again first: other groups write the same file.
      const current = await client.getConfig();
      await client.setConfig({ ...current, journal_template: name === "journal" ? null : name });
      setJournal(name);
      useWorkspace.getState().toast("New journal days start from this template");
    } catch (err) {
      useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
    }
  };
  const choices = templates(notes)
    .map((t) => ({ name: templateName(t), label: templateLabel(templateName(t)) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  // One that was renamed or deleted since: new days start as if it had never been chosen.
  const lost = journal !== null && journal !== "journal" && !choices.some((c) => c.name === journal);

  useEffect(() => {
    client?.missingTemplates().then(setMissing, () => {});
  }, [client, notes]);

  const addStarters = async () => {
    if (!client) return;
    try {
      const added = await client.addStarterTemplates();
      await useWorkspace.getState().refresh();
      setMissing([]);
      useWorkspace.getState().toast(`Added ${added.length} template${added.length === 1 ? "" : "s"}`);
    } catch (err) {
      useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
    }
  };

  return (
    <Group title="Templates">
      <Row id="templates.count" label={`${templates(notes).length} templates`}>
        <Button size="sm" icon="gallery" onClick={() => useShell.getState().openGallery({})}>
          Browse
        </Button>
      </Row>
      {journal !== null && (
        <Row id="templates.journal" detail={lost ? `The template “${templateLabel(journal)}” is not in this vault any more, so days start from the usual one.` : undefined} {...resetOf(journal, "journal", chooseJournal)}>
          <select aria-label="Journal days start from" value={journal} onChange={(e) => void chooseJournal(e.target.value)} className="ui-field kasten-set-select">
            {lost && <option value={journal}>{templateLabel(journal)} (missing)</option>}
            {!choices.some((c) => c.name === "journal") && <option value="journal">Journal</option>}
            {choices.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name === "journal" ? `${c.label} (the usual)` : c.label}
              </option>
            ))}
          </select>
        </Row>
      )}
      <Row id="templates.kits">
        <Button size="sm" icon="gallery" onClick={() => useShell.getState().openGallery({ kits: true })}>
          Browse kits
        </Button>
      </Row>
      {missing.length > 0 && (
        <Row id="templates.missing" label={`${missing.length} new starter template${missing.length === 1 ? "" : "s"}`} detail={missing.slice(0, 6).map(templateLabel).join(", ") + (missing.length > 6 ? "…" : "")}>
          <Button size="sm" tone="primary" onClick={() => void addStarters()}>
            Add them
          </Button>
        </Row>
      )}
    </Group>
  );
}
