import { useRef } from "react";
import { m } from "motion/react";
import { EditorSignIn, ExploreLink } from "./Actions";
import HeroStage from "./HeroStage";
import { group, rise } from "./reveal";
import type { LandingFigures } from "./data";

export default function Hero({ figures }: { figures: LandingFigures | null }) {
  const hero = useRef<HTMLElement>(null);
  return (
    <section
      className="landing-hero"
      ref={hero}
      aria-labelledby="landing-title"
    >
      <div className="hero-backdrop" aria-hidden="true">
        <span className="glow is-rose" />
        <span className="glow is-forest" />
        <span className="hero-grid" />
      </div>
      <m.div
        className="hero-copy"
        variants={group(0.09, 0.05)}
        initial="hidden"
        animate="shown"
      >
        <m.span className="landing-pill" variants={rise}>
          <i />
          Curator intelligence for the Geo community
        </m.span>
        <m.h1 id="landing-title" variants={rise}>
          Every contribution, <em>in context.</em>
        </m.h1>
        <m.p variants={rise}>
          Atlas traces the edits, proposals, votes and debates behind Geo’s
          knowledge back to the people who made them, so your team can see who
          is shaping each space and record assessments backed by the source.
        </m.p>
        <m.div className="hero-actions" variants={rise}>
          <ExploreLink />
          <EditorSignIn />
        </m.div>
        <m.small variants={rise}>
          Public browsing needs no account. Editor access is by invitation.
        </m.small>
      </m.div>
      <HeroStage figures={figures} hero={hero} />
    </section>
  );
}
