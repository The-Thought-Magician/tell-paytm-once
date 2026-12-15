export function sessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET ?? "";
  return secret.length >= 32 ? secret : null;
}

export function sitePassword(): string | null {
  return process.env.SITE_PASSWORD || null;
}

export function siteReady(): boolean {
  return sessionSecret() !== null && sitePassword() !== null;
}

export function geminiKey(): string | null {
  return (process.env.GEMINI_API_KEY ?? "").trim() || null;
}
