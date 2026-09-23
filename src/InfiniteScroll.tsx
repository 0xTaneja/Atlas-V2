import { useEffect, useRef } from "react";

/** How far before the end of a list the next batch loads, in pixels. */
const AHEAD = 600;

/** The element that actually scrolls the list: the rail, a dialog, the canvas
 * or, when none of them overflows, the window (null). */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (
      /(auto|scroll|overlay)/.test(getComputedStyle(node).overflowY) &&
      node.scrollHeight > node.clientHeight + 1
    )
      return node;
  }
  return null;
}

const count = (n: number) => n.toLocaleString();

/** Replaces “Show more” and page controls: the next batch loads as the end of
 * the list approaches the visible area. It re-checks after every batch, so a
 * short list fills the screen without a scroll, and a hidden tab never loads.
 * The status line tells everyone, including screen readers, how far they are. */
export default function InfiniteScroll({
  shown,
  total,
  step = 0,
  noun,
  onMore,
  more = shown < total,
  busy = false,
}: {
  shown: number;
  total: number;
  step?: number;
  noun: string;
  onMore: (next: number) => void;
  more?: boolean;
  busy?: boolean;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const latest = useRef(onMore);
  latest.current = onMore;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !more || busy) return;
    const root = scroller(el);
    let asked = false;
    const load = () => {
      // A list in a hidden tab or a closed panel has no layout.
      if (asked || !el.getClientRects().length) return;
      const edge = Math.min(
        window.innerHeight,
        root?.getBoundingClientRect().bottom ?? Infinity,
      );
      if (el.getBoundingClientRect().top > edge + AHEAD) return;
      asked = true;
      latest.current(shown + step);
    };
    const frame = requestAnimationFrame(load);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) load();
      },
      { root, rootMargin: `0px 0px ${AHEAD}px 0px` },
    );
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [shown, step, more, busy]);
  const listed = Math.min(shown, total);
  if (!more && total <= step) return null;
  return (
    <div
      ref={sentinel}
      className={`infinite-scroll ${more ? "has-more" : "is-complete"}`}
      role="status"
    >
      {more ? (
        <>
          <span className="infinite-progress" aria-hidden="true">
            <i style={{ transform: `scaleX(${total ? listed / total : 0})` }} />
          </span>
          {busy
            ? `Loading more ${noun}…`
            : `Showing ${count(listed)} of ${count(total)} ${noun}`}
        </>
      ) : (
        `All ${count(total)} ${noun} shown`
      )}
    </div>
  );
}
