import type { Session } from "../shared/model";
import type { LoginMode } from "../shared/auth";

export const normalizeEmail = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
};
export function editorEmails() {
  return new Set(
    (process.env.ATLAS_EDITOR_EMAILS ?? "")
      .split(",")
      .map(normalizeEmail)
      .filter((s): s is string => !!s),
  );
}
export interface PrivyIdentity {
  id: string;
  is_guest?: boolean;
  linked_accounts: {
    type: string;
    address?: string | null;
    email?: string | null;
    name?: string | null;
    verified_at?: number | null;
    latest_verified_at?: number | null;
    first_verified_at?: number | null;
  }[];
}
export class LoginError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function privySession(
  user: PrivyIdentity,
  mode: LoginMode,
  appId: string,
  invited = editorEmails(),
): Session {
  if (!user.id.startsWith("did:privy:") || user.is_guest)
    throw new LoginError(
      401,
      "Please sign in with Google or a verified email address.",
    );
  const accounts = user.linked_accounts.flatMap((account) => {
    if (!["email", "google_oauth"].includes(account.type)) return [];
    const verified = [
      account.latest_verified_at,
      account.first_verified_at,
      account.verified_at,
    ].some(
      (at) =>
        typeof at === "number" &&
        Number.isFinite(at) &&
        at > 0 &&
        at * 1000 <= Date.now() + 30000,
    );
    const email = normalizeEmail(
      account.type === "email" ? account.address : account.email,
    );
    return verified && email
      ? [
          {
            email,
            name: account.type === "google_oauth" ? account.name : undefined,
          },
        ]
      : [];
  });
  if (!accounts.length)
    throw new LoginError(
      401,
      "Please verify your email with Privy before signing in.",
    );
  const account =
    mode === "editor"
      ? accounts.find((a) => invited.has(a.email))
      : accounts[0];
  if (!account)
    throw new LoginError(
      403,
      "This email has not been invited as an Atlas editor. Ask the Atlas owner to grant access, or continue as a curator.",
    );
  return {
    role: mode,
    userId: user.id,
    authProvider: "privy",
    email: account.email,
    privyAppId: appId,
    displayName: account.name?.trim().slice(0, 120) || account.email,
  };
}
export function enforceEditorAccess(
  session: Session,
  wallets: Set<string>,
  emails = editorEmails(),
  appId = process.env.PRIVY_APP_ID?.trim(),
): Session {
  if (session.role !== "editor") return session;
  const invited =
    session.authProvider === "privy"
      ? !!appId &&
        session.privyAppId === appId &&
        !!session.email &&
        emails.has(session.email)
      : wallets.has(session.userId ?? "");
  return invited ? session : { ...session, role: "curator" };
}
