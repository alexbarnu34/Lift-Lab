"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

// The seeded demo account (MVP-14). HACKATHON SHORTCUT: no sign-up; one label account from the seed.
const DEMO_EMAIL = "demo@liftlab.test";

type FieldErrors = { email?: string; password?: string };

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!email.includes("@")) errors.email = "Write an email address with an @.";
  if (!password) errors.password = "Write your password.";
  return errors;
}

export default function LoginPage() {
  const router = useRouter();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const found = validate(email, password);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setStatus(null);
      document.getElementById(found.email ? "email" : "password")?.focus();
      return;
    }
    setSending(true);
    setStatus("Logging in");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (response.ok) {
        router.push("/campaigns");
        return;
      }
      setStatus(response.status === 401
        ? "That email and password did not match. Try again."
        : "We could not log you in right now. The database may be waking up: try again in a few seconds.");
    } catch {
      setStatus("No connection to the server. Check your internet and try again.");
    }
    setSending(false);
  }

  return (
    <main className="centered">
      <div className="centered__card">
        <Link href="/" className="brand centered__brand"><span className="mark" data-mark="ring" aria-hidden="true" />Lift Lab</Link>
        <div className="stack stack--tight">
          <h1>Log in to your label</h1>
          <p className="muted">See what your TikTok campaigns turned into on Spotify in Romania.</p>
        </div>
        <form className="card form" onSubmit={submit} noValidate>
          <div className="field">
            <label className="field__label" htmlFor="email">Email</label>
            <input
              className="input" id="email" name="email" type="email" autoComplete="email" defaultValue={DEMO_EMAIL}
              aria-invalid={errors.email ? true : undefined} aria-describedby={errors.email ? "email-error" : undefined}
            />
            {errors.email && <p className="field__error" id="email-error">{errors.email}</p>}
          </div>
          <div className="field">
            <label className="field__label" htmlFor="password">Password</label>
            <input
              className="input" id="password" name="password" type="password" autoComplete="current-password"
              aria-invalid={errors.password ? true : undefined} aria-describedby={errors.password ? "password-error" : undefined}
            />
            {errors.password && <p className="field__error" id="password-error">{errors.password}</p>}
          </div>
          <button className="btn btn--primary btn--block" type="submit" disabled={sending}>Log in</button>
          <p className={status && !sending ? "form__status form__status--error" : "form__status"} role="status">{status}</p>
        </form>
        <p className="muted note">
          Demo account: <span className="mono">{DEMO_EMAIL}</span>. The demo runs on simulated data.
        </p>
      </div>
    </main>
  );
}
