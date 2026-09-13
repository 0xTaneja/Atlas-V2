import type { Request, Response } from "express";
import { PrivyClient, APIError, InvalidAuthTokenError } from "@privy-io/node";
import type { AuthConfig } from "../shared/auth";
import { LoginError, privySession, type PrivyIdentity } from "./auth-policy";
import { establishSession } from "./auth";

export function authConfig(): AuthConfig {
  const appId = process.env.PRIVY_APP_ID?.trim();
  const clientId = process.env.PRIVY_CLIENT_ID?.trim();
  const enabled =
    !!appId && /^[\w-]+$/.test(appId) && !!process.env.PRIVY_APP_SECRET?.trim();
  return {
    provider: "privy",
    enabled,
    ...(enabled ? { appId, ...(clientId ? { clientId } : {}) } : {}),
  };
}
let cached: { appId: string; secret: string; client: PrivyClient } | undefined;
export async function verifyPrivyIdentity(
  token: string,
): Promise<PrivyIdentity> {
  const appId = process.env.PRIVY_APP_ID?.trim(),
    secret = process.env.PRIVY_APP_SECRET?.trim();
  if (!appId || !secret)
    throw new LoginError(
      503,
      "Google and email sign-in have not been connected yet.",
    );
  if (!cached || cached.appId !== appId || cached.secret !== secret)
    cached = {
      appId,
      secret,
      client: new PrivyClient({
        appId,
        appSecret: secret,
        timeout: 10000,
        maxRetries: 0,
      }),
    };
  try {
    const claims = await cached.client.utils().auth().verifyAccessToken(token);
    if (claims.app_id !== appId || !claims.user_id.startsWith("did:privy:"))
      throw new LoginError(
        401,
        "Your sign-in could not be verified. Please try again.",
      );
    const user = await cached.client.users()._get(claims.user_id);
    if (user.id !== claims.user_id)
      throw new LoginError(
        401,
        "Your sign-in could not be verified. Please try again.",
      );
    return user;
  } catch (error) {
    if (error instanceof LoginError) throw error;
    if (error instanceof InvalidAuthTokenError)
      throw new LoginError(
        401,
        "Your sign-in expired or could not be verified. Please try again.",
      );
    if (error instanceof APIError && error.status === 404)
      throw new LoginError(401, "This sign-in account is no longer available.");
    // Provider errors may contain sensitive headers. Do not forward or log them.
    throw new LoginError(
      503,
      "The sign-in service is temporarily unavailable. Please try again shortly.",
    );
  }
}
// Dependency injection keeps authentication tests isolated; production always uses the real verifier.
export function createPrivyLogin(
  deps = {
    config: authConfig,
    verify: verifyPrivyIdentity,
    establish: establishSession,
  },
) {
  return async (req: Request, res: Response) => {
    const config = deps.config();
    if (!config.enabled || !config.appId) {
      res.status(503).json({
        error: "Google and email sign-in have not been connected yet.",
      });
      return;
    }
    const { mode } = req.body ?? {};
    const header = req.headers.authorization;
    if (
      !["curator", "editor"].includes(mode) ||
      typeof header !== "string" ||
      !/^Bearer [\w.-]+$/.test(header) ||
      header.length > 16384
    ) {
      res.status(400).json({ error: "Invalid sign-in request." });
      return;
    }
    try {
      const user = await deps.verify(header.slice(7));
      const session = privySession(user, mode, config.appId);
      await deps.establish(req, res, session);
    } catch (error) {
      res.status(error instanceof LoginError ? error.status : 503).json({
        error:
          error instanceof LoginError
            ? error.message
            : "Sign-in is temporarily unavailable. Please try again.",
      });
    }
  };
}
