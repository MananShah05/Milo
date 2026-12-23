import { CircleCheck, LogOut, MailCheck, UserRound } from "lucide-react";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { useApp } from "@/store";

export const MIN_PASSWORD = 8;

/** Account entry shown in the event header on every tab. */
export function AccountButton({ className }: { className?: string }) {
  const user = useApp((s) => s.user);
  const name = useApp((s) => s.displayName);
  const open = useApp((s) => s.setAuthOpen);
  const label = user ? (name ?? user.email) : null;
  return (
    <button
      type="button"
      data-testid="account-button"
      aria-haspopup="dialog"
      aria-label={label ? `Account: ${label}` : "Sign in or create account"}
      onClick={() => open(true)}
      className={cn("grid size-11 shrink-0 place-items-center rounded-lg hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", className)}
    >
      {label ? (
        <span aria-hidden className="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold uppercase text-primary-foreground">
          {label.trim().charAt(0) || "?"}
        </span>
      ) : (
        <UserRound className="size-5" aria-hidden />
      )}
    </button>
  );
}

function Field({ label, hint, ...props }: { label: string; hint?: string } & React.ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} className="h-11 text-base" aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const Problem = ({ children }: { children: ReactNode }) =>
  children ? <p role="alert" className="text-sm font-semibold text-warning">{children}</p> : null;

type View = "signin" | "register" | "forgot" | "sent";

function friendly(message: string, code?: string) {
  if (code === "invalid_credentials") return "Email or password is incorrect.";
  if (code === "email_not_confirmed") return "Confirm your email first: open the link we sent you, then sign in.";
  if (code === "weak_password") return `Choose a stronger password of at least ${MIN_PASSWORD} characters.`;
  if (code === "over_email_send_rate_limit") return "Too many emails were requested. Wait a few minutes and try again.";
  return message || "Something went wrong. Please try again.";
}

