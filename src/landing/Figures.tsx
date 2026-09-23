import { m } from "motion/react";
import AnimatedNumber from "../AnimatedNumber";
import { revealAt } from "./reveal";
import { snapshotDate, WINDOW_DAYS, type LandingFigures } from "./data";

type Counted = "people" | "contributors" | "contributions" | "proposals";

const rows: [Counted, string, string][] = [
  ["people", "People in the directory", "Listed Geo curator records"],
  [
    "contributors",
    "Contributing people",
    `At least one recorded contribution in the last ${WINDOW_DAYS} days`,
  ],
  [
    "contributions",
    "Recorded contributions",
    "Edits, proposals, votes and debates, across all available history",
  ],
  ["proposals", "Proposals observed", "Distinct governance proposals"],
];

/** Real figures from the source snapshot, never placeholders: while it loads the
 * numbers are empty shapes, and without a snapshot the band says so. */
export default function Figures({
  figures,
  failed,
}: {
  figures: LandingFigures | null;
  failed: boolean;
}) {
  return (
    <section
      className="landing-figures"
      aria-label="Atlas at a glance"
      aria-busy={!figures && !failed}
    >
      <div className="figures-inner">
        {rows.map(([key, label, detail], i) => (
          <m.div className="figure" key={key} {...revealAt(i)}>
            <strong>
              {figures ? (
                <AnimatedNumber value={figures[key]} duration={1.1} />
              ) : failed ? (
                "—"
              ) : (
                <span className="figure-waiting" />
              )}
            </strong>
            <span>{label}</span>
            <small>{detail}</small>
          </m.div>
        ))}
      </div>
      <p className="figures-source" role="status">
        <i />
        {figures
          ? `Observed Geo testnet history${
              figures.asOf ? ` · snapshot ${snapshotDate(figures.asOf)}` : ""
            } · contributors, not visitors`
          : failed
            ? "Figures appear here once Atlas has a source snapshot to read."
            : "Reading the source snapshot…"}
      </p>
    </section>
  );
}
