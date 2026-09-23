import type { ReactNode } from "react";
import { m } from "motion/react";
import {
  ArrowUpRight,
  Compass,
  FileText,
  HeartPulse,
  List,
  Milestone,
  Users,
  type LucideIcon,
} from "lucide-react";
import { spring } from "../motion";
import SectionHeading from "./SectionHeading";
import TiltCard from "./TiltCard";
import { revealAt } from "./reveal";
import {
  ActivityVisual,
  ChangesVisual,
  GovernanceVisual,
  HealthVisual,
  MilestonesVisual,
  PeopleVisual,
} from "./FeatureVisuals";

type Feature = {
  route: string;
  icon: LucideIcon;
  name: string;
  title: string;
  text: string;
  visual: ReactNode;
  size: "wide" | "narrow" | "third" | "full";
};

// Each card opens the workspace view it describes; the headlines are the views' own.
const features: Feature[] = [
  {
    route: "activity",
    icon: List,
    name: "Activity",
    title: "Contributions, in context.",
    text: "The whole community’s recorded work, from the last seven days to all available history. Filter by person, space or contribution type, open any source record and save the view.",
    visual: <ActivityVisual />,
    size: "wide",
  },
  {
    route: "curators",
    icon: Users,
    name: "People",
    title: "The people behind the knowledge.",
    text: "Visible filters, recent work first, X, GitHub and LinkedIn follower sorting, automatic activity labels, three-profile comparison and CSV export.",
    visual: <PeopleVisual />,
    size: "narrow",
  },
  {
    route: "changes",
    icon: Compass,
    name: "What changed?",
    title: "See the movement behind the numbers.",
    text: "Consecutive periods compared for every person, each change linked to the sources behind it.",
    visual: <ChangesVisual />,
    size: "third",
  },
  {
    route: "governance",
    icon: FileText,
    name: "Governance",
    title: "From a proposal to a recorded outcome.",
    text: "Authors, voting windows, recorded tallies and time to execution, with a direct link to each proposal in Geo.",
    visual: <GovernanceVisual />,
    size: "third",
  },
  {
    route: "health",
    icon: HeartPulse,
    name: "Space health",
    title: "Who carries each space.",
    text: "Members and editors, returning contributors and how concentrated the work is. A concentration measure, not a quality score.",
    visual: <HealthVisual />,
    size: "third",
  },
  {
    route: "milestones",
    icon: Milestone,
    name: "Milestones",
    title: "Progress you can trace to a source.",
    text: "Each curator’s firsts and returns, found in their recorded history. Every milestone opens the contribution that earned it.",
    visual: <MilestonesVisual />,
    size: "full",
  },
];

export default function Features() {
  return (
    <section
      className="landing-section landing-features"
      aria-labelledby="features-title"
    >
      <SectionHeading
        id="features-title"
        eyebrow="The workspace"
        title={
          <>
            From a single edit <em>to the whole community.</em>
          </>
        }
      >
        Six views over the same source history. Every figure opens the records
        behind it, and every record links back to Geo.
      </SectionHeading>
      <div className="feature-grid">
        {features.map(
          ({ route, icon: Icon, name, title, text, visual, size }, i) => (
            <m.div
              key={route}
              className={`feature-cell is-${size}`}
              {...revealAt(i % 3)}
            >
              <TiltCard
                className="feature-card"
                whileHover={{ y: -4 }}
                transition={spring}
              >
                <div className="feature-visual">{visual}</div>
                <div className="feature-copy">
                  <span className="feature-name">
                    <Icon size={14} aria-hidden="true" />
                    {name}
                  </span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                  <a className="feature-link" href={`#${route}`}>
                    Open {name.replace("?", "")}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                </div>
              </TiltCard>
            </m.div>
          ),
        )}
      </div>
    </section>
  );
}
