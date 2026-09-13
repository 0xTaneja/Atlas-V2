# Google and email access

Atlas now uses Privy for **Continue with Google** and **email verification codes**. No wallet or password is required. Public browsing remains available without signing in; editor access requires an invited, provider-verified email address.

The local server was connected on 2026-09-10 using the supplied Privy credentials and both requested editor emails. A read-only authenticated request confirmed that Privy accepts the server credentials. The live app enables **email login**; **Google remains disabled in Privy's dashboard**. Enable Google under Login methods → Socials to use that button. No verification email or Google authorization was submitted during the readiness check.

Credentials and editor invitations are held in the running process only. After stopping that process or restarting the machine, supply them again through `npm run dev:email` or your process manager. No environment file was created. Earlier browser-test screenshots use isolated fixtures; [the live sign-in panel](../artifacts/auth-live-signin.png) was captured from the connected provider.

## Connect your Privy app

1. Create or select an app in the [Privy dashboard](https://dashboard.privy.io/). Enable **Email** and **Google** as login methods. Follow Privy's [Google OAuth setup](https://docs.privy.io/authentication/user-authentication/login-methods/oauth) for the provider settings shown in your dashboard.
2. Add `http://localhost:5174` to the app's allowed origins. If using `http://127.0.0.1:5174`, allow that origin too. Use the same browser hostname throughout sign-in. Register any OAuth redirect URLs requested by the dashboard exactly as supplied there.
3. Copy the public **App ID** and obtain the server **App Secret**. The secret belongs only in the server process or deployment secret manager, never a `VITE_` variable, browser code, or chat. A client ID is optional; supply `PRIVY_CLIENT_ID` in the process environment if your app uses one.
4. Choose the exact email addresses allowed to edit Atlas. Atlas lowercases addresses but does not collapse Gmail dots or `+` aliases. These are Atlas invitations, separate from Geo memberships or editor roles.

## Start locally without an environment file

From `Atlas-V2`, keep the local database running in one terminal:

```bash
npm run dev:db
```

Stop any previous `npm run dev` process so the normal ports are free. In a second terminal run:

```bash
npm run dev:email
```

The launcher asks for `PRIVY_APP_ID`, `PRIVY_APP_SECRET` (hidden input), and `ATLAS_EDITOR_EMAILS` (comma-separated). It starts the API and browser app with those values held in the child process environment. It does not create an environment file or put the secret in shell history. Configuration must be supplied again after stopping the launcher, unless your process manager supplies it.

Open **http://localhost:5174**, choose **Editor sign in** from a curator record, and use the invited Google account or its email verification code. The account button also opens sign-in; select the **Editor** tab. Successful sign-in reveals private classifications, reviewer stars, team filters, and **Write assessment**. Signing in on the Curator tab deliberately retains curator access, even for an invited email.

An email that is not invited receives a clear access message and can continue as a curator. Adding an email to `ATLAS_EDITOR_EMAILS` and restarting the API enables a subsequent editor sign-in. Removing an email revokes editor access on its next API request, including existing sessions. Review writes and exports always enforce the server-side role.

## Local database

Native Neo4j Community 5.26.30 and Java 21 are installed in this workspace. The existing factual snapshot and migration annotations have been initialized; no reset is needed. `npm run dev:db` binds HTTP to `127.0.0.1:7475` and Bolt to `127.0.0.1:7688`, with durable data under `data/runtime/neo4j/store`. Docker is not needed.

On a fresh machine with Java 21, install the same distribution before running the launcher:

```bash
mkdir -p data/runtime/neo4j
curl -fL https://dist.neo4j.org/neo4j-community-5.26.30-unix.tar.gz -o /tmp/atlas-neo4j-5.26.30.tar.gz
tar -xzf /tmp/atlas-neo4j-5.26.30.tar.gz -C data/runtime/neo4j
npm run dev:db
```

Initialize a fresh database from the preserved migration/cache with `npm run db:init` in another terminal. The local launcher uses loopback-only ports and disabled database authentication, matching the project's earlier local Compose setup. Production uses an authenticated database and HTTPS.

## Verification and troubleshooting

- **Setup notice:** the API is missing `PRIVY_APP_ID` or `PRIVY_APP_SECRET`. Supply both to the API process, then restart it. `GET /api/auth/config` exposes readiness and public IDs only.
- **Google does not return:** verify Google is enabled and the origin/redirect settings match the URL in the browser. Atlas retains the chosen editor/curator mode for ten minutes across the full-page redirect.
- **Code cannot be sent:** check Email is enabled, verify the address, and retry after the resend timer. Captcha is retained for Privy's headless flow.
- **Not invited:** the verified email must match `ATLAS_EDITOR_EMAILS`; client-side role or email values cannot grant editor access.
- **Sign-in temporarily unavailable:** check the API, database, and provider configuration. Provider errors and secrets are not forwarded to the browser.

Run `npm test`, `npm run build`, and `npm run test:auth-browser`. The browser checks use real public Atlas records with isolated provider/session responses and never send verification emails or alter real reviews. The security tests exercise the installed Privy token verifier, invitation rules, forged/expired tokens, origin checks, and error handling. Real Google authorization and email delivery require a configured Privy app and must be checked with the intended editor account.

## Implementation references

- [Privy React setup](https://docs.privy.io/basics/react/setup) and [email quickstart](https://docs.privy.io/basics/react/quickstart)
- [Access-token verification](https://docs.privy.io/authentication/user-authentication/access-tokens) and [Node SDK setup](https://docs.privy.io/basics/nodeJS/setup)
- [Authoritative user queries](https://docs.privy.io/user-management/users/managing-users/querying-users)
- [Vite installation requirements](https://docs.privy.io/basics/react/installation): the SDK requires its optional Solana peer packages during bundling. Those packages are installed; embedded-wallet creation is explicitly disabled. Privy loads only when configured sign-in is opened.
