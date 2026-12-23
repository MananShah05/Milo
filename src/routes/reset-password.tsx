import { Link, createFileRoute } from "@tanstack/react-router";
import { useId, useState, type FormEvent } from "react";

import { MIN_PASSWORD } from "@/components/Account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/store";
import { EVENT } from "@/venue/model";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Choose a new password — Milo" },
      { name: "description", content: "Set a new password for your Milo account." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Choose a new password — Milo" },
      { property: "og:description", content: "Set a new password for your Milo account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const checked = useApp((s) => s.authChecked);
  const user = useApp((s) => s.user);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const a = useId();
  const b = useId();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) return setError(`Use a password of at least ${MIN_PASSWORD} characters.`);
    if (password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) return setError(err.message || "The password couldn't be changed. Ask for a new link and try again.");
    setDone(true);
  };

  return (
    <main className="atlas-app flex min-h-dvh items-center justify-center bg-background px-4 py-8 text-foreground">
      <div className="w-full max-w-sm rounded-xl border bg-card p-5">
        <p className="font-display text-sm font-bold">Mi<span className="text-primary">lo</span></p>
        <h1 className="mt-2 font-display text-xl font-bold">Choose a new password</h1>
        <p className="mt-1 text-xs font-bold text-warning">{EVENT.demoLabel}</p>
        {done ? (
          <div className="mt-4 grid gap-3">
            <p role="status" className="text-sm">Your password has been changed and you're signed in.</p>
            <Button asChild size="lg"><Link to="/">Go to Milo</Link></Button>
          </div>
        ) : !checked ? (
          <p role="status" className="mt-4 text-sm text-muted-foreground">Checking your link…</p>
        ) : !user ? (
          <div className="mt-4 grid gap-3">
            <p role="alert" className="text-sm">This reset link is no longer valid. Links work once and expire after a while. Open the app and choose "Forgot password?" to get a new one.</p>
            <Button asChild variant="secondary" size="lg"><Link to="/">Back to Milo</Link></Button>
          </div>
        ) : (
          <form className="mt-4 grid gap-3" onSubmit={submit}>
            <p className="break-all text-sm text-muted-foreground">For {user.email}</p>
            <div className="grid gap-1.5">
              <Label htmlFor={a}>New password</Label>
              <Input id={a} className="h-11 text-base" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={b}>Repeat new password</Label>
              <Input id={b} className="h-11 text-base" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
            </div>
            {error && <p role="alert" className="text-sm font-semibold text-warning">{error}</p>}
            <Button type="submit" size="lg" disabled={busy}>{busy ? "Saving…" : "Save new password"}</Button>
          </form>
        )}
      </div>
    </main>
  );
}
