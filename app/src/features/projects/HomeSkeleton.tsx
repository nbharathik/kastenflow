// Holds the project home's place while its code and data arrive, so the page
// shows at once and does not jump when the cards fill in.

export function HomeSkeleton() {
  return (
    <section className="mb-4" aria-hidden="true" data-testid="project-home-skeleton">
      <div className="mb-2 h-[28px] w-[140px] rounded-[var(--radius-sm)] bg-[var(--color-well)]" />
      <div className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-[120px] rounded-[var(--radius-md)] bg-[var(--color-well)]" />
        ))}
      </div>
    </section>
  );
}
