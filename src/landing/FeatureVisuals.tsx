import type { CSSProperties } from "react";
import { m } from "motion/react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  FileText,
  MessageCircle,
  Vote,
} from "lucide-react";
import { SPACE_SPECS } from "../../shared/spaces";
import { changeLabels } from "../../shared/analytics";
import { stateIcon } from "../changeStates";
import { bouncy, ease } from "../motion";
import { group, inView, rise } from "./reveal";

/* Illustrations for the feature cards. They use the product's real vocabulary
 * (windows, change states, milestone rules, space colours) and abstract lines
 * where a person or proposal name would be, so nothing reads as a real record. */

const space = (name: string) =>
  SPACE_SPECS.find((s) => s[1] === name)?.[3] ?? "#9aa59e";

/* Thin lines and bars grow when their whole card arrives: a 2px element is a
 * poor intersection target of its own. */
const grow = (delay = 0, duration = 0.9) => ({
  hidden: { scaleX: 0 },
  shown: { scaleX: 1, transition: { duration, ease, delay } },
});

const slide = {
  hidden: { opacity: 0, x: -14 },
  shown: { opacity: 1, x: 0, transition: { duration: 0.45, ease } },
};

export function ActivityVisual() {
  const records = [
    [BookOpen, "Published an edit", "Crypto"],
    [FileText, "Submitted a proposal", "AI"],
    [Vote, "Cast a governance vote", "Health"],
    [MessageCircle, "Recorded a debate edit", "World Affairs"],
  ] as const;
  return (
    <div className="fv-activity" aria-hidden="true">
      <div className="fv-windows">
        {["7d", "30d", "90d", "6m", "1y", "All"].map((w) => (
          <span key={w} className={w === "90d" ? "is-on" : ""}>
            {w}
          </span>
        ))}
      </div>
      <m.ul variants={group(0.09, 0.15)} {...inView}>
        {records.map(([Icon, label, name]) => (
          <m.li key={label} variants={slide}>
            <span className="fv-icon">
              <Icon size={14} />
            </span>
            <span>
              <b>{label}</b>
              <small>
                <i style={{ background: space(name) }} />
                {name}
              </small>
            </span>
            <ArrowUpRight size={13} />
          </m.li>
        ))}
      </m.ul>
    </div>
  );
}

export function PeopleVisual() {
  const people = [
    ["Crypto", 38, [3, 5, 2, 6, 4, 7]],
    ["AI", 262, [6, 4, 7, 5, 8, 6]],
    ["Health", 145, [2, 3, 5, 4, 3, 5]],
  ] as const;
  return (
    <div className="fv-people" aria-hidden="true">
      <span className="fv-compare">
        <Check size={12} /> Compare 3 profiles
      </span>
      {people.map(([topic, hue, rhythm], i) => (
        <div
          className="fv-person"
          key={topic}
          style={{ "--i": i - 1, "--hue": hue } as CSSProperties}
        >
          <span className="fv-avatar" />
          <span className="fv-line is-name" />
          <span className="fv-line" />
          <span className="fv-topic">
            <i style={{ background: space(topic) }} />
            {topic}
          </span>
          <span className="fv-rhythm">
            {rhythm.map((h, j) => (
              <i key={j} style={{ height: `${h * 11}%` }} />
            ))}
          </span>
          <span className="fv-status">Active</span>
        </div>
      ))}
    </div>
  );
}

export function ChangesVisual() {
  // Previous and latest period, as shares of one scale.
  const rows = [
    ["increased", 34, 88],
    ["decreased", 80, 38],
    ["first-observed", 0, 56],
    ["returned", 0, 44],
    ["quieter", 62, 0],
  ] as const;
  return (
    <m.ul className="fv-changes" variants={group(0.07, 0.1)} {...inView}>
      {rows.map(([state, before, after]) => (
        <m.li key={state} data-state={state} variants={rise}>
          <span className="state-chip">
            {stateIcon(state, 11)}
            {changeLabels[state]}
          </span>
          <span className="fv-pair" aria-hidden="true">
            <i style={{ width: `${before}%` }} />
            <i style={{ width: `${after}%` }} />
          </span>
        </m.li>
      ))}
    </m.ul>
  );
}

