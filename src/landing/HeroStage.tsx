import { useEffect, type ReactNode, type RefObject } from "react";
import {
  animate,
  m,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import {
  Check,
  Compass,
  FileText,
  Globe2,
  Layers3,
  List,
  LockKeyhole,
  Search,
  Star,
  Users,
} from "lucide-react";
import { SPACE_SPECS } from "../../shared/spaces";
import { changeLabels } from "../../shared/analytics";
import AnimatedNumber from "../AnimatedNumber";
import { stateIcon } from "../changeStates";
import { glide } from "../motion";
import Ribbon from "./Ribbon";
import useMedia from "./useMedia";
import { snapshotDate, type LandingFigures } from "./data";

const rail = [
  [List, "Activity"],
  [Users, "People"],
  [Compass, "What changed?"],
  [FileText, "Governance"],
  [Layers3, "Spaces"],
] as const;

const Figure = ({ value }: { value?: number }) =>
  value == null ? <>—</> : <AnimatedNumber value={value} delay={0.6} />;

/** A working miniature of the Activity screen, tilted in perspective. Scrolling
 * settles it flat; on fine pointers it leans toward the cursor. Decorative: the
 * real figures it shows are repeated as text in the figures band below. */
export default function HeroStage({
  figures,
  hero,
}: {
  figures: LandingFigures | null;
  hero: RefObject<HTMLElement | null>;
}) {
  const reduce = useReducedMotion();
  const fine = useMedia("(hover: hover) and (pointer: fine)");
  const narrow = useMedia("(max-width: 760px)");
  const lean = !reduce && fine;

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const x = useSpring(pointerX, { stiffness: 110, damping: 18 });
  const y = useSpring(pointerY, { stiffness: 110, damping: 18 });
  useEffect(() => {
    const el = hero.current;
    if (!el || !lean) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointerX.set((e.clientX - r.left) / r.width - 0.5);
      pointerY.set((e.clientY - r.top) / r.height - 0.5);
    };
    const rest = () => {
      pointerX.set(0);
      pointerY.set(0);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", rest);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", rest);
    };
  }, [hero, lean, pointerX, pointerY]);

  // The stage tilts in on arrival, then flattens as the hero scrolls away.
  const arrival = useMotionValue(1);
  useEffect(() => {
    const controls = animate(arrival, 0, { ...glide, delay: 0.3 });
    return () => controls.stop();
  }, [arrival]);
  const { scrollYProgress } = useScroll({
    target: hero,
    offset: ["start start", "end start"],
  });
  const settle = useTransform(scrollYProgress, [0, 0.6], [1, 0]);
  const tilt = narrow ? 9 : 17;
  const rotateX = useTransform(
    () => settle.get() * tilt + arrival.get() * 16 - y.get() * 8,
  );
  const rotateY = useTransform(() => x.get() * 10);
  const scale = useTransform(settle, [1, 0], [0.95, 1]);

  const asOf = snapshotDate(figures?.asOf ?? null);
  return (
    <m.div
      className="hero-stage"
      aria-hidden="true"
      initial={{ opacity: 0, y: 70 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...glide, delay: 0.3 }}
    >
      <m.div
        className="stage-rig"
        style={reduce ? { rotateX: tilt * 0.6 } : { rotateX, rotateY, scale }}
      >
        <div className="stage-window">
          <div className="mock-appbar">
            <span className="mock-wordmark">
              Atlas <small>Curator intelligence</small>
            </span>
            <span className="mock-crumb">
              <Globe2 size={11} /> Activity <i>/</i> <b>Geo community</b>
            </span>
            <span className="mock-actions">
              <Search size={12} />
              <em>{asOf ? `Snapshot · ${asOf}` : "Loading snapshot…"}</em>
              <span>Sign in</span>
            </span>
          </div>
          <div className="mock-body">
            <div className="mock-rail">
              {rail.map(([Icon, label], i) => (
                <span key={label} className={i === 0 ? "is-active" : ""}>
                  <Icon size={12} />
                  {label}
                </span>
              ))}
              <small>Explore a space</small>
              {SPACE_SPECS.filter((s) => s[2] === "canonical")
                .slice(0, 5)
                .map(([id, name, , color]) => (
                  <span key={id} className="mock-space">
                    <i style={{ background: color }} />
                    {name}
                  </span>
                ))}
            </div>
            <div className="mock-main">
              <span className="mock-kicker">Atlas / Activity</span>
              <strong className="mock-title">Activity</strong>
              <div className="mock-tabs">
                <b>Overview</b>
                <span>What changed?</span>
                <span>Milestones</span>
                <span>Governance</span>
                <span>Space health</span>
              </div>
              <div className="mock-pulse">
                <div>
                  <span className="mock-eyebrow">
                    <i /> Community pulse
                  </span>
                  <strong>
                    Contributions,
                    <br />
                    <em>in context.</em>
                  </strong>
                  <small>
                    <b>
                      <Figure value={figures?.contributors} />
                    </b>{" "}
                    contributing records · last 90 days
                  </small>
                </div>
                <Ribbon values={figures?.rhythm} />
              </div>
              <div className="mock-metrics">
                <span>
                  Recorded contributions
                  <b className="is-lead">
                    <Figure value={figures?.recent} />
                  </b>
                </span>
                <span>
                  Contributing people
                  <b>
                    <Figure value={figures?.contributors} />
                  </b>
                </span>
                <span>
                  Proposals observed
                  <b>
                    <Figure value={figures?.proposals} />
                  </b>
                </span>
                <span>
                  People in the directory
                  <b>
                    <Figure value={figures?.people} />
                  </b>
                </span>
              </div>
            </div>
          </div>
        </div>

        <Float className="float-changes" depth={90} delay={0.9} drift={7}>
          <span className="float-label">What changed?</span>
          {(["increased", "first-observed", "returned"] as const).map(
            (state, i) => (
              <span className="float-state" data-state={state} key={state}>
                <span className="state-chip">
                  {stateIcon(state, 11)}
                  {changeLabels[state]}
                </span>
                <i style={{ width: `${[78, 46, 30][i]}%` }} />
              </span>
            ),
          )}
        </Float>

        <Float className="float-review" depth={130} delay={1.05} drift={9}>
          <span className="float-label">
            <LockKeyhole size={11} /> Team assessment · private
          </span>
          <span className="float-stars">
            {[0, 1, 2, 3, 4].map((i) => (
              <Star key={i} size={13} className={i < 4 ? "is-filled" : ""} />
            ))}
            <b>Gold</b>
          </span>
          <span className="float-citations">
            {[1, 2, 3].map((n) => (
              <em key={n}>{n}</em>
            ))}
            sources cited
          </span>
          <span className="float-complete">
            <Check size={12} /> Completed · audit saved
          </span>
        </Float>

        {!narrow && (
          <Float className="float-governance" depth={70} delay={1.2} drift={6}>
            <span className="float-label">
              <FileText size={11} /> Proposal · v1
            </span>
            <span className="float-track">
              <i className="is-done" />
              <i className="is-done" />
              <i className="is-done" />
            </span>
            <span className="float-steps">
              <span>Proposed</span>
              <span>Voting</span>
              <b>Executed</b>
            </span>
            <span className="float-tally">
              <i style={{ flex: 7 }} />
              <i style={{ flex: 1 }} />
              <i style={{ flex: 2 }} />
            </span>
          </Float>
        )}
      </m.div>
    </m.div>
  );
}

function Float({
  className,
  depth,
  delay,
  drift,
  children,
}: {
  className: string;
  depth: number;
  delay: number;
  drift: number;
  children: ReactNode;
}) {
  return (
    <m.div
      className={`stage-float ${className}`}
      initial={{ opacity: 0, z: 0, y: 24 }}
      animate={{ opacity: 1, z: depth, y: 0 }}
      transition={{ ...glide, delay }}
    >
      <m.div
        className="float-card"
        animate={{ y: [0, -drift, 0] }}
        transition={{
          duration: 5 + drift * 0.4,
          ease: "easeInOut",
          repeat: Infinity,
          delay: delay + 0.8,
        }}
      >
        {children}
      </m.div>
    </m.div>
  );
}
