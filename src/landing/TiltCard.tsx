import type { PointerEvent } from "react";
import {
  m,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type HTMLMotionProps,
  type MotionStyle,
} from "motion/react";
import useMedia from "./useMedia";

/** A card that leans a few degrees toward the pointer and carries a soft
 * spotlight (--spot-x/--spot-y). Touch devices and reduced motion get a flat card. */
export default function TiltCard({
  className = "",
  max = 4,
  children,
  ...props
}: HTMLMotionProps<"article"> & { max?: number }) {
  const reduce = useReducedMotion();
  const fine = useMedia("(hover: hover) and (pointer: fine)");
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const x = useSpring(pointerX, { stiffness: 220, damping: 22 });
  const y = useSpring(pointerY, { stiffness: 220, damping: 22 });
  const rotateY = useTransform(x, (v) => v * max * 2);
  const rotateX = useTransform(y, (v) => v * max * -2);
  const spotX = useTransform(x, (v) => `${(v + 0.5) * 100}%`);
  const spotY = useTransform(y, (v) => `${(v + 0.5) * 100}%`);
  const lean = fine && !reduce;
  const move = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    pointerX.set((e.clientX - r.left) / r.width - 0.5);
    pointerY.set((e.clientY - r.top) / r.height - 0.5);
  };
  const rest = () => {
    pointerX.set(0);
    pointerY.set(0);
  };
  return (
    <m.article
      className={`tilt-card ${className}`}
      style={
        lean
          ? {
              rotateX,
              rotateY,
              transformPerspective: 1000,
              // Motion animates CSS variables; its style type does not list them.
              ...({ "--spot-x": spotX, "--spot-y": spotY } as MotionStyle),
            }
          : undefined
      }
      onPointerMove={lean ? move : undefined}
      onPointerLeave={lean ? rest : undefined}
      {...props}
    >
      {children}
    </m.article>
  );
}
