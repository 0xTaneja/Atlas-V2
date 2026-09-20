import { useMemo, useState } from "react";
import { ArrowUpRight, Info, TrendingDown } from "lucide-react";
import type { Activity, Curator, Snapshot } from "../shared/model";
import { activityPresentation, activityTags } from "../shared/activity-tags";
import { activityStatus } from "../shared/analytics";
import {
  communityAttendanceUrl,
  communityCallsFor,
  communityCallSourceUrl,
} from "../shared/community-calls";
import TraceDialog from "./TraceDialog";
export default function ActivityTags({
  curator,
  events,
  snapshot,
}: {
  curator: Curator;
  events: Activity[];
  snapshot: Snapshot;
}) {
  const [explaining, setExplaining] = useState(false);
  const tags = useMemo(
    () => activityTags(curator, events, snapshot),
    [curator, events, snapshot],
  );
  const status = activityStatus(curator, events, snapshot);
  const calls = communityCallsFor(curator, snapshot);
  const { label, primaryTag, trend, work } = activityPresentation(status, tags);
  const statusReason =
    status === "active"
      ? "A recorded contribution or verified community-call attendance within the last 90 days."
      : status === "inactive"
        ? "The latest recorded contribution is more than 90 days old, and the source snapshot is fresh."
        : "There is not enough current, attributable history to determine activity. Missing data is not evidence of inactivity.";
  return (
    <div className="activity-summary" aria-label="Activity summary">
      <div className="activity-summary-line">
        <span
          className={`auto-status is-${status} ${primaryTag?.id ?? ""}`}
          title={primaryTag?.reason ?? statusReason}
        >
          <i aria-hidden="true" />
          {label}
        </span>
        {trend && (
          <span
            className="activity-trend"
            title={trend.reason}
            aria-label={`Less active: ${trend.reason}`}
          >
            <TrendingDown size={13} aria-hidden="true" /> Volume down
          </span>
        )}
        <button
          className="activity-explain"
          aria-label={`Explain activity for ${curator.name}`}
          aria-haspopup="dialog"
          onClick={() => setExplaining(true)}
        >
          <Info size={15} aria-hidden="true" />
        </button>
      </div>
      {work.length > 0 && (
        <div className="activity-tags" aria-label="Recent work types">
          <span className="activity-work-label">Includes</span>
          {work.map((t) => (
            <span
              key={t.id}
              className={`activity-tag ${t.id}`}
              title={t.reason}
              aria-label={t.label}
            >
              {t.label
                .replace(/^Active /, "")
                .replace(/^injection$/, "Injection")
                .replace(/^community calls$/, "Community calls")}
            </span>
          ))}
        </div>
      )}
      {explaining && (
        <TraceDialog
          title="Activity details"
          className="activity-explanation"
          onClose={() => setExplaining(false)}
        >
          <div className="activity-explanation-body">
            <h3>{curator.name}</h3>
            <p>
              Automatic observations from Geo. These are separate from an
              editor’s assessment.
            </p>
            <dl>
              <div>
                <dt>{label}</dt>
                <dd>{primaryTag?.reason ?? statusReason}</dd>
              </div>
              {tags
                .filter((t) => t.id !== primaryTag?.id)
                .map((t) => (
                  <div key={t.id}>
                    <dt>{t.label}</dt>
                    <dd>{t.reason}</dd>
                  </div>
                ))}
            </dl>
            {calls.length > 0 && (
              <section
                className="community-call-evidence"
                aria-label="Recorded community-call attendance"
              >
                <h4>Recorded community calls</h4>
                <ul>
                  {calls.map(({ call, attendance }) => (
                    <li key={call.id}>
                      <a
                        href={communityCallSourceUrl(call)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {call.name}
                        <ArrowUpRight size={13} aria-hidden="true" />
                      </a>
                      <span>
                        {snapshot.spaces.find((s) => s.id === call.spaceId)
                          ?.name ?? "Geo space"}{" "}
                        · Joined{" "}
                        <time dateTime={attendance.firstJoinedAt}>
                          {new Date(attendance.firstJoinedAt).toLocaleString(
                            undefined,
                            { dateStyle: "medium", timeStyle: "short" },
                          )}
                        </time>
                      </span>
                      <a
                        className="call-attendance-source"
                        href={communityAttendanceUrl(call)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        View Geo attendance record{" "}
                        <ArrowUpRight size={12} aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <p className="activity-explanation-note">
              Status uses a 90-day window. Volume and trend compare the latest
              two 30-day periods in the snapshot. Work types use 90 days of
              available evidence; missing tags do not mean no work was done.
            </p>
          </div>
        </TraceDialog>
      )}
    </div>
  );
}
