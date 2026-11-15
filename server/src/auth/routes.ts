import express from "express";
import { prisma } from "../prisma";
import { hashPassword, verifyPassword } from "./password";
import { SESSION_COOKIE, signSession } from "./session";
import { randomJoinCode, requireAuth } from "./middleware";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function authRouter(): express.Router {
  const router = express.Router();

  router.post("/signup", async (req, res, next) => {
    try {
      const name = String(req.body?.name ?? "").trim();
      const email = String(req.body?.email ?? "").trim().toLowerCase();
      const password = String(req.body?.password ?? "");
      const organizationName = String(req.body?.organizationName ?? "").trim();
      const joinCode = String(req.body?.joinCode ?? "").trim().toUpperCase();

      if (!name || !isEmail(email) || password.length < 8) {
        res.status(400).json({ error: "Enter a name, a valid email, and a password of at least 8 characters." });
        return;
      }
      if (!organizationName && !joinCode) {
        res.status(400).json({ error: "Enter your company name to create an organization, or an invite code to join one." });
        return;
      }

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        res.status(409).json({ error: "An account with that email already exists." });
        return;
      }

      let organization = joinCode ? await prisma.organization.findUnique({ where: { joinCode } }) : null;
      if (joinCode && !organization) {
        res.status(404).json({ error: "That invite code doesn't match any organization." });
        return;
      }
      let role = "member";
      if (!organization) {
        organization = await prisma.organization.create({
          data: { name: organizationName, joinCode: randomJoinCode() },
        });
        role = "admin";
      }

      const passwordHash = await hashPassword(password);
      const user = await prisma.user.create({
        data: { organizationId: organization.id, name, email, passwordHash, role },
      });

      const token = signSession({ userId: user.id, organizationId: organization.id, email, name, role });
      res.cookie(SESSION_COOKIE, token, COOKIE_OPTIONS);
      res.status(201).json({
        user: { id: user.id, name, email, role },
        organization: { id: organization.id, name: organization.name, joinCode: organization.joinCode },
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/login", async (req, res, next) => {
    try {
      const email = String(req.body?.email ?? "").trim().toLowerCase();
      const password = String(req.body?.password ?? "");
      const user = await prisma.user.findUnique({ where: { email }, include: { organization: true } });
      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        res.status(401).json({ error: "Incorrect email or password." });
        return;
      }
      const token = signSession({
        userId: user.id,
        organizationId: user.organizationId,
        email: user.email,
        name: user.name,
        role: user.role,
      });
      res.cookie(SESSION_COOKIE, token, COOKIE_OPTIONS);
      res.json({
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
        organization: { id: user.organization.id, name: user.organization.name, joinCode: user.organization.joinCode },
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/logout", (_req, res) => {
    res.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  router.get("/me", requireAuth, async (req, res, next) => {
    try {
      const organization = await prisma.organization.findUnique({ where: { id: req.auth!.organizationId } });
      if (!organization) {
        res.status(401).json({ error: "Sign in to continue." });
        return;
      }
      res.json({
        user: { id: req.auth!.userId, name: req.auth!.name, email: req.auth!.email, role: req.auth!.role },
        organization: { id: organization.id, name: organization.name, joinCode: organization.joinCode },
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
