import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { ease } from "./motion";

/** Counts up to the exact value. Assistive technology and reduced-motion users
 * always get the final number, never the intermediate frames. Starts on mount
 * rather than on scroll visibility: this component only appears in tiles and
 * cards that are already on screen when their section renders, so a
 * visibility gate would add risk (nested scroll containers, viewport
 * emulation) without a real lazy-loading benefit. */
export default function AnimatedNumber({
  value,
  format = (n) => n.toLocaleString(),
  duration = 0.9,
  delay = 0,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  const shown = useRef(reduce ? value : 0);
  const [frame, setFrame] = useState(shown.current);
  useEffect(() => {
    if (reduce) {
      shown.current = value;
      setFrame(value);
      return;
    }
    const controls = animate(shown.current, value, {
      duration,
      delay,
      ease,
      onUpdate: (v) => {
        shown.current = v;
        setFrame(Math.round(v));
      },
      onComplete: () => {
        shown.current = value;
        setFrame(value);
      },
    });
    return () => controls.stop();
  }, [value, reduce, duration, delay]);
  return (
    <span className="animated-number">
      <span aria-hidden="true">{format(frame)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
