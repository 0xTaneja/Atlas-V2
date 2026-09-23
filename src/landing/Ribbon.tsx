import { m } from "motion/react";
import { glide } from "../motion";

// 90 days in calendar-aligned four-day periods: the length the real rhythm has, so
// bars grow from the waiting shape into the data instead of appearing or vanishing.
const waiting = Array.from(
  { length: 23 },
  (_, i) => 0.22 + 0.2 * Math.sin(i / 2.6) ** 2,
);

/** Contribution rhythm bars, drawn like the workspace's Community pulse. Before the
 * snapshot arrives the bars hold a muted waiting shape that carries no data. */
export default function Ribbon({
  values,
  delay = 0.45,
}: {
  values?: number[];
  delay?: number;
}) {
  const max = Math.max(1, ...(values ?? []));
  const heights = values
    ? values.map((v) => (v ? Math.max(0.06, v / max) : 0.03))
    : waiting;
  return (
    <div
      className={`landing-ribbon ${values ? "" : "is-waiting"}`}
      aria-hidden="true"
    >
      {heights.map((h, i) => (
        <m.span
          key={i}
          initial={{ scaleY: 0 }}
          animate={{ scaleY: h }}
          transition={{ ...glide, delay: delay + i * 0.018 }}
        />
      ))}
    </div>
  );
}
