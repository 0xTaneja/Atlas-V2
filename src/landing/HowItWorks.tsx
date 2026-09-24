import { m } from "motion/react";
import {
  ArrowRight,
  Cloud,
  Database,
  LockKeyhole,
  MonitorSmartphone,
  RefreshCw,
  Server,
  type LucideIcon,
} from "lucide-react";
import { spring } from "../motion";
import SectionHeading from "./SectionHeading";
import TiltCard from "./TiltCard";
import { group, inView, revealAt, rise } from "./reveal";

/* The pipeline as it runs, one stage per node. The graph node lists what the
 * Neo4j database holds, because that is the part readers ask about. */
const stages: [LucideIcon, string, string, string][] = [
  [
    Cloud,
    "Geo testnet",
    "Public GraphQL API",
    "Spaces, memberships, edits, proposals, votes, debates and profiles.",
  ],
  [
    RefreshCw,
    "Sync worker",
    "Every five minutes, bounded",
    "Reads what changed since the last cursor and resolves each edit to its author.",
  ],
  [
    Database,
    "Neo4j",
    "One graph, two kinds of data",
    "The factual snapshot, and the private assessments with their audit history.",
  ],
  [
    Server,
    "Atlas API",
    "Node and Express",
    "Serves the public snapshot; checks the editor session before any private read or write.",
  ],
  [
    MonitorSmartphone,
    "Workspace",
    "React, in the browser",
    "Computes every figure from the snapshot it downloaded, so each number can open its sources.",
  ],
];

const notes: [string, string][] = [
  [
    "What Neo4j holds",
    "Curators, their Geo accounts, spaces, memberships and activities are graph nodes and relationships: a person PERFORMED an activity IN a space. Reviewer assessments are Annotation nodes with a revision number, and every save adds a ReviewEvent with the record before and after, so nothing an editor writes is ever overwritten silently.",
  ],
  [
    "Why a snapshot",
    "The worker writes one versioned snapshot of the factual data into the graph and to disk. The API serves that snapshot as a single document, and keeps serving the saved copy if the database is briefly unavailable, so public browsing never depends on a live query.",
  ],
  [
    "What the browser computes",
    "Activity status, seasons, achievements, comparisons and space health are all calculated from the snapshot on the reader's machine. That is why every figure can open the exact records behind it, and why a stale snapshot pauses the automatic labels instead of guessing.",
  ],
  [
    "What stays private",
    "Sign-in uses Privy with Google or an emailed code; editor access needs an invited address. Assessments, notes and cited sources live only in the graph behind that check. Atlas never writes to Geo and never removes anyone from it.",
  ],
];

export default function HowItWorks() {
  return (
    <section
      className="landing-section landing-how"
      aria-labelledby="how-title"
    >
      <SectionHeading
        id="how-title"
        eyebrow="How it works"
        title={
          <>
            From Geo’s public record <em>to a graph you can question.</em>
          </>
        }
      >
        Atlas is a small pipeline: a worker reads Geo’s testnet, a Neo4j graph
        keeps the facts beside the team’s private assessments, and the
        workspace does its arithmetic in the browser.
      </SectionHeading>
      <m.ol className="how-pipeline" variants={group(0.12, 0.1)} {...inView}>
        {stages.map(([Icon, name, kind, text], i) => (
          <m.li key={name} variants={rise}>
            <TiltCard
              className={`how-stage ${name === "Neo4j" ? "is-graph" : ""}`}
              whileHover={{ y: -4 }}
              transition={spring}
            >
              <span className="how-icon" aria-hidden="true">
                <Icon size={18} />
              </span>
              <span className="how-step">0{i + 1}</span>
              <h3>{name}</h3>
              <small>{kind}</small>
              <p>{text}</p>
            </TiltCard>
            {i < stages.length - 1 && (
              <span className="how-arrow" aria-hidden="true">
                <ArrowRight size={16} />
              </span>
            )}
          </m.li>
        ))}
      </m.ol>
      <div className="how-notes">
        {notes.map(([title, text], i) => (
          <m.div key={title} className="how-note" {...revealAt(i)}>
            <h3>
              {title === "What stays private" && (
                <LockKeyhole size={14} aria-hidden="true" />
              )}
              {title}
            </h3>
            <p>{text}</p>
          </m.div>
        ))}
      </div>
    </section>
  );
}
