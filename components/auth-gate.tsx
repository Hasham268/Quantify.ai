"use client";

import { useEffect, useState } from "react";
import { login, me, signup } from "@/lib/api";
import type { AuthResponse } from "@/lib/types";

type Props = {
  children: (auth: AuthResponse, onLogout: () => void) => React.ReactNode;
};

type Mode = "login" | "signup";

export function AuthGate({ children }: Props) {
  const [auth, setAuth] = useState<AuthResponse | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    me()
      .then(setAuth)
      .catch(() => setAuth(null));
  }, []);

  if (auth === undefined) {
    return <div className="flex min-h-screen items-center justify-center bg-[#efeae2] text-sm text-[#6d645b]">Loading…</div>;
  }

  if (auth) {
    return <>{children(auth, () => setAuth(null))}</>;
  }

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const result =
        mode === "login"
          ? await login(email, password)
          : await signup({ name, email, password, organizationName: organizationName || undefined, joinCode: joinCode || undefined });
      setAuth(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#efeae2] px-4 text-[#1e1a16]">
      <div className="w-full max-w-sm rounded-lg border border-[#d9d0c3] bg-white p-6 shadow-sm">
        <p className="text-[11px] uppercase tracking-[0.18em] text-[#8a5a32]">Quantify</p>
        <h1 className="mt-1 text-xl font-semibold">{mode === "login" ? "Sign in" : "Create your firm's account"}</h1>
        <div className="mt-4 flex gap-2 text-sm">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError("");
            }}
            className={`rounded-md px-3 py-1.5 ${mode === "login" ? "bg-[#1e1a16] text-white" : "border border-[#d9d0c3]"}`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError("");
            }}
            className={`rounded-md px-3 py-1.5 ${mode === "signup" ? "bg-[#1e1a16] text-white" : "border border-[#d9d0c3]"}`}
          >
            Create account
          </button>
        </div>
        <form
          className="mt-4 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {mode === "signup" ? (
            <label className="grid gap-1 text-xs text-[#6d645b]">
              Your name
              <input value={name} onChange={(event) => setName(event.target.value)} required className="rounded-md border border-[#d9d0c3] px-2 py-2 text-sm" />
            </label>
          ) : null}
          <label className="grid gap-1 text-xs text-[#6d645b]">
            Email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              className="rounded-md border border-[#d9d0c3] px-2 py-2 text-sm"
            />
          </label>
          <label className="grid gap-1 text-xs text-[#6d645b]">
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={8}
              className="rounded-md border border-[#d9d0c3] px-2 py-2 text-sm"
            />
          </label>
          {mode === "signup" ? (
            <>
              <p className="text-xs text-[#6d645b]">
                Starting a new firm account? Enter its name below. Joining teammates already on Quantify? Enter their invite code instead.
              </p>
              <label className="grid gap-1 text-xs text-[#6d645b]">
                Company name (new organization)
                <input
                  value={organizationName}
                  onChange={(event) => setOrganizationName(event.target.value)}
                  placeholder="e.g. Hameed & Co Construction"
                  className="rounded-md border border-[#d9d0c3] px-2 py-2 text-sm"
                />
              </label>
              <label className="grid gap-1 text-xs text-[#6d645b]">
                Invite code (join an existing organization)
                <input
                  value={joinCode}
                  onChange={(event) => setJoinCode(event.target.value)}
                  placeholder="e.g. WX73-EL97"
                  className="rounded-md border border-[#d9d0c3] px-2 py-2 text-sm uppercase"
                />
              </label>
            </>
          ) : null}
          {error ? <p className="text-sm text-[#9b2c2c]">{error}</p> : null}
          <button type="submit" disabled={busy} className="rounded-md bg-[#9a4e1e] px-3 py-2 text-sm text-white disabled:opacity-60">
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}
