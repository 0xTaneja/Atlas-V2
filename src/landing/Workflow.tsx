import { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  m,
  useInView,
  useScroll,
  useSpring,
} from "motion/react";
import {
  BookOpen,
  Check,
  FileText,
  History,
  LockKeyhole,
  Pin,
  ShieldCheck,
  Star,
  Users,
  Vote,
  type LucideIcon,
} from "lucide-react";
import { ease } from "../motion";
import SectionHeading from "./SectionHeading";

const steps: [LucideIcon, string, string][] = [
  [
    Users,
    "Trace",
    "Open a curator’s record: their overview, achievements and every observed contribution, across the spaces they work in.",
  ],
  [
    Pin,
    "Cite",
    "Save the sources that matter to the review. Each citation is numbered and keeps the exact version it was captured from.",
  ],
  [
    Star,
    "Assess",
    "Classify the record, rate it from one to five stars, from Copper to Platinum, assign a Geo team role and set an owner, priority and due date. The quick assessment does the same in one line per person.",
  ],
  [
    ShieldCheck,
    "Complete",
    "Revision checks stop two editors overwriting each other, and every save is kept in the review’s audit history.",
  ],
];

/** The editor review flow. On wide screens the panel stays in place while the
 * steps scroll past it; the step nearest the middle of the screen is shown. */
export default function Workflow() {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({
    target: list,
    offset: ["start 65%", "end 45%"],
  });
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 26 });
  return (
    <section
      className="landing-section landing-workflow"
      aria-labelledby="workflow-title"
    >
      <div className="workflow-inner">
        <SectionHeading
          id="workflow-title"
          eyebrow="For invited editors"
          icon={<LockKeyhole size={12} aria-hidden="true" />}
          title={
            <>
              From a source record <em>to a signed-off review.</em>
            </>
          }
        >
          Editors write private team assessments beside the public record. Atlas
          keeps its reviews to itself: it never removes curators or submits
          changes to Geo.
        </SectionHeading>
        <div className="workflow-body">
          <ol className="workflow-steps" ref={list}>
            <m.i
              className="workflow-progress"
              aria-hidden="true"
              style={{ scaleY: progress }}
            />
            {steps.map(([Icon, title, text], i) => (
              <Step
                key={title}
                index={i}
                active={active === i}
                onActive={setActive}
                icon={Icon}
                title={title}
                text={text}
              />
            ))}
          </ol>
          <div className="workflow-panel" aria-hidden="true">
            <div className="review-window">
              <div className="review-window-bar">
                <span>
                  <LockKeyhole size={12} /> Editor workspace
                </span>
                <em>
                  Step {active + 1} of {steps.length}
                </em>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  key={active}
                  className="review-scene"
                  initial={{ opacity: 0, y: 14, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.98 }}
                  transition={{ duration: 0.32, ease }}
                >
                  <Scene step={active} />
                </m.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Step({
  index,
  active,
  onActive,
  icon: Icon,
  title,
  text,
}: {
  index: number;
  active: boolean;
  onActive: (i: number) => void;
  icon: LucideIcon;
  title: string;
  text: string;
}) {
  const ref = useRef<HTMLLIElement>(null);
  // A thin band across the middle of the viewport decides the current step.
  const centred = useInView(ref, { margin: "-45% 0px -45% 0px" });
  useEffect(() => {
    if (centred) onActive(index);
  }, [centred, index, onActive]);
  return (
    <li
      ref={ref}
      className={`workflow-step ${active ? "is-active" : ""}`}
      aria-current={active ? "step" : undefined}
    >
      <span className="step-mark" aria-hidden="true">
        <Icon size={16} />
      </span>
      <div>
        <span className="step-number">0{index + 1}</span>
        <h3>{title}</h3>
        <p>{text}</p>
        <div className="step-scene" aria-hidden="true">
          <Scene step={index} />
        </div>
      </div>
    </li>
  );
}

/* One scene per step, drawn with the workspace's own review vocabulary. The
 * curator is an outline, not a real record. */
function Scene({ step }: { step: number }) {
  if (step === 0)
    return (
      <div className="scene scene-trace">
        <div className="scene-profile">
          <span className="scene-avatar" />
          <span>
            <span className="fv-line is-name" />
            <small>
              <i /> AI · Active
            </small>
          </span>
        </div>
        <div className="scene-tabs">
          <span>Overview</span>
          <span>Achievements</span>
          <b>Activity</b>
        </div>
        {(
          [
            [BookOpen, "Published an edit"],
            [FileText, "Submitted a proposal"],
            [Vote, "Cast a governance vote"],
          ] as const
        ).map(([Icon, label]) => (
          <div className="scene-row" key={label}>
            <Icon size={13} />
            {label}
          </div>
        ))}
      </div>
    );
  if (step === 1)
    return (
      <div className="scene scene-cite">
        <div className="scene-source">
          <small>Source record</small>
          <span className="fv-line is-name" />
          <span className="fv-line" />
          <b className="scene-saved">
            <Check size={13} /> Saved to this review
          </b>
        </div>
        <div className="scene-tray">
          <span>
            <Pin size={12} /> Review sources
          </span>
          <span className="scene-citations">
            {[1, 2, 3].map((n) => (
              <em key={n}>{n}</em>
            ))}
          </span>
        </div>
      </div>
    );
  if (step === 2)
    return (
      <div className="scene scene-assess">
        <div className="scene-field">
          Classification <b>Confirmed curator</b>
        </div>
        <div className="scene-field">
          Rating
          <span className="scene-stars">
            {[0, 1, 2, 3, 4].map((i) => (
              <Star key={i} size={14} className={i < 4 ? "is-filled" : ""} />
            ))}
          </span>
          <em className="scene-tier">Gold</em>
        </div>
        <div className="scene-field">
          Geo team
          <span className="scene-roles">
            <em>Content Editor</em>
          </span>
        </div>
        <div className="scene-fields">
          <span>
            Owner <b>You</b>
          </span>
          <span>
            Priority <b>High</b>
          </span>
          <span>
            Due <b>Friday</b>
          </span>
        </div>
      </div>
    );
  return (
    <div className="scene scene-complete">
      <span className="scene-badge">
        <Check size={14} /> Review completed
      </span>
      <ul className="scene-audit">
        {[
          ["Assessment saved", "Revision 3"],
          ["Citation 3 attached", "Revision 2"],
          ["Review opened", "Revision 1"],
        ].map(([what, rev]) => (
          <li key={what}>
            <History size={12} />
            <span>{what}</span>
            <small>{rev}</small>
          </li>
        ))}
      </ul>
      <small className="scene-note">
        <ShieldCheck size={12} /> Revision checked · audit history kept
      </small>
    </div>
  );
}
