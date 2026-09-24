import { useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";

/** Remembers whether a reader opened a detail block, per browser. Closed is
 * the default everywhere: figures are there for whoever asks for them. */
export function useReveal(key: string) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(`atlas-reveal:${key}`) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setOpen((v) => {
      try {
        localStorage.setItem(`atlas-reveal:${key}`, v ? "0" : "1");
      } catch {
        /* Blocked storage only means the choice lasts for this page. */
      }
      return !v;
    });
  return [open, toggle] as const;
}

/** A small plus that opens a block of detail. The label says what is behind
 * it; the button carries the accessible name and state. */
export default function Reveal({
  id,
  label,
  hint,
  open,
  onToggle,
  children,
}: {
  id: string;
  label: string;
  /** Shown after the label while closed, e.g. what the block contains. */
  hint?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className={`reveal ${open ? "is-open" : ""}`}>
      <div className="reveal-row">
        <button
          type="button"
          className="reveal-toggle"
          aria-expanded={open}
          aria-controls={id}
          aria-label={`${open ? "Hide" : "Show"} ${label.toLowerCase()}`}
          onClick={onToggle}
        >
          {open ? <Minus size={13} /> : <Plus size={13} />}
        </button>
        <button type="button" className="reveal-label" onClick={onToggle}>
          {label}
        </button>
        {!open && hint && <span className="reveal-hint">{hint}</span>}
      </div>
      {open && (
        <div id={id} className="reveal-body">
          {children}
        </div>
      )}
    </div>
  );
}
