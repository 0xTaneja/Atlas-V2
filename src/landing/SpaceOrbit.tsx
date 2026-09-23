import { useEffect, useRef, useState } from "react";
import {
  animate,
  m,
  useAnimationFrame,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { SPACE_SPECS } from "../../shared/spaces";
import { ease } from "../motion";
import SectionHeading from "./SectionHeading";
import { revealAt } from "./reveal";

const spaces = SPACE_SPECS.filter((s) => s[2] === "canonical").map(
  ([id, name, , color, tagline]) => ({ id, name, color, tagline }),
);
// The ring's far edge leans away: a floor seen from above.
const TILT = 64;
const angleOf = (i: number) => (i / spaces.length) * 360;

/** Geo's canonical spaces on a slowly turning ring. The ring lies in a tilted
 * plane; each label counter-rotates so it always faces the reader. Choosing a
 * space in the list turns the ring to bring it to the front. */
export default function SpaceOrbit() {
  const reduce = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const visible = useInView(stage, { margin: "80px" });
  const [focus, setFocus] = useState<number | null>(null);
  const spin = useMotionValue(0);
  useAnimationFrame((_, delta) => {
    if (!visible || reduce || focus != null) return;
    spin.set(spin.get() + delta * 0.007);
  });
  useEffect(() => {
    if (focus == null) return;
    // 90° is the point of the ring nearest the reader; take the shorter way round.
    const from = spin.get();
    const turn = ((((90 - angleOf(focus) - from) % 360) + 540) % 360) - 180;
    const controls = animate(
      spin,
      from + turn,
      reduce ? { duration: 0 } : { type: "spring", stiffness: 55, damping: 15 },
    );
    return () => controls.stop();
  }, [focus, reduce, spin]);
  const plane = useTransform(
    spin,
    (s) => `rotateX(${TILT}deg) rotateZ(${s}deg)`,
  );
  const upright = useTransform(
    spin,
    (s) => `rotateZ(${-s}deg) rotateX(${-TILT}deg)`,
  );
  const current = focus == null ? null : spaces[focus];
  return (
    <section
      className="landing-section landing-spaces"
      aria-labelledby="spaces-title"
    >
      <div className="spaces-copy">
        <SectionHeading
          id="spaces-title"
          eyebrow="Spaces"
          title={
            <>
              Ten spaces. <em>One connected record.</em>
            </>
          }
        >
          Atlas follows contributors across Geo’s canonical spaces. An action
          that spans several spaces counts once overall and once in each space
          it touches. Work without a space stays explicitly unattributed.
        </SectionHeading>
        <ul className="space-list" onMouseLeave={() => setFocus(null)}>
          {spaces.map((s, i) => (
            <m.li key={s.id} {...revealAt(i % 5)}>
              <a
                href={`#space/${s.id}`}
                className={focus === i ? "is-focus" : ""}
                onMouseEnter={() => setFocus(i)}
                onFocus={() => setFocus(i)}
                onBlur={() => setFocus(null)}
              >
                <i style={{ background: s.color }} aria-hidden="true" />
                {s.name}
                <ArrowUpRight size={12} aria-hidden="true" />
              </a>
            </m.li>
          ))}
        </ul>
      </div>
      <m.div
        className="orbit"
        ref={stage}
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.92 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.9, ease }}
      >
        {/* The rings are painted as a separate floor: inside the labels' 3D
            context the compositor can sort the floor above what stands on it. */}
        <m.div className="orbit-floor" style={{ transform: plane }}>
          <span className="orbit-ring is-outer" />
          <span className="orbit-ring is-inner" />
        </m.div>
        <m.div className="orbit-plane" style={{ transform: plane }}>
          {spaces.map((s, i) => (
            <span
              key={s.id}
              className={`orbit-node ${focus === i ? "is-focus" : ""}`}
              style={{
                transform: `rotate(${angleOf(i)}deg) translateX(var(--orbit-r)) rotate(${-angleOf(i)}deg)`,
              }}
            >
              <OrbitLabel
                spin={spin}
                upright={upright}
                angle={angleOf(i)}
                color={s.color}
                name={s.name}
              />
            </span>
          ))}
          <m.span className="orbit-core" style={{ transform: upright }}>
            <span className="orbit-core-card">
              <svg viewBox="0 0 64 64" width="46" height="46">
                <circle cx="32" cy="32" r="23" />
                <path d="m42 22-7 15-13 5 6-15Z" />
                <circle cx="32" cy="32" r="3" className="pin" />
              </svg>
              <b>{current?.name ?? "Geo"}</b>
              <small>
                {current?.tagline ?? `${spaces.length} canonical spaces`}
              </small>
            </span>
          </m.span>
        </m.div>
      </m.div>
    </section>
  );
}

function OrbitLabel({
  spin,
  upright,
  angle,
  color,
  name,
}: {
  spin: MotionValue<number>;
  upright: MotionValue<string>;
  angle: number;
  color: string;
  name: string;
}) {
  // Labels on the far side of the ring fade back; the near side stays crisp.
  const opacity = useTransform(
    spin,
    (s) => 0.42 + 0.58 * ((1 + Math.sin(((angle + s) * Math.PI) / 180)) / 2),
  );
  return (
    <m.span className="orbit-label" style={{ transform: upright, opacity }}>
      {/* The stack stands on its point of the ring, so the floor never cuts it. */}
      <span className="orbit-stack">
        <span className="orbit-chip">{name}</span>
        <span className="orbit-stem" />
        <i className="orbit-pin" style={{ background: color }} />
      </span>
    </m.span>
  );
}
