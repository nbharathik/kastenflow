// The key of a provider: typed here once, kept in the system keychain by the
// backend, and never shown again. An empty field keeps the stored key.

import { openUrl } from "../../../../../lib/api";
import { said } from "../../../../../lib/said";
import { Field, LinkButton } from "./Field";
import type { Preset } from "./presets";

interface Props {
  service: Preset;
  value: string;
  onChange(key: string): void;
  /** The person left the field. */
  onLeave(): void;
  /** A key is kept for the provider being changed, for the address in the form or for the one before. */
  stored: "here" | "before" | null;
  busy: boolean;
  onRemove(): void;
  /** Why the service refused the key, and the way to ask again. */
  refused: string | null;
  onRetry(): void;
}

export function KeyField({ service, value, onChange, onLeave, stored, busy, onRemove, refused, onRetry }: Props) {
  const hint =
    stored === "here"
      ? "Kept in this computer's keychain for this address. Leave this empty to keep it."
      : stored === "before"
        ? "The stored key belongs to the address before. It goes when you save; paste one for this address if it needs one."
        : service.group === "key"
          ? null
          : "Only if the server asks for one.";
  const page = service.keyUrl;
  return (
    <Field
      label="Key"
      aside={
        page && (
          <LinkButton label={`Get a key from ${service.label}, in your browser`} onClick={() => void openUrl(page).catch(said("Could not open the page"))}>
            Get a key
          </LinkButton>
        )
      }
      hint={
        (hint || stored) && (
          <span className="flex flex-wrap items-center gap-x-2">
            <span>{hint}</span>
            {stored && (
              <LinkButton disabled={busy} onClick={onRemove}>
                Remove key
              </LinkButton>
            )}
          </span>
        )
      }
    >
      {(ids) => (
        <>
          <input
            {...ids}
            className="ui-field"
            type="password"
            data-field="key"
            value={value}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={refused ? true : undefined}
            placeholder={stored === "here" ? "A new key replaces the stored one" : "Paste the key"}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onLeave}
          />
          {refused && (
            <div className="flex flex-wrap items-center gap-x-2 text-12">
              <span role="alert" className="min-w-0 text-danger [overflow-wrap:anywhere]">
                {refused}
              </span>
              <LinkButton onClick={onRetry}>Try again</LinkButton>
            </div>
          )}
        </>
      )}
    </Field>
  );
}
