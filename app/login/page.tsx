"use client";

import { useState } from "react";
import type { FormEvent } from "react";

export default function Login() {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (response.ok) {
      window.location.assign("/");
      return;
    }
    const body: { error?: string } = await response.json().catch(() => ({}));
    setMessage(body.error ?? "Could not sign in.");
    setBusy(false);
  }

  return (
    <main>
      <form onSubmit={submit}>
        <h1>Sign in</h1>
        <input type="password" aria-label="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button type="submit" disabled={busy}>
          Sign in
        </button>
        <p role="alert">{message}</p>
      </form>
    </main>
  );
}
