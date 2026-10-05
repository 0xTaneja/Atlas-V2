import { useEffect, useState } from "react";
import { Eye, Info, RefreshCw } from "lucide-react";
import type { VisitReport } from "../server/visits";
import { api } from "./api";

const PAGE_NAMES: Record<string, string> = {
  landing: "Landing page",
  activity: "Activity",
  changes: "What changed?",
  governance: "Governance",
  spaces: "Spaces",
  "season-1": "Season 1 curators",
  "season-2": "Season 2 curators",
  "geo-contributors": "Geo contributors",
  debates: "Debates",
  map: "Map",
  curator: "Curator profiles",
  proposals: "Proposals",
  reports: "Team assessments",
};
const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** Page views and visitors, read from the API by editors only. A visitor is
 * one browser per page per day; the count across days is visitor-days. */
export default function VisitStats() {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<VisitReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const load = (span: number) => {
    setLoading(true);
    setError("");
    api<VisitReport>(`/visits?days=${span}`)
      .then(setReport)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  };
  useEffect(() => load(days), [days]);
  const peak = Math.max(1, ...(report?.daily.map((d) => d.views) ?? [1]));
  return (
    <section className="visit-stats" aria-labelledby="visits-title">
      <header className="engagement-heading">
        <div>
          <span className="product-eyebrow">
            <Eye size={13} />
            VISITS
          </span>
          <h3 id="visits-title">Who reads Atlas</h3>
        </div>
        <p>
          <Info size={13} />
          Page views and visitors, counted by the API. A visitor is one browser
          per page per UTC day; no address is stored. Editors only.
        </p>
      </header>
      <div className="visit-controls">
        <select
          aria-label="Visit period"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
        <button
          className="text-link"
          onClick={() => load(days)}
          disabled={loading}
        >
          <RefreshCw size={13} className={loading ? "spin" : ""} /> Refresh
        </button>
        {report && (
          <span className="visit-totals">
            <b>{report.totals.views.toLocaleString()}</b> views ·{" "}
            <b>{report.totals.visitors.toLocaleString()}</b> visitor-days ·{" "}
            {day(report.from)} – {day(report.to)}
          </span>
        )}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {report && (
        <div className="visit-grid">
          <div className="insight-table-scroll">
            <table className="insight-table visit-table">
              <thead>
                <tr>
                  <th>Page</th>
                  <th>Views</th>
                  <th>Visitor-days</th>
                </tr>
              </thead>
              <tbody>
                {report.pages.map((p) => (
                  <tr key={p.page}>
                    <th>{PAGE_NAMES[p.page] ?? p.page}</th>
                    <td>{p.views.toLocaleString()}</td>
                    <td>{p.visitors.toLocaleString()}</td>
                  </tr>
                ))}
                {!report.pages.length && (
                  <tr>
                    <td colSpan={3}>No visits recorded in this period yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div
            className="visit-days"
            role="img"
            aria-label={`Daily page views for the last ${report.days} days`}
          >
            {report.daily.map((d) => (
              <span
                key={d.day}
                title={`${day(d.day)}: ${d.views} views · ${d.visitors} visitors`}
                style={{ height: `${Math.max(4, (100 * d.views) / peak)}%` }}
                data-empty={d.views ? undefined : ""}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
