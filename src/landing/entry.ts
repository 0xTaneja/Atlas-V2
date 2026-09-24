import type { LoginMode } from "../../shared/auth";
import { pendingLoginMode, rememberLogin } from "../auth/intent";

/** Landing page sections. None of these is a workspace route. */
export const SECTIONS = [
  ["workspace", "Workspace"],
  ["space-map", "Spaces"],
  ["reviews", "Reviews"],
  ["principles", "Principles"],
  ["how-it-works", "How it works"],
] as const;

export const isSection = (hash: string) =>
  SECTIONS.some(([id]) => id === hash.replace(/^#/, ""));

/** The bare URL is the landing page. Every workspace route is a hash (#activity,
 * #curator/…), so shared links keep opening the workspace directly. A Google
 * sign-in return carries Privy's query parameters and a pending login intent;
 * both must reach the workspace's sign-in dialog, never the landing page. */
export function showsLanding() {
  const hash = window.location.hash.replace(/^#/, "");
  if (hash && !isSection(hash)) return false;
  if (/[?&]privy_oauth_/.test(window.location.search)) return false;
  return pendingLoginMode() === null;
}

/** Leaves the landing page for a workspace route. A login mode reuses the
 * short-lived intent the workspace already reads to reopen its sign-in dialog. */
export function enterWorkspace(route = "activity", login?: LoginMode) {
  if (login)
    try {
      rememberLogin(login);
    } catch {
      /* Blocked storage only means the visitor opens sign-in themselves. */
    }
  window.location.hash = route;
}
