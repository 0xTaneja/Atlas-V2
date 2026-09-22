import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";
import { ease } from "./motion";

/** Counts up to the exact value once the number scrolls into view, so a count that
 * starts below the fold is not over before anyone sees it. It runs once; later value
 * changes (filters, time window) animate from the current number straight away.
 * Assistive technology and reduced-motion users always get the final number, never
 * the intermediate frames. */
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
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const shown = useRef(reduce ? value : 0);
  const [frame, setFrame] = useState(shown.current);
  useEffect(() => {
    if (!inView) return;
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
  }, [value, reduce, duration, delay, inView]);
  return (
    <span ref={ref} className="animated-number">
      <span aria-hidden="true">{format(frame)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
