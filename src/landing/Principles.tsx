import { m } from "motion/react";
import {
  CircleHelp,
  Eye,
  LockKeyhole,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { spring } from "../motion";
import SectionHeading from "./SectionHeading";
import TiltCard from "./TiltCard";
import { revealAt } from "./reveal";

// The rules the workspace already follows, stated for a first-time reader.
const principles: [LucideIcon, string, string][] = [
  [
    Eye,
    "Contributors, not visitors",
    "Active always means a recorded contribution in the window. Atlas has no login or session data, and never suggests anyone is online.",
  ],
  [
    CircleHelp,
    "Missing is not negative",
    "A missing observation does not establish inactivity or a dormant account. Unknown stays unknown, and partial history is disclosed.",
  ],
  [
    LockKeyhole,
    "Public facts, private assessments",
    "Source records are open to everyone. Team reviews stay with invited editors, checked for conflicting edits and kept with their history.",
  ],
  [
    ShieldCheck,
    "Geo stays untouched",
    "Atlas writes only its own reviews. It never removes curators or submits governance changes to Geo.",
  ],
];

export default function Principles() {
  return (
    <section
      className="landing-section landing-principles"
      aria-labelledby="principles-title"
    >
      <SectionHeading
        id="principles-title"
        eyebrow="Principles"
        align="center"
        title={
          <>
            Evidence first. <em>Nothing invented.</em>
          </>
        }
      >
        Every number in Atlas comes from observed Geo history, and says where
        its knowledge ends.
      </SectionHeading>
      <div className="principle-grid">
        {principles.map(([Icon, title, text], i) => (
          <m.div key={title} {...revealAt(i)}>
            <TiltCard
              className="principle-card"
              whileHover={{ y: -4 }}
              transition={spring}
            >
              <span className="principle-icon" aria-hidden="true">
                <Icon size={18} />
              </span>
              <h3>{title}</h3>
              <p>{text}</p>
            </TiltCard>
          </m.div>
        ))}
      </div>
    </section>
  );
}
