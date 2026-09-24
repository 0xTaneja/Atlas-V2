/** Tells the API which page opened. Nothing identifies the reader: the server
 * keeps a daily hash for counting, never the address. Browsers asking not to
 * be tracked are honoured, and a failure is silent. */
let last = "";
export function recordVisit(page: string) {
  if (page === last) return;
  last = page;
  try {
    if (navigator.doNotTrack === "1") return;
    const body = JSON.stringify({ page });
    const sent = navigator.sendBeacon?.(
      "/api/visits",
      new Blob([body], { type: "application/json" }),
    );
    if (!sent)
      void fetch("/api/visits", {
        method: "POST",
        keepalive: true,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body,
      }).catch(() => {});
  } catch {
    /* Counting is best effort. */
  }
}