function SignedOut({ notice }: { notice: string | null }) {
  const [view, setView] = useState<View>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [sent, setSent] = useState<{ kind: "confirm" | "reset"; resent?: boolean } | null>(null);
  const go = (v: View) => { setView(v); setError(null); setUnconfirmed(false); };

  const run = async (e: FormEvent, work: () => Promise<void>) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter a valid email address.");
    if (view !== "forgot" && !password) return setError("Enter your password.");
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch {
      setError("Couldn't reach the account service. Check your connection and try again.");
    }
    setBusy(false);
  };
  const origin = () => window.location.origin;

  const signIn = (e: FormEvent) =>
    run(e, async () => {
      const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (!err) return useApp.getState().setAuthOpen(false);
      setUnconfirmed(err.code === "email_not_confirmed");
      setError(friendly(err.message, err.code));
    });
  const register = (e: FormEvent) =>
    run(e, async () => {
      const clean = name.trim();
      if (clean.length < 1 || clean.length > 60) return setError("Enter a display name of 1 to 60 characters.");
      if (password.length < MIN_PASSWORD) return setError(`Use a password of at least ${MIN_PASSWORD} characters.`);
      const { data, error: err } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: origin(), data: { display_name: clean } },
      });
      if (err) return setError(friendly(err.message, err.code));
      // No session yet means the email still has to be confirmed.
      if (data.session) return useApp.getState().setAuthOpen(false);
      setSent({ kind: "confirm" });
      setView("sent");
    });
  const forgot = (e: FormEvent) =>
    run(e, async () => {
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${origin()}/reset-password` });
      if (err) return setError(friendly(err.message, err.code));
      setSent({ kind: "reset" });
      setView("sent");
    });
  const resend = async () => {
    setBusy(true);
    const { error: err } = await supabase.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: origin() } });
    setBusy(false);
    if (err) return setError(friendly(err.message, err.code));
    setError(null);
    setUnconfirmed(false);
    setSent({ kind: "confirm", resent: true });
    setView("sent");
  };

  if (view === "sent" && sent)
    return (
      <div className="grid gap-3" data-testid="auth-sent">
        <p role="status" className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">
          <MailCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <span>
            {sent.kind === "confirm"
              ? <>Check <strong className="break-all">{email.trim()}</strong> and open the confirmation link{sent.resent ? " we just sent again" : ""}. You'll be signed in when you come back. You are not signed in yet.</>
              : <>If an account exists for <strong className="break-all">{email.trim()}</strong>, a link to set a new password is on its way.</>}
          </span>
        </p>
        <Problem>{error}</Problem>
        {sent.kind === "confirm" && <Button variant="secondary" disabled={busy} onClick={resend}>Send the link again</Button>}
        <Button variant="ghost" onClick={() => go("signin")}>Back to sign in</Button>
      </div>
    );

  return (
    <div className="grid gap-3">
      {notice && <p role="status" className="rounded-lg border border-warning/30 bg-warning/10 p-2.5 text-sm">{notice}</p>}
      {view !== "forgot" && (
        <div role="group" aria-label="Sign in or create account" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          {(["signin", "register"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => go(v)}
              className={cn("min-h-10 rounded-md text-sm font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", view === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}>
              {v === "signin" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>
      )}
      <form className="grid gap-3" onSubmit={view === "signin" ? signIn : view === "register" ? register : forgot} noValidate>
        {view === "register" && (
          <Field label="Display name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" maxLength={60} required />
        )}
        <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required />
        {view !== "forgot" && (
          <Field label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required
            autoComplete={view === "register" ? "new-password" : "current-password"}
            {...(view === "register" ? { minLength: MIN_PASSWORD, hint: `At least ${MIN_PASSWORD} characters.` } : {})} />
        )}
        {view === "forgot" && <p className="text-sm text-muted-foreground">We'll email you a link to choose a new password.</p>}
        <Problem>{error}</Problem>
        {unconfirmed && <Button type="button" variant="secondary" disabled={busy} onClick={resend}>Send the confirmation link again</Button>}
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? "Please wait…" : view === "signin" ? "Sign in" : view === "register" ? "Create account" : "Email me a reset link"}
        </Button>
      </form>
      {view === "signin" && <Button variant="link" className="h-auto justify-self-start p-0" onClick={() => go("forgot")}>Forgot password?</Button>}
      {view === "forgot" && <Button variant="ghost" onClick={() => go("signin")}>Back to sign in</Button>}
      <p className="text-xs text-muted-foreground">
        Demo event: tickets, payments and refunds are simulated. Your account itself is real and only stores your email, display name, demo bookings and trip settings.
      </p>
    </div>
  );
}

function SignedIn({ notice }: { notice: string | null }) {
  const user = useApp((s) => s.user);
  const displayName = useApp((s) => s.displayName);
  const status = useApp((s) => s.accountStatus);
  const save = useApp((s) => s.setDisplayName);
  const signOut = useApp((s) => s.signOut);
  const retry = useApp((s) => s.retryAccount);
  const [name, setName] = useState(displayName ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setName(displayName ?? ""), [displayName]);
  return (
    <div className="grid gap-3" data-testid="account-view">
      {notice && <p role="status" className="flex items-center gap-2 text-sm text-primary"><CircleCheck className="size-4" aria-hidden />{notice}</p>}
      <p className="text-sm">Signed in as <strong className="break-all">{user?.email}</strong></p>
      {status === "loading" && <p role="status" className="text-sm text-muted-foreground">Loading your bookings…</p>}
      {status === "error" && (
        <div role="alert" className="grid gap-2 text-sm font-semibold text-warning">
          Your account data couldn't be loaded.
          <Button variant="secondary" size="sm" onClick={retry}>Try again</Button>
        </div>
      )}
      <form className="grid gap-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const error = await save(name);
        setBusy(false);
        setMsg(error ? { ok: false, text: error } : { ok: true, text: "Name saved." });
      }}>
        <Field label="Display name" value={name} onChange={(e) => { setName(e.target.value); setMsg(null); }} maxLength={60} autoComplete="nickname" required />
        {msg && <p role={msg.ok ? "status" : "alert"} className={cn("text-sm font-semibold", msg.ok ? "text-primary" : "text-warning")}>{msg.text}</p>}
        <Button type="submit" variant="secondary" disabled={busy || status !== "ready" || name.trim() === (displayName ?? "")}>Save name</Button>
      </form>
      <ul className="grid list-disc gap-1 pl-4 text-xs text-muted-foreground">
        <li>Your demo bookings, passes, return history and trip settings are saved to this account and follow you to other devices.</li>
        <li>Anything made on this device as a guest stays on the device and is not added to your account. It comes back when you sign out.</li>
        <li>Your location is never saved. Payments, refunds and the event are simulated.</li>
      </ul>
      <Button variant="outline" onClick={() => void signOut()}><LogOut /> Sign out</Button>
    </div>
  );
}

/** Mounted once on the home screen; opened from the header button or a "Sign in to book" prompt. */
export function AccountDialog() {
  const open = useApp((s) => s.authOpen);
  const notice = useApp((s) => s.authNotice);
  const setOpen = useApp((s) => s.setAuthOpen);
  const user = useApp((s) => s.user);
  return (
    <Dialog open={open} onOpenChange={(o) => setOpen(o)}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">{user ? "Your account" : "Milo account"}</DialogTitle>
          <DialogDescription>
            {user ? "Manage your name or sign out." : "Guests can explore everything. Sign in to book demo tickets and keep your passes and trip plan across devices."}
          </DialogDescription>
        </DialogHeader>
        {user ? <SignedIn notice={notice} /> : <SignedOut notice={notice} />}
      </DialogContent>
    </Dialog>
  );
}
