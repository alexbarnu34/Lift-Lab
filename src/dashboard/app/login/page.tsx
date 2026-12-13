"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

// The seeded demo account (MVP-14). HACKATHON SHORTCUT: no sign-up; one label account from the seed.
const DEMO_EMAIL = "demo@liftlab.test";
// Pre-filled so the jury only presses Log in. The account holds demo campaigns only; the README lists it too.
const DEMO_PASSWORD = "liftlab-demo";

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
  const formRef = useRef<HTMLFormElement>(null);

  // Exaggerated feedback: a wrong password shakes the form once (rests under reduced motion).
  function shake() {
    const form = formRef.current;
    if (!form) return;
    form.classList.remove("shake");
    void form.offsetWidth; // restart the animation when it fires twice in a row
    form.classList.add("shake");
  }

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
      if (response.status === 401) {
        setStatus("That email and password did not match. Try again.");
        shake();
      } else {
        setStatus("We could not log you in right now. The database may be waking up: try again in a few seconds.");
      }
    } catch {
      setStatus("No connection to the server. Check your internet and try again.");
    }
    setSending(false);
  }

  return (
    <main className="centered">
      <div className="centered__card">
        {/* A plain link: "/" is the static showcase page, outside the React app. */}
        <a href="/" className="brand centered__brand"><span className="logo" aria-hidden="true" /><span className="visually-hidden">Lift Lab</span></a>
        <div className="stack stack--tight">
          <h1>Log in to your label</h1>
          <p className="muted">See what your TikTok campaigns turned into on Spotify in Romania.</p>
        </div>
        <form ref={formRef} className="card form" onSubmit={submit} onAnimationEnd={() => formRef.current?.classList.remove("shake")} noValidate>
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
              className="input" id="password" name="password" type="password" autoComplete="current-password" defaultValue={DEMO_PASSWORD}
              aria-invalid={errors.password ? true : undefined} aria-describedby={errors.password ? "password-error" : undefined}
            />
            {errors.password && <p className="field__error" id="password-error">{errors.password}</p>}
          </div>
          <button className="btn btn--primary btn--block" type="submit" disabled={sending}>Log in</button>
          <p className={status && !sending ? "form__status form__status--error" : "form__status"} role="status">{status}</p>
        </form>
        <p className="muted note">
          Demo account, already filled in: <span className="mono">{DEMO_EMAIL}</span>. Press Log in.
        </p>
      </div>
    </main>
  );
}
