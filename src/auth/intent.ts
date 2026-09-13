import type { LoginMode } from "../../shared/auth";

const key = "atlas.login-intent";
// Only a short-lived UI intent is stored here. Provider tokens remain under Privy's control.
export function pendingLoginMode(): LoginMode | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || "null");
    if (
      value &&
      ["curator", "editor"].includes(value.mode) &&
      Number.isFinite(value.at) &&
      Date.now() - value.at >= 0 &&
      Date.now() - value.at < 10 * 60000
    )
      return value.mode;
    sessionStorage.removeItem(key);
  } catch {
    /* A blocked storage area must not block public browsing. */
  }
  return null;
}
export function rememberLogin(mode: LoginMode) {
  sessionStorage.setItem(key, JSON.stringify({ mode, at: Date.now() }));
}
export function clearLoginIntent() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* No private data is stored here. */
  }
}
