"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      if (res.ok) {
        window.location.assign("/");
        return;
      }
      setError(res.status === 401 ? "That password is not right. Try again." : "Sign-in failed. Try again in a moment.");
    } catch {
      setError("Could not reach the server. Check the connection and try again.");
    }
    setBusy(false);
  };

  return (
    <main className="flex h-dvh flex-col overflow-y-auto bg-sky">
      <header className="flex h-12 shrink-0 items-center px-4 desk:h-14 desk:px-5">
        <p className="whitespace-nowrap text-lg font-semibold">Tell Paytm once</p>
      </header>
      <div className="flex flex-1 items-start justify-center px-4 pb-6 pt-4 desk:items-center">
        <form onSubmit={submit} className="w-full max-w-[420px] space-y-4 rounded-2xl bg-white p-5 desk:p-7">
          <h1 className="text-3xl font-semibold leading-tight">Sign in</h1>
          <p className="text-base leading-snug">One voice note and one screenshot become a report that code checks and a person approves.</p>

          <div>
            <label htmlFor="password" className="mb-1 block text-base font-semibold">
              Password
            </label>
            <div className="flex gap-2">
              <input
                id="password"
                name="password"
                type={shown ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={error !== ""}
                aria-describedby={error ? "login-error" : undefined}
                className="min-h-11 min-w-0 flex-1 rounded-lg border-2 border-navy px-3 text-base"
              />
              <Button variant="outline" aria-pressed={shown} aria-label={shown ? "Hide the password" : "Show the password"} onClick={() => setShown((v) => !v)} className="w-[92px] px-2">
                {shown ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
                {shown ? "Hide" : "Show"}
              </Button>
            </div>
          </div>

          <p id="login-error" role="alert" className={error ? "rounded-lg bg-alarm px-3 py-2 text-base font-semibold leading-snug text-white" : "sr-only"}>
            {error}
          </p>

          <Button type="submit" size="lg" disabled={busy || password === ""} className="w-full">
            {busy ? "Signing in" : "Sign in"}
          </Button>
          <p className="border-t-2 border-navy/15 pt-3 text-sm font-semibold leading-snug">Hackathon prototype, not a Paytm product.</p>
        </form>
      </div>
    </main>
  );
}
