import type { ReactNode } from "react";
import { m } from "motion/react";
import { group, inView, rise } from "./reveal";

export default function SectionHeading({
  id,
  eyebrow,
  icon,
  title,
  children,
  align = "start",
}: {
  id: string;
  eyebrow: string;
  icon?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  align?: "start" | "center";
}) {
  return (
    <m.header
      className={`landing-heading is-${align}`}
      variants={group(0.08)}
      {...inView}
    >
      <m.span className="landing-eyebrow" variants={rise}>
        {icon ?? <i />}
        {eyebrow}
      </m.span>
      <m.h2 id={id} tabIndex={-1} variants={rise}>
        {title}
      </m.h2>
      {children && <m.p variants={rise}>{children}</m.p>}
    </m.header>
  );
}
