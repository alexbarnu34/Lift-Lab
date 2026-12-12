export function InviteSkeleton() {
  return (
    <div className="stack" aria-busy="true" aria-label="Loading the invite">
      <div className="skeleton" style={{ height: 96 }} />
      <div className="skeleton" style={{ height: 320 }} />
    </div>
  );
}

export function InviteProblem({ kind, onRetry }: { kind: "unknown" | "error"; onRetry?: () => void }) {
  if (kind === "unknown") {
    return (
      <div className="stack stack--tight">
        <h1>This invite link does not work</h1>
        <p className="muted">It may be mistyped or no longer active. Ask the label that invited you for a new link.</p>
      </div>
    );
  }
  return (
    <div className="stack stack--tight">
      <h1>We could not open your invite</h1>
      <p className="muted">The server did not answer. Check your connection and try again.</p>
      <div><button className="btn btn--secondary" type="button" onClick={onRetry}>Try again</button></div>
    </div>
  );
}