export function GovernanceVisual() {
  return (
    <m.div className="fv-governance" aria-hidden="true" {...inView}>
      <div className="fv-proposal">
        <span className="fv-icon">
          <FileText size={14} />
        </span>
        <span>
          <small>Crypto · v1</small>
          <span className="fv-line is-name" />
        </span>
        <em>Executed</em>
      </div>
      <div className="fv-lifecycle">
        <m.i variants={grow(0.2, 1.1)} />
        {["Created", "Voting", "Executed"].map((step) => (
          <span key={step}>
            <b />
            {step}
          </span>
        ))}
      </div>
      <div className="fv-tally">
        <span>
          <i style={{ flex: 6 }} />
          <i style={{ flex: 1 }} />
          <i style={{ flex: 2 }} />
        </span>
        <small>
          <b className="is-yes" />
          Yes <b className="is-no" />
          No <b className="is-abstain" />
          Abstain
        </small>
      </div>
    </m.div>
  );
}

export function HealthVisual() {
  const spaces = [
    ["Crypto", 72],
    ["AI", 48],
    ["Health", 61],
    ["Software", 35],
  ] as const;
  return (
    <m.div className="fv-health" aria-hidden="true" {...inView}>
      <div className="fv-tabs">
        <b>Members</b>
        <span>Editors</span>
      </div>
      {spaces.map(([name, share], i) => (
        <div className="fv-space" key={name}>
          <span>
            <i style={{ background: space(name) }} />
            {name}
          </span>
          <span className="fv-share">
            <m.i
              style={{ background: space(name), width: `${share}%` }}
              variants={grow(0.15 + i * 0.08)}
            />
          </span>
        </div>
      ))}
      <small>Share of work by the two most active contributors</small>
    </m.div>
  );
}

/* Abstract globe: graticule arcs and a handful of clustered points at
 * plausible positions. No point is a real person's location. */
const PINS: [number, number, number][] = [
  [31, 38, 3],
  [47, 33, 2],
  [52, 45, 4],
  [58, 40, 1],
  [66, 52, 2],
  [38, 62, 1],
  [72, 66, 1],
  [26, 52, 1],
];

export function MapVisual() {
  return (
    <m.div className="fv-map" aria-hidden="true" {...inView}>
      <div className="fv-globe">
        <svg viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" className="fv-globe-disc" />
          {[-30, 0, 30].map((d) => (
            <ellipse
              key={`lat${d}`}
              cx="50"
              cy={50 + d * 0.9}
              rx={Math.sqrt(46 * 46 - (d * 0.9) ** 2)}
              ry={Math.sqrt(46 * 46 - (d * 0.9) ** 2) * 0.22}
              className="fv-globe-line"
            />
          ))}
          {[14, 30, 46].map((rx) => (
            <ellipse
              key={`lon${rx}`}
              cx="50"
              cy="50"
              rx={rx}
              ry="46"
              className="fv-globe-line"
            />
          ))}
          <line x1="50" y1="4" x2="50" y2="96" className="fv-globe-line" />
        </svg>
        <m.ol variants={group(0.08, 0.3)}>
          {PINS.map(([x, y, n], i) => (
            <m.li
              key={i}
              style={{ left: `${x}%`, top: `${y}%` }}
              data-size={n}
              variants={{
                hidden: { opacity: 0, scale: 0.4 },
                shown: { opacity: 1, scale: 1, transition: bouncy },
              }}
            >
              {n > 1 && <b>{n}</b>}
            </m.li>
          ))}
        </m.ol>
      </div>
      <div className="fv-map-list">
        <span className="fv-map-title">Located curators</span>
        {["Lisbon", "Berlin", "Nairobi", "Buenos Aires"].map((city, i) => (
          <span className="fv-map-row" key={city}>
            <i />
            <span>{city}</span>
            <small>{[3, 4, 2, 1][i]}</small>
          </span>
        ))}
        <span className="fv-map-note">
          <Check size={11} /> From Geo profile locations
        </span>
      </div>
    </m.div>
  );
}
