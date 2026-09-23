import { useEffect, useState, type MouseEvent } from "react";
import {
  AnimatePresence,
  m,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from "motion/react";
import { ArrowRight, Menu, X } from "lucide-react";
import { ease } from "../motion";
import { enterWorkspace, SECTIONS } from "./entry";

/** Moves to a landing section without changing the URL, and hands keyboard focus
 * to its heading so the next Tab continues from there. */
export function goToSection(id: string, smooth: boolean) {
  const section = document.getElementById(id);
  if (!section) return;
  section.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
  section.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
}

export default function LandingNav() {
  const reduce = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (y) => setScrolled(y > 12));
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  const go = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    setOpen(false);
    goToSection(id, !reduce);
  };
  const links = SECTIONS.map(([id, label]) => (
    <a key={id} href={`#${id}`} onClick={(e) => go(e, id)}>
      {label}
    </a>
  ));
  return (
    <header className={`landing-nav ${scrolled || open ? "is-scrolled" : ""}`}>
      <div className="nav-inner">
        <a
          href="/"
          className="landing-wordmark"
          onClick={(e) => {
            e.preventDefault();
            setOpen(false);
            window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
          }}
        >
          Atlas <small>Curator intelligence</small>
        </a>
        <nav className="nav-links" aria-label="Page sections">
          {links}
        </nav>
        <div className="nav-actions">
          <button
            type="button"
            className="nav-signin"
            onClick={() => enterWorkspace("activity", "curator")}
          >
            Sign in
          </button>
          <m.a
            href="#activity"
            className="landing-button is-primary is-small"
            whileTap={{ scale: 0.97 }}
          >
            Open Atlas
            <ArrowRight size={14} aria-hidden="true" />
          </m.a>
          <button
            type="button"
            className="nav-menu"
            aria-expanded={open}
            aria-controls="landing-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <m.nav
            id="landing-menu"
            className="nav-sheet"
            aria-label="Page sections"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease }}
          >
            {links}
            <button
              type="button"
              onClick={() => enterWorkspace("activity", "curator")}
            >
              Sign in
            </button>
          </m.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
