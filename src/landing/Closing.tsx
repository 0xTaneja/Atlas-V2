import { m, useScroll, useTransform, useReducedMotion } from "motion/react";
import { useRef } from "react";
import { ArrowUp } from "lucide-react";
import { EditorSignIn, ExploreLink } from "./Actions";
import Ribbon from "./Ribbon";
import { group, inView, rise } from "./reveal";
import { snapshotDate, type LandingFigures } from "./data";

const routes = [
  ["activity", "Activity"],
  ["season-1", "Season 1 curators"],
  ["season-2", "Season 2 curators"],
  ["geo-contributors", "Geo contributors"],
  ["debates", "Debates"],
  ["map", "Map"],
  ["changes", "What changed?"],
  ["governance", "Governance"],
  ["spaces", "Spaces"],
  ["health", "Space health"],
] as const;

export default function Closing({
  figures,
}: {
  figures: LandingFigures | null;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  // The ribbon drifts up a little slower than the panel for a layer of depth.
  const { scrollYProgress } = useScroll({
    target: panel,
    offset: ["start end", "end start"],
  });
  const drift = useTransform(scrollYProgress, [0, 1], [40, -40]);
  return (
    <section className="landing-closing" aria-labelledby="closing-title">
      <m.div
        className="closing-panel"
        ref={panel}
        variants={group(0.09)}
        {...inView}
      >
        <m.div
          className="closing-ribbon"
          style={reduce ? undefined : { y: drift }}
        >
          <Ribbon values={figures?.rhythm} delay={0.2} />
        </m.div>
        <m.span className="landing-eyebrow is-inverse" variants={rise}>
          <i />
          Geo community workspace
        </m.span>
        <m.h2 id="closing-title" variants={rise}>
          Explore the people. <em>Understand their contribution.</em>
        </m.h2>
        <m.div className="hero-actions" variants={rise}>
          <ExploreLink label="Open Atlas" />
          <EditorSignIn />
        </m.div>
      </m.div>
    </section>
  );
}

export function LandingFooter({ figures }: { figures: LandingFigures | null }) {
  const reduce = useReducedMotion();
  const asOf = snapshotDate(figures?.asOf ?? null);
  return (
    <footer className="landing-footer">
      <div className="footer-brand">
        <span className="landing-wordmark">
          Atlas <small>Curator intelligence</small>
        </span>
        <p>
          Built on observed Geo testnet history
          {asOf ? `. Snapshot ${asOf}.` : "."}
        </p>
      </div>
      <nav aria-label="Workspace views">
        {routes.map(([route, label]) => (
          <a key={route} href={`#${route}`}>
            {label}
          </a>
        ))}
      </nav>
      <button
        type="button"
        className="footer-top"
        onClick={() =>
          window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" })
        }
      >
        <ArrowUp size={14} aria-hidden="true" />
        Back to top
      </button>
    </footer>
  );
}
