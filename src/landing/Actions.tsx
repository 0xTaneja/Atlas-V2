import { m } from "motion/react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { spring } from "../motion";
import { enterWorkspace } from "./entry";

const press = {
  whileHover: { y: -2 },
  whileTap: { scale: 0.97 },
  transition: spring,
};

/** The primary action is a real link: the workspace is the #activity route. */
export function ExploreLink({ label = "Explore the workspace" }) {
  return (
    <m.a href="#activity" className="landing-button is-primary" {...press}>
      {label}
      <ArrowRight size={16} aria-hidden="true" />
    </m.a>
  );
}

/** Opens the workspace with its existing sign-in dialog already showing. */
export function EditorSignIn() {
  return (
    <m.button
      type="button"
      className="landing-button is-secondary"
      onClick={() => enterWorkspace("activity", "editor")}
      {...press}
    >
      <LockKeyhole size={15} aria-hidden="true" />
      Editor sign in
    </m.button>
  );
}
