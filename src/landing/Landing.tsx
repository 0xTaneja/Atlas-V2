import { useEffect, useMemo, useState } from "react";
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import type { Snapshot } from "../../shared/model";
import { preloadSnapshot } from "../snapshotPreload";
import { recordVisit } from "../visits";
import Closing, { LandingFooter } from "./Closing";
import Features from "./Features";
import Hero from "./Hero";
import HowItWorks from "./HowItWorks";
import LandingNav, { goToSection } from "./LandingNav";
import Principles from "./Principles";
import SpaceOrbit from "./SpaceOrbit";
import Workflow from "./Workflow";
import { isSection } from "./entry";
import { landingFigures } from "./data";
import "./landing.css";

/** The public front door. It paints without waiting for data, then reads the
 * source snapshot for the hero's figures; the workspace reuses that request. */
export default function Landing() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      preloadSnapshot().then(
        (s) => live && setSnapshot(s),
        () => {},
      );
    // Start after the first paint so the page is interactive before the download.
    const idle = window.requestIdleCallback?.(load, { timeout: 900 });
    const timer = idle == null ? window.setTimeout(load, 250) : undefined;
    return () => {
      live = false;
      if (idle != null) window.cancelIdleCallback(idle);
      window.clearTimeout(timer);
    };
  }, []);
  const figures = useMemo(
    () => (snapshot ? landingFigures(snapshot) : null),
    [snapshot],
  );
  useEffect(() => {
    const title = document.title;
    document.title = "Atlas · Curator intelligence for Geo";
    recordVisit("landing");
    if (isSection(window.location.hash))
      goToSection(window.location.hash.slice(1), false);
    return () => {
      document.title = title;
    };
  }, []);
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div className="landing">
          <a className="skip-link" href="#activity">
            Skip to the workspace
          </a>
          <LandingNav />
          <main>
            <Hero figures={figures} />
            <div id="workspace" className="landing-anchor">
              <Features />
            </div>
            <div id="space-map" className="landing-anchor">
              <SpaceOrbit />
            </div>
            <div id="reviews" className="landing-anchor">
              <Workflow />
            </div>
            <div id="principles" className="landing-anchor">
              <Principles />
            </div>
            <div id="how-it-works" className="landing-anchor">
              <HowItWorks />
            </div>
            <Closing figures={figures} />
          </main>
          <LandingFooter figures={figures} />
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
