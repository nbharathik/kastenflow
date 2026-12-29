// Holds the place of a project home's cards while their code and data arrive,
// so the page shows at once and does not jump when the cards fill in.

export function HomeSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true" data-testid="project-home-skeleton">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-[120px] rounded-[var(--radius-md)] bg-[var(--color-well)]" />
      ))}
    </div>
  );
}
