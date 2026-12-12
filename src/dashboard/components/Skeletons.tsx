// Loading placeholders in the shape of what is coming (cards, table rows, a chart), so nothing jumps when data lands.
// They pulse flat (no shimmer, no gradient); under reduced motion they stay still.

export function TargetsSkeleton() {
  return (
    <div className="targets" aria-hidden="true">
      {[0, 1, 2, 3].map((key) => (
        <div key={key} className="card skel-card">
          <span className="skeleton skeleton--circle" />
          <span className="skeleton skeleton--line" style={{ width: "60%" }} />
          <span className="skeleton" style={{ height: 36, width: "70%" }} />
          <span className="skeleton skeleton--line" style={{ width: "80%" }} />
        </div>
      ))}
    </div>
  );
}

export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="card skel-table" aria-hidden="true">
      <div className="skel-table__head" />
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skel-row">
          <span className="skeleton skeleton--circle" />
          <span className="skeleton skeleton--line" style={{ width: `${55 - index * 5}%` }} />
          <span className="skeleton skeleton--line" />
          <span className="skeleton skeleton--line" />
        </div>
      ))}
    </div>
  );
}

const BAR_HEIGHTS = [18, 22, 20, 26, 24, 30, 96, 52, 34, 30, 36, 32, 28, 34, 30, 26];

export function ChartSkeleton() {
  return (
    <div className="card skel-chart" aria-hidden="true">
      <span className="skeleton skeleton--line" style={{ width: 180 }} />
      <span className="skeleton skeleton--line" style={{ width: 260 }} />
      <div className="skel-bars">
        {BAR_HEIGHTS.map((height, index) => <span key={index} className="skeleton" style={{ height: `${height}%` }} />)}
      </div>
    </div>
  );
}

/** Loading the country section: the table's first five rows and the daily chart. */
export function GeoSkeleton() {
  return (
    <div className="geo" aria-busy="true" aria-label="Loading the country data">
      <RowsSkeleton rows={5} />
      <ChartSkeleton />
    </div>
  );
}
