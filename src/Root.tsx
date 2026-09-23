import { lazy, Suspense, useEffect, useRef, useState } from "react";
import Landing from "./landing/Landing";
import { showsLanding } from "./landing/entry";

// The workspace bundle loads only once a visitor leaves the landing page.
const App = lazy(() => import("./App"));

export default function Root() {
  const [landing, setLanding] = useState(showsLanding);
  const shown = useRef(landing);
  useEffect(() => {
    const route = () => {
      const next = showsLanding();
      if (next === shown.current) return;
      shown.current = next;
      setLanding(next);
      // Only the landing page scrolls the window; start each page at its top.
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", route);
    window.addEventListener("popstate", route);
    return () => {
      window.removeEventListener("hashchange", route);
      window.removeEventListener("popstate", route);
    };
  }, []);
  return landing ? (
    <Landing />
  ) : (
    <Suspense fallback={null}>
      <App />
    </Suspense>
  );
}
