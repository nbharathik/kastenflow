// The picture of an animation that waits for a decision. It is shown as an image, so nothing in it runs: its program starts only when
// a person has accepted it and pressed Play.

interface StillProps {
  /** The whole file, or the inside of its picture with the settings that give its size. */
  file?: string;
  inside?: string;
  settings?: unknown;
  title: string;
}

const side = (settings: unknown, key: "width" | "height", usual: number): number => {
  const value = (settings as Record<string, unknown> | null | undefined)?.[key];
  return typeof value === "number" && value > 0 ? value : usual;
};

export default function Still({ file, inside, settings, title }: StillProps) {
  const [w, h] = [side(settings, "width", 960), side(settings, "height", 540)];
  const svg = file ?? `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inside ?? ""}</svg>`;
  return <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt={`The picture of ${title}`} className="mb-2 max-h-72 max-w-full rounded-md border border-line" />;
}
