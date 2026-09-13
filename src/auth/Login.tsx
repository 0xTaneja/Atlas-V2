import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  Check,
  Loader2,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { Session } from "../../shared/model";
import type { AuthConfig, LoginMode } from "../../shared/auth";
import { api } from "../DataViews";
import { clearLoginIntent } from "./intent";

const PrivyAccess = lazy(() => import("./PrivyAccess"));
export interface LoginProps {
  mode: LoginMode;
  session: Session;
  onMode: (mode: LoginMode) => void;
  onClose: () => void;
  onSession: (session: Session) => void;
}
export default function Login(props: LoginProps) {
  const [config, setConfig] = useState<AuthConfig | null>(null),
    [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    api<AuthConfig>("/auth/config")
      .then((c) => {
        if (active) setConfig(c);
      })
      .catch(() => {
        if (active)
          setError("Sign-in is temporarily unavailable. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [retry]);
  return (
    <div className="email-login">
      <div className="email-login-mark">
        <LockKeyhole size={23} />
      </div>
      <span className="eyebrow">Atlas access</span>
      <h2>
        {props.session.role !== "visitor" && props.mode === props.session.role
          ? "Your Atlas account"
          : props.mode === "editor"
            ? "Your editor workspace"
            : "Welcome to Atlas"}
      </h2>
      <p>
        {props.mode === "editor"
          ? "Sign in with your invited email to review curators, record assessments, and work with the team."
          : "Use Google or a code sent to your email. Explore the community and its contributions."}
      </p>
      <div className="email-login-tabs" aria-label="Sign-in workspace">
        <button
          aria-pressed={props.mode === "curator"}
          onClick={() => {
            clearLoginIntent();
            props.onMode("curator");
          }}
        >
          <Users size={15} /> Curator
        </button>
        <button
          aria-pressed={props.mode === "editor"}
          onClick={() => {
            clearLoginIntent();
            props.onMode("editor");
          }}
        >
          <ShieldCheck size={15} /> Editor
        </button>
      </div>
      {error ? (
        <div className="email-login-notice" role="alert">
          <p>{error}</p>
          <button className="secondary" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </button>
        </div>
      ) : !config ? (
        <div className="email-login-loading" role="status">
          <Loader2 size={18} className="spin" /> Preparing sign-in…
        </div>
      ) : config.enabled && config.appId ? (
        <LoginBoundary>
          <Suspense
            fallback={
              <div className="email-login-loading" role="status">
                <Loader2 size={18} className="spin" /> Preparing secure sign-in…
              </div>
            }
          >
            <PrivyAccess {...props} config={config} />
          </Suspense>
        </LoginBoundary>
      ) : props.session.role !== "visitor" ? (
        <SignedIn
          session={props.session}
          onSignOut={async () => {
            clearLoginIntent();
            props.onSession(
              await api<Session>("/auth/logout", {
                method: "POST",
                body: "{}",
              }),
            );
          }}
        />
      ) : (
        <div className="email-login-notice" role="status">
          <Mail size={20} />
          <strong>Email sign-in is being set up</strong>
          <p>
            Google and email access need to be connected by the Atlas owner.
            Public browsing is available now.
          </p>
          <button className="secondary" onClick={() => setRetry((n) => n + 1)}>
            Check again
          </button>
        </div>
      )}
      <div className="email-login-footnote">
        <LockKeyhole size={12} />
        <span>
          {props.mode === "editor"
            ? "Editor access is by invitation. Your account does not need a wallet."
            : "No wallet or password required. You can also browse without signing in."}
        </span>
      </div>
    </div>
  );
}
export function SignedIn({
  session,
  onSignOut,
}: {
  session: Session;
  onSignOut: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="email-account">
      <div className="email-account-identity">
        <Check size={18} />
        <span>
          <strong>{session.displayName}</strong>
          <small>
            {session.email && session.email !== session.displayName
              ? `${session.email} · `
              : ""}
            {session.role === "editor" ? "Editor access" : "Curator account"}
          </small>
        </span>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <button
        className="secondary full-width"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await onSignOut();
          } catch {
            setError("Sign-out could not finish. Please try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Signing out…" : "Sign out"}
        <ArrowRight size={14} />
      </button>
    </div>
  );
}
class LoginBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div role="alert" className="email-login-notice">
        <strong>Sign-in could not load</strong>
        <p>
          Close this panel and try again. Your public workspace is still
          available.
        </p>
      </div>
    ) : (
      this.props.children
    );
  }
}
