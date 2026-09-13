import { randomBytes } from "node:crypto";
import { SiweMessage } from "siwe";
import type { NextFunction, Request, Response } from "express";
import type { Session } from "../shared/model";
import { createSession, deleteSession, readSession } from "./database";
import { enforceEditorAccess } from "./auth-policy";

const challenges = new Map<
  string,
  { nonce: string; expires: number; origin: string }
>();
export function editorWallets() {
  return new Set(
    (process.env.ATLAS_EDITOR_WALLETS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}
export function cookie(req: Request, name: string) {
  const value = req.headers.cookie
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}
const cookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
export function allowedOrigin(origin: string) {
  if (process.env.ATLAS_ORIGIN) return origin === process.env.ATLAS_ORIGIN;
  return (
    process.env.NODE_ENV !== "production" &&
    [
      "http://localhost:5174",
      "http://127.0.0.1:5174",
      "http://localhost:4310",
      "http://127.0.0.1:4310",
    ].includes(origin)
  );
}
export function requireOrigin(req: Request, res: Response, next: NextFunction) {
  if (!allowedOrigin(req.headers.origin ?? "")) {
    res
      .status(403)
      .json({ error: "This request did not originate from Atlas." });
    return;
  }
  next();
}
export async function sessionFor(req: Request): Promise<Session> {
  const token = cookie(req, "atlas_session");
  if (!token) return { role: "visitor" };
  const session = await readSession(token);
  if (!session) return { role: "visitor" };
  return enforceEditorAccess(session, editorWallets());
}
export async function requireEditor(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const session = await sessionFor(req);
    if (session.role !== "editor") {
      res.status(403).json({ error: "An invited editor account is required." });
      return;
    }
    res.locals.session = session;
    next();
  } catch {
    res
      .status(503)
      .json({ error: "Editor authentication is temporarily unavailable." });
  }
}
export function challenge(req: Request, res: Response) {
  const now = Date.now();
  for (const [id, c] of challenges) if (c.expires < now) challenges.delete(id);
  if (challenges.size > 1000) {
    res
      .status(429)
      .json({ error: "Too many sign-in attempts. Try again shortly." });
    return;
  }
  const id = randomBytes(32).toString("hex");
  const nonce = randomBytes(16).toString("hex");
  challenges.set(id, {
    nonce,
    expires: now + 300000,
    origin: req.headers.origin!,
  });
  res.cookie("atlas_challenge", id, { ...cookieOptions, maxAge: 300000 });
  res.json({
    nonce,
    domain: new URL(req.headers.origin!).host,
    uri: req.headers.origin,
    expiresAt: new Date(now + 300000).toISOString(),
  });
}
export async function verifyLogin(req: Request, res: Response) {
  const id = cookie(req, "atlas_challenge");
  const c = id ? challenges.get(id) : undefined;
  if (id) challenges.delete(id);
  res.clearCookie("atlas_challenge", cookieOptions);
  if (!c || c.expires < Date.now() || c.origin !== req.headers.origin) {
    res.status(401).json({ error: "Sign-in expired. Please try again." });
    return;
  }
  const { message, signature, mode } = req.body ?? {};
  if (
    typeof message !== "string" ||
    message.length > 6000 ||
    typeof signature !== "string" ||
    signature.length > 2000 ||
    !["curator", "editor"].includes(mode)
  ) {
    res.status(400).json({ error: "Invalid sign-in request." });
    return;
  }
  let wallet: string;
  try {
    const siwe = new SiweMessage(message);
    if (
      siwe.uri !== c.origin ||
      !siwe.expirationTime ||
      Date.parse(siwe.expirationTime) > c.expires + 1000 ||
      Date.parse(siwe.issuedAt!) > Date.now() + 30000 ||
      Date.parse(siwe.issuedAt!) < Date.now() - 300000
    )
      throw new Error("Invalid message bounds");
    const result = await siwe.verify({
      signature,
      domain: new URL(c.origin).host,
      nonce: c.nonce,
      time: new Date().toISOString(),
    });
    if (!result.success) throw new Error("Invalid signature");
    wallet = result.data.address.toLowerCase();
  } catch {
    res
      .status(401)
      .json({ error: "The wallet signature could not be verified." });
    return;
  }
  if (mode === "editor" && !editorWallets().has(wallet)) {
    res
      .status(403)
      .json({ error: "This wallet has not been invited as an Atlas editor." });
    return;
  }
  const session: Session = {
    role: mode === "editor" ? "editor" : "curator",
    userId: wallet,
    displayName: `${wallet.slice(0, 6)}…${wallet.slice(-4)}`,
  };
  await establishSession(req, res, session);
}
export async function establishSession(
  req: Request,
  res: Response,
  session: Session,
) {
  const token = randomBytes(32).toString("hex");
  try {
    const old = cookie(req, "atlas_session");
    if (old) await deleteSession(old);
    await createSession(token, session);
  } catch {
    res.status(503).json({
      error: "Sign-in storage is unavailable. Please try again later.",
    });
    return;
  }
  res.cookie("atlas_session", token, {
    ...cookieOptions,
    maxAge: 12 * 3600000,
  });
  res.json(session);
}
export async function logout(req: Request, res: Response) {
  const token = cookie(req, "atlas_session");
  res.clearCookie("atlas_session", cookieOptions);
  try {
    if (token) await deleteSession(token);
  } catch {
    console.warn(
      "Session revocation storage unavailable; browser session cleared.",
    );
  }
  res.json({ role: "visitor" });
}
