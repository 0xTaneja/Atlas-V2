import { api } from "./api";
import type { Snapshot } from "../shared/model";

let pending: Promise<Snapshot> | null = null;

/** The landing page starts the snapshot request after it paints, so opening the
 * workspace from it does not download the same source history a second time. */
export function preloadSnapshot() {
  pending ??= api<Snapshot>("/world");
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
