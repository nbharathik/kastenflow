import { useEffect, useState } from "react";

import { usePresence } from "../../lib/presence";
import { Button } from "../../ui/Button";
import { Cell, Section } from "./Section";
import { groupColours, valueOf, withPrefix, zIndexes } from "./read-tokens";

interface Props {
  /** Every custom property the stylesheet declares. */
  names: readonly string[];
  /** The stylesheet's text, for the z-index values. */
  css: string;
}

const SAMPLE = "The quick brown fox jumps over the lazy dog";

export function TokensSection({ names, css }: Props) {
  return (
    <>
      <ColourSection names={names} />
      <TypeSection names={names} />
      <ShapeSection names={names} />
      <MotionSection names={names} />
      <ZSection css={css} names={names} />
    </>
  );
}

function ColourSection({ names }: { names: readonly string[] }) {
  return (
    <Section id="colour" title="Colour tokens" note="Every --color-* property, with its value for the theme and accent showing now.">
      {groupColours(names).map((group) => (
        <div key={group.title}>
          <h3>{group.title}</h3>
          <div className="design-grid">
            {group.names.map((name) => (
              <Cell key={name} name={name} value={valueOf(name)} lead={<span className="design-swatch" style={{ background: `var(${name})` }} />} />
            ))}
          </div>
        </div>
      ))}
    </Section>
  );
}

function TypeSection({ names }: { names: readonly string[] }) {
  return (
    <Section id="type" title="Type" note="The size scale (--text-*) and the three weights, each drawn as a line of text.">
      <h3>Sizes</h3>
      {withPrefix(names, "--text-").map((name) => (
        <div key={name} className="design-sample">
          <span className="design-value">
            text-{name.slice("--text-".length)} ({valueOf(name)})
          </span>
          <span style={{ fontSize: `var(${name})` }}>{SAMPLE}</span>
        </div>
      ))}
      <h3>Weights</h3>
      <div className="design-sample">
        <span className="design-value">font-normal</span>
        <span className="font-normal text-16">{SAMPLE}</span>
      </div>
      <div className="design-sample">
        <span className="design-value">font-medium</span>
        <span className="font-medium text-16">{SAMPLE}</span>
      </div>
      <div className="design-sample">
        <span className="design-value">font-semibold</span>
        <span className="font-semibold text-16">{SAMPLE}</span>
      </div>
      <h3>Families</h3>
      {withPrefix(names, "--font-").map((name) => (
        <div key={name} className="design-sample">
          <span className="design-value">{name}</span>
          <span style={{ fontFamily: `var(${name})` }}>{SAMPLE}</span>
        </div>
      ))}
    </Section>
  );
}

function ShapeSection({ names }: { names: readonly string[] }) {
  const sizes = [...withPrefix(names, "--control"), ...withPrefix(names, "--row"), ...withPrefix(names, "--gutter")];
  return (
    <Section id="shape" title="Radii, shadows, spacing" note="Corners, layered shadows and the 4-point spacing scale, plus the control heights.">
      <h3>Radii</h3>
      <div className="design-grid">
        {withPrefix(names, "--radius").map((name) => (
          <Cell key={name} name={name} value={valueOf(name)} lead={<span className="design-radius" style={{ borderRadius: `var(${name})` }} />} />
        ))}
      </div>
      <h3>Shadows</h3>
      <div className="design-grid">
        {withPrefix(names, "--shadow-").map((name) => (
          <div key={name}>
            <div className="design-shadow" style={{ boxShadow: `var(${name})` }} />
            <Cell name={name} />
          </div>
        ))}
      </div>
      <h3>Spacing</h3>
      <div className="design-grid">
        {withPrefix(names, "--space-").map((name) => (
          <Cell key={name} name={name} value={valueOf(name)} lead={<span className="design-space" style={{ width: `var(${name})` }} />} />
        ))}
      </div>
      <h3>Control heights and the content edge</h3>
      <div className="design-grid">
        {sizes.map((name) => (
          <Cell key={name} name={name} value={valueOf(name)} />
        ))}
      </div>
    </Section>
  );
}

/** A box that enters and leaves through `usePresence`, as a surface of the app does. */
function MotionSample({ name }: { name: string }) {
  const ms = Number.parseFloat(valueOf(name)) || 0;
  const [open, setOpen] = useState(false);
  const { present, state } = usePresence(open, ms);
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (!present) {
      setEntered(false);
      return;
    }
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, [present]);
  const shown = open && entered && state === "open";
  return (
    <div>
      <Button size="sm" onClick={() => setOpen((was) => !was)}>
        {open ? "Leave" : "Enter"}
      </Button>
      <div className="design-box" style={{ marginTop: "var(--space-2)" }}>
        {present && (
          <span
            data-state={state}
            style={{
              opacity: shown ? 1 : 0,
              transform: shown ? "none" : "translateY(var(--space-2))",
              transition: `opacity var(${name}) var(--ease-standard), transform var(${name}) var(--ease-standard)`,
            }}
          >
            {name.slice(2)}
          </span>
        )}
      </div>
    </div>
  );
}

function MotionSection({ names }: { names: readonly string[] }) {
  const durations = withPrefix(names, "--motion-");
  return (
    <Section id="motion" title="Motion" note="Durations and easing. Each button plays an enter and a leave with the presence helper; nothing moves while motion is off.">
      <div className="design-grid">
        {withPrefix(names, "--ease-").map((name) => (
          <Cell key={name} name={name} value={valueOf(name)} />
        ))}
        {durations.map((name) => (
          <div key={name}>
            <Cell name={name} value={valueOf(name)} />
            <MotionSample name={name} />
          </div>
        ))}
      </div>
    </Section>
  );
}

function ZSection({ css, names }: { css: string; names: readonly string[] }) {
  const tokens = withPrefix(names, "--z-");
  const written = zIndexes(css);
  return (
    <Section id="z" title="Z scale" note={tokens.length ? "The z-index tokens." : "There are no z-index tokens yet. These are the values the loaded stylesheets write."}>
      <div className="design-grid">
        {tokens.map((name) => (
          <Cell key={name} name={name} value={valueOf(name)} />
        ))}
        {written.map((value) => (
          <Cell key={value} name={`z-index: ${value}`} />
        ))}
      </div>
    </Section>
  );
}
