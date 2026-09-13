import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import express from "express";
import { verifyAccessToken } from "@privy-io/node";
import {
  enforceEditorAccess,
  LoginError,
  normalizeEmail,
  privySession,
  type PrivyIdentity,
} from "../server/auth-policy";
import { authConfig, createPrivyLogin } from "../server/privy";
import { requireOrigin } from "../server/auth";
import type { Session } from "../shared/model";

const invited = new Set(["editor@example.com"]);
const identity: PrivyIdentity = {
  id: "did:privy:test-user",
  is_guest: false,
  linked_accounts: [
    {
      type: "google_oauth",
      email: "Editor@Example.com",
      name: "Test Editor",
      latest_verified_at: 1700000000,
    },
  ],
};
test("Google and email verification establish stable Privy identities and explicit editor access", () => {
  const session = privySession(identity, "editor", "test-app", invited);
  assert.equal(session.userId, identity.id);
  assert.equal(session.authProvider, "privy");
  assert.equal(session.email, "editor@example.com");
  assert.equal(session.displayName, "Test Editor");
  assert.equal(session.role, "editor");
  const email = {
    ...identity,
    linked_accounts: [
      {
        type: "email",
        address: "editor@example.com",
        first_verified_at: 1700000000,
      },
    ],
  };
  assert.equal(
    privySession(email, "editor", "test-app", invited).role,
    "editor",
  );
  assert.equal(
    privySession(identity, "curator", "test-app", invited).role,
    "curator",
    "role choice is explicit",
  );
});
test("uninvited, imported-but-unverified, guest and unrelated social identities cannot become editors", () => {
  const reject = (user: PrivyIdentity, status: number) =>
    assert.throws(
      () => privySession(user, "editor", "test-app", invited),
      (e: unknown) => e instanceof LoginError && e.status === status,
    );
  reject(
    {
      ...identity,
      linked_accounts: [
        {
          type: "email",
          address: "other@example.com",
          verified_at: 1700000000,
        },
      ],
    },
    403,
  );
  reject(
    {
      ...identity,
      linked_accounts: [{ type: "email", address: "editor@example.com" }],
    },
    401,
  );
  reject(
    {
      ...identity,
      linked_accounts: [
        { type: "email", address: "editor@example.com", verified_at: 0 },
      ],
    },
    401,
  );
  reject(
    {
      ...identity,
      linked_accounts: [
        {
          type: "github_oauth",
          email: "editor@example.com",
          verified_at: 1700000000,
        },
      ],
    },
    401,
  );
  reject({ ...identity, is_guest: true }, 401);
  reject({ ...identity, id: "client-supplied-id" }, 401);
  assert.equal(
    normalizeEmail(" editor+test@gmail.com "),
    "editor+test@gmail.com",
  );
  assert.equal(normalizeEmail("editor@example.com\nforged"), null);
});
test("editor access is rechecked on sessions, including app changes and legacy wallet compatibility", () => {
  const session = privySession(identity, "editor", "test-app", invited);
  assert.equal(
    enforceEditorAccess(session, new Set(), invited, "test-app").role,
    "editor",
  );
  assert.equal(
    enforceEditorAccess(session, new Set(), new Set(), "test-app").role,
    "curator",
  );
  assert.equal(
    enforceEditorAccess(session, new Set(), invited, "different-app").role,
    "curator",
  );
  assert.equal(
    enforceEditorAccess(
      { ...session, email: undefined },
      new Set(),
      invited,
      "test-app",
    ).role,
    "curator",
  );
  assert.equal(
    enforceEditorAccess(
      { role: "editor", userId: "wallet" },
      new Set(["wallet"]),
    ).role,
    "editor",
  );
  assert.equal(
    enforceEditorAccess({ role: "editor", userId: "wallet" }, new Set()).role,
    "curator",
  );
});
const { publicKey, privateKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
});
const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
const token = (
  overrides: Record<string, unknown> = {},
  algorithm = "ES256",
) => {
  const body = [
    { alg: algorithm, typ: "JWT" },
    {
      iss: "privy.io",
      aud: "test-app",
      sub: identity.id,
      sid: "test-session",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 600,
      ...overrides,
    },
  ]
    .map((value) => Buffer.from(JSON.stringify(value)).toString("base64url"))
    .join(".");
  return `${body}.${sign("sha256", Buffer.from(body), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
};
const verify = (access_token: string) =>
  verifyAccessToken({
    access_token,
    app_id: "test-app",
    verification_key: pem,
  });
test("the installed Privy verifier rejects wrong audience/issuer, expiry, tampering and algorithms", async () => {
  assert.equal((await verify(token())).user_id, identity.id);
  await assert.rejects(verify(token({ aud: "another-app" })));
  await assert.rejects(verify(token({ iss: "someone-else" })));
  await assert.rejects(verify(token({ exp: 1 })));
  await assert.rejects(verify(token({}, "HS256")));
  const original = token(),
    pieces = original.split(".");
  pieces[1] = Buffer.from(
    JSON.stringify({ aud: "test-app", sub: "admin" }),
  ).toString("base64url");
  await assert.rejects(verify(pieces.join(".")));
});
test("public provider configuration contains no secret or editor-email list", () => {
  const old = {
    id: process.env.PRIVY_APP_ID,
    secret: process.env.PRIVY_APP_SECRET,
    client: process.env.PRIVY_CLIENT_ID,
  };
  try {
    process.env.PRIVY_APP_ID = "test-app";
    process.env.PRIVY_APP_SECRET = "test-secret-must-stay-private";
    process.env.PRIVY_CLIENT_ID = "test-client";
    assert.deepEqual(authConfig(), {
      provider: "privy",
      enabled: true,
      appId: "test-app",
      clientId: "test-client",
    });
    delete process.env.PRIVY_APP_SECRET;
    assert.deepEqual(authConfig(), { provider: "privy", enabled: false });
  } finally {
    for (const [key, value] of [
      ["PRIVY_APP_ID", old.id],
      ["PRIVY_APP_SECRET", old.secret],
      ["PRIVY_CLIENT_ID", old.client],
    ]) {
      if (value === undefined) delete process.env[key!];
      else process.env[key!] = value;
    }
  }
});
test("Privy sign-in API enforces origin, verified identity, invitation and sanitized failures", async () => {
  const previous = process.env.ATLAS_EDITOR_EMAILS;
  process.env.ATLAS_EDITOR_EMAILS = "editor@example.com";
  let enabled = true,
    failStore = false,
    providerUser = identity;
  let saved: Session | undefined;
  const app = express();
  app.use(express.json());
  app.post(
    "/login",
    requireOrigin,
    createPrivyLogin({
      config: () => ({ provider: "privy", enabled, appId: "test-app" }),
      verify: async (bearer) => {
        try {
          const verified = await verify(bearer);
          assert.equal(verified.user_id, identity.id);
          return providerUser;
        } catch {
          throw new LoginError(401, "Invalid sign-in.");
        }
      },
      establish: async (_req, res, session) => {
        if (failStore) throw new Error("private database connection detail");
        saved = session;
        res.json(session);
      },
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const port = (server.address() as { port: number }).port;
  const request = (
    body: object,
    bearer = token(),
    origin = "http://localhost:5174",
  ) =>
    fetch(`http://127.0.0.1:${port}/login`, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify(body),
    });
  try {
    assert.equal(
      (await request({ mode: "editor" }, token(), "https://evil.example"))
        .status,
      403,
    );
    assert.equal((await request({ mode: "admin" })).status, 400);
    assert.equal(
      (await request({ mode: "editor" }, "not.a.valid-token")).status,
      401,
    );
    const result = await request({
      mode: "editor",
      email: "forged@example.com",
      userId: "administrator",
      role: "editor",
    });
    assert.equal(result.status, 200);
    assert.equal(saved?.email, "editor@example.com");
    assert.equal(saved?.userId, identity.id);
    assert.ok(!JSON.stringify(await result.json()).includes("Bearer"));
    providerUser = {
      ...identity,
      linked_accounts: [
        {
          type: "email",
          address: "uninvited@example.com",
          verified_at: 1700000000,
        },
      ],
    };
    assert.equal(
      (await request({ mode: "editor", email: "editor@example.com" })).status,
      403,
    );
    assert.equal((await request({ mode: "curator" })).status, 200);
    providerUser = identity;
    failStore = true;
    const failed = await request({ mode: "editor" });
    assert.equal(failed.status, 503);
    assert.ok(
      !JSON.stringify(await failed.json()).includes("private database"),
    );
    enabled = false;
    assert.equal((await request({ mode: "editor" })).status, 503);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    if (previous === undefined) delete process.env.ATLAS_EDITOR_EMAILS;
    else process.env.ATLAS_EDITOR_EMAILS = previous;
  }
});
