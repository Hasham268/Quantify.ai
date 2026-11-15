import jwt from "jsonwebtoken";

export type SessionPayload = {
  userId: string;
  organizationId: string;
  email: string;
  name: string;
  role: string;
};

export const SESSION_COOKIE = "bidengine_session";
const SESSION_TTL = "7d";

function secret(): string {
  const value = process.env.AUTH_SECRET;
  if (!value) throw new Error("AUTH_SECRET is not set.");
  return value;
}

export function signSession(payload: SessionPayload): string {
  return jwt.sign(payload, secret(), { expiresIn: SESSION_TTL });
}

export function verifySession(token: string): SessionPayload | null {
  try {
    return jwt.verify(token, secret()) as SessionPayload;
  } catch {
    return null;
  }
}
