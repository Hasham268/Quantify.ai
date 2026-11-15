import type { NextFunction, Request, Response } from "express";
import { SESSION_COOKIE, verifySession, type SessionPayload } from "./session";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: SessionPayload;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = req.cookies?.[SESSION_COOKIE];
  const session = typeof token === "string" ? verifySession(token) : null;
  if (!session) {
    res.status(401).json({ error: "Sign in to continue." });
    return;
  }
  req.auth = session;
  next();
}

export function randomJoinCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 8; i += 1) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
