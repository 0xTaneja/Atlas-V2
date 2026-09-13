import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Captcha,
  PrivyProvider,
  useLoginWithEmail,
  useLoginWithOAuth,
  usePrivy,
} from "@privy-io/react-auth";
import { ArrowLeft, ArrowRight, Loader2, Mail } from "lucide-react";
import type { AuthConfig } from "../../shared/auth";
import type { Session } from "../../shared/model";
import { api } from "../DataViews";
import { SignedIn, type LoginProps } from "./Login";
import { clearLoginIntent, pendingLoginMode, rememberLogin } from "./intent";

export default function PrivyAccess(
  props: LoginProps & { config: AuthConfig },
) {
  return (
    <PrivyProvider
      appId={props.config.appId!}
      clientId={props.config.clientId}
      config={{
        loginMethods: ["google", "email"],
        appearance: { theme: "light", accentColor: "#415d4f" },
        embeddedWallets: {
          ethereum: { createOnLogin: "off" },
          solana: { createOnLogin: "off" },
        },
      }}
    >
      <EmailAccess {...props} />
    </PrivyProvider>
  );
}
function EmailAccess(props: LoginProps) {
  const { ready, authenticated, user, getAccessToken, logout } = usePrivy();
  const [email, setEmail] = useState(""),
    [code, setCode] = useState(""),
    [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [resendAt, setResendAt] = useState(0),
    [now, setNow] = useState(Date.now());
  const exchanging = useRef(false),
    finished = useRef(false),
    alive = useRef(true),
    callbacks = useRef(props);
  callbacks.current = props;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!resendAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [resendAt]);
  const exchange = useCallback(async () => {
    if (exchanging.current || finished.current) return;
    exchanging.current = true;
    setBusy(true);
    setError("");
    const mode = pendingLoginMode() ?? callbacks.current.mode;
    try {
      const token = await getAccessToken();
      if (!token)
        throw new Error("Your sign-in expired. Please sign in again.");
      const session = await api<Session>("/auth/privy", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode }),
      });
      clearLoginIntent();
      finished.current = true;
      if (alive.current) callbacks.current.onSession(session);
    } catch (e) {
      clearLoginIntent();
      if (alive.current) setError((e as Error).message);
    } finally {
      exchanging.current = false;
      if (alive.current) setBusy(false);
    }
  }, [getAccessToken]);
  const loginFailed = () => {
    clearLoginIntent();
    setBusy(false);
    setError("Sign-in did not finish. Please try again, or use an email code.");
  };
  const { sendCode, loginWithCode } = useLoginWithEmail({
    onComplete: () => {
      void exchange();
    },
    onError: () => {
      setBusy(false);
      setError(
        "That code could not be verified. Check the code or request a new one.",
      );
    },
  });
  const { initOAuth, state: oauthState } = useLoginWithOAuth({
    onComplete: () => {
      void exchange();
    },
    onError: loginFailed,
  });
  // Restore the original editor/curator intent after Google's full-page redirect.
  useEffect(() => {
    if (ready && authenticated && pendingLoginMode() && !finished.current)
      void exchange();
  }, [ready, authenticated, exchange]);
  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError("");
    try {
      await sendCode({ email: email.trim() });
      if (alive.current) {
        setSent(true);
        setCode("");
        setResendAt(Date.now() + 30000);
        setNow(Date.now());
      }
    } catch {
      if (alive.current)
        setError(
          "We couldn't send a code. Check your email address and try again shortly.",
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError("");
    try {
      rememberLogin(props.mode);
      await loginWithCode({ code: code.trim() });
    } catch {
      clearLoginIntent();
      if (alive.current) {
        setError(
          "That code could not be verified. Try again or request a new code.",
        );
        setBusy(false);
      }
    }
  };
  const signOut = async () => {
    // End the Atlas cookie session before dropping the provider state.
    const next = await api<Session>("/auth/logout", {
      method: "POST",
      body: "{}",
    });
    clearLoginIntent();
    try {
      await logout();
    } finally {
      props.onSession(next);
    }
  };
  if (props.session.role !== "visitor" && props.mode === props.session.role)
    return <SignedIn session={props.session} onSignOut={signOut} />;
  const busyLogin = busy || oauthState.status === "loading";
  const currentEmail = user?.email?.address ?? user?.google?.email;
  return (
    <div className="email-login-methods">
      <Captcha />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {authenticated && currentEmail ? (
        <div className="email-resume">
          <p>
            Signed in with <strong>{currentEmail}</strong>
          </p>
          <button
            className="primary full-width"
            disabled={!ready || busyLogin}
            onClick={() => {
              rememberLogin(props.mode);
              void exchange();
            }}
          >
            {busyLogin ? (
              <Loader2 size={17} className="spin" />
            ) : (
              <ArrowRight size={17} />
            )}{" "}
            {busyLogin
              ? "Opening your workspace…"
              : `Continue as ${props.mode}`}
          </button>
          <button
            className="text-link"
            disabled={busyLogin}
            onClick={async () => {
              clearLoginIntent();
              setError("");
              setBusy(true);
              try {
                await logout();
                setSent(false);
                setCode("");
              } catch {
                setError("Please close this panel and try signing in again.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Use another account
          </button>
        </div>
      ) : sent ? (
        <form onSubmit={verify}>
          <div className="email-code-heading">
            <Mail size={22} />
            <h3>Check your email</h3>
            <p>
              Enter the verification code sent to{" "}
              <strong>{email.trim()}</strong>.
            </p>
          </div>
          <label className="email-input-label" htmlFor="atlas-email-code">
            Verification code
          </label>
          <input
            id="atlas-email-code"
            className="email-code-input"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            disabled={busyLogin}
            placeholder="000000"
          />
          <button
            className="primary full-width"
            type="submit"
            disabled={!ready || busyLogin || code.length !== 6}
          >
            {busyLogin ? (
              <Loader2 size={17} className="spin" />
            ) : (
              <ArrowRight size={17} />
            )}
            {busyLogin ? "Verifying…" : "Verify and continue"}
          </button>
          <div className="email-code-actions">
            <button
              type="button"
              disabled={busyLogin}
              onClick={() => {
                setSent(false);
                setCode("");
                setError("");
              }}
            >
              <ArrowLeft size={12} /> Change email
            </button>
            <button
              type="button"
              disabled={busyLogin || now < resendAt}
              onClick={() => {
                void send();
              }}
            >
              {now < resendAt
                ? `Resend in ${Math.ceil((resendAt - now) / 1000)}s`
                : "Resend code"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <button
            className="google-login-button"
            disabled={!ready || busyLogin}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                rememberLogin(props.mode);
                await initOAuth({ provider: "google" });
              } catch {
                loginFailed();
              }
            }}
          >
            <GoogleMark />
            Continue with Google
          </button>
          <div className="email-login-divider">
            <span />
            or use your email
            <span />
          </div>
          <form onSubmit={send}>
            <label className="email-input-label" htmlFor="atlas-login-email">
              Email address
            </label>
            <input
              id="atlas-login-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              disabled={busyLogin}
            />
            <button
              className="primary full-width"
              type="submit"
              disabled={!ready || busyLogin}
            >
              {busyLogin ? (
                <Loader2 size={17} className="spin" />
              ) : (
                <Mail size={17} />
              )}
              {busyLogin ? "Preparing sign-in…" : "Continue with email"}
            </button>
          </form>
        </>
      )}
      {!ready && (
        <p className="email-provider-status" role="status">
          Connecting to secure sign-in…
        </p>
      )}
    </div>
  );
}
function GoogleMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
      <path
        fill="#4285f4"
        d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.89-1.74 2.98-4.31 2.98-7.36Z"
      />
      <path
        fill="#34a853"
        d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.81-1.76-5.6-4.12H3.05v2.6A10 10 0 0 0 12 22Z"
      />
      <path
        fill="#fbbc05"
        d="M6.4 13.91a6 6 0 0 1 0-3.82V7.5H3.05a10 10 0 0 0 0 9l3.35-2.59Z"
      />
      <path
        fill="#ea4335"
        d="M12 5.97c1.47 0 2.79.5 3.82 1.49l2.87-2.88A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.95 5.5l3.35 2.59C7.19 7.73 9.4 5.97 12 5.97Z"
      />
    </svg>
  );
}
