import type { Variants } from "motion/react";
import { ease, stagger } from "../motion";

/** Section reveals share the workspace's easing (src/motion.ts). MotionConfig's
 * reducedMotion="user" drops the transforms and keeps a short fade. */
export const rise: Variants = {
  hidden: { opacity: 0, y: 22 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.6, ease } },
};

export const group = (step = 0.08, delay = 0): Variants => ({
  hidden: {},
  shown: { transition: { staggerChildren: step, delayChildren: delay } },
});

/** Reveal once, a little before the element is fully on screen. */
export const inView = {
  initial: "hidden",
  whileInView: "shown",
  viewport: { once: true, amount: 0.25 },
} as const;

/** For items in long grids: each reveals when it reaches the viewport, so a
 * stacked phone layout never waits on the whole grid being visible. */
export const revealAt = (index: number) => ({
  initial: { opacity: 0, y: 26 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.2 },
  transition: { duration: 0.6, ease, delay: stagger(index, 0.08, 0.24) },
});
