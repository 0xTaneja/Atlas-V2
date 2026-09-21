import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";
import { ease } from "./motion";

/** Counts up to the exact value. Assistive technology and reduced-motion users
 * always get the final number, never the intermediate frames. */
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
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -30px 0px" });
  const reduce = useReducedMotion();
  const shown = useRef(reduce ? value : 0);
  const [frame, setFrame] = useState(shown.current);
  useEffect(() => {
    if (reduce) {
      shown.current = value;
      setFrame(value);
      return;
    }
    if (!inView) return;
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
  }, [value, inView, reduce, duration, delay]);
  return (
    <span ref={ref} className="animated-number">
      <span aria-hidden="true">{format(frame)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
