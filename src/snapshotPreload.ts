import type { Snapshot } from "../shared/model";

let last: { tag: string; snapshot: Snapshot } | null = null;

/** Fetches the public snapshot. The server answers 304 when it has not changed
 * since the last download, and the same object comes back, so React skips the
 * re-render and the browser skips the multi-megabyte transfer. */
export async function fetchWorld(): Promise<Snapshot> {
  const r = await fetch("/api/world", {
    credentials: "same-origin",
    ...(last ? { headers: { "If-None-Match": last.tag } } : {}),
  });
  if (r.status === 304 && last) return last.snapshot;
  const body = await r.json();
  if (!r.ok)
    throw new Error(body.error || "This request could not be completed.");
  const tag = r.headers.get("ETag");
  last = tag ? { tag, snapshot: body } : null;
  return body;
}

let pending: Promise<Snapshot> | null = null;

/** The landing page starts the snapshot request after it paints, so opening the
 * workspace from it does not download the same source history a second time. */
export function preloadSnapshot() {
  pending ??= fetchWorld();
  return pending;
}

/** The workspace takes the preloaded request on its first load; its later
 * refreshes and retries fetch anew. Every caller in the same task shares it, so
 * React's development double-run of effects does not download it twice. */
export function takePreloadedSnapshot() {
  const request = pending;
  if (request)
    queueMicrotask(() => {
      if (pending === request) pending = null;
    });
  return request;
}
