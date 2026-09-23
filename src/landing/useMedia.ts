import { useSyncExternalStore } from "react";

/** Tracks a media query, e.g. to keep pointer tilt to fine pointers. */
export default function useMedia(query: string) {
  return useSyncExternalStore(
    (change) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", change);
      return () => list.removeEventListener("change", change);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
