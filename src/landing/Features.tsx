import type { ReactNode } from "react";
import { m } from "motion/react";
import {
  ArrowUpRight,
  Compass,
  FileText,
  Globe2,
  HeartPulse,
  List,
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
  MapVisual,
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
    text: "The whole community’s recorded work, from the last seven days to all available history. Filter by person, space or contribution type, switch the stream to achievements, open any source record and save the view.",
    visual: <ActivityVisual />,
    size: "wide",
  },
  {
    route: "season-1",
    icon: Users,
    name: "People",
    title: "The people behind the knowledge.",
    text: "Season 1 curators, Season 2 curators and Geo contributors on separate pages, with their Geo profile links, roles, locations, observed activity, three-profile comparison and CSV export. A Debates page follows every recorded debate, its participants and how the claim is voted.",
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
    text: "On the Spaces page: members and editors, returning contributors and how concentrated the work is. A concentration measure, not a quality score.",
    visual: <HealthVisual />,
    size: "third",
  },
  {
    route: "map",
    icon: Globe2,
    name: "Map",
    title: "A community you can spin.",
    text: "Curators placed on a globe by the location on their Geo profile. Drag it, hover a cluster, and open the people behind each point.",
    visual: <MapVisual />,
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
