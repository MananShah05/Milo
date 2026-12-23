import { Star } from "lucide-react";
import { useEffect, useState } from "react";

import { demoReviews, type Listing } from "@/catalog/data";
import { Heading, Pill, Surface } from "@/components/bits";
import { Rating } from "@/components/platform/cards";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { usePlatform } from "@/platform/store";
import { useApp } from "@/store";

export function Reviews({ listing }: { listing: Listing }) {
  const userId = usePlatform((s) => s.userId);
  const mine = usePlatform((s) => s.reviews[listing.id]);
  const save = usePlatform((s) => s.saveReview);
  const openAccount = useApp((s) => s.setAuthOpen);
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [body, setBody] = useState(mine?.body ?? "");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setRating(mine?.rating ?? 0); setBody(mine?.body ?? ""); }, [mine]);
  const run = async (review: { rating: number; body: string } | null) => {
    setBusy(true);
    const error = await save(listing.id, review);
    setBusy(false);
    setNote(error ?? (review ? "Your review is saved to your account." : "Your review was removed."));
  };
  return (
    <Surface>
      <Heading aside={<Rating value={listing.rating} votes={listing.votes} />}>Ratings and reviews</Heading>
      {userId ? (
        <form className="grid gap-2 rounded-lg bg-muted/50 p-3" onSubmit={(e) => { e.preventDefault(); if (rating < 1) setNote("Choose 1 to 5 stars."); else void run({ rating, body: body.trim() }); }}>
          <p className="text-sm font-semibold">{mine ? "Your review" : "Rate this"}</p>
          <div role="radiogroup" aria-label="Your rating" className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} onClick={() => setRating(n)} className="grid size-11 place-items-center rounded-full hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                <Star className={cn("size-6", n <= rating ? "fill-warning text-warning" : "text-muted-foreground")} aria-hidden />
              </button>
            ))}
          </div>
          <Textarea aria-label="Your review (optional)" placeholder="Say what you liked (optional)" maxLength={600} value={body} onChange={(e) => setBody(e.target.value)} className="min-h-20 text-base" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy} className="min-h-11">{mine ? "Update review" : "Save review"}</Button>
            {mine && <Button type="button" variant="outline" disabled={busy} className="min-h-11" onClick={() => void run(null)}>Delete</Button>}
          </div>
          {note && <p role="status" className="text-sm font-semibold text-primary">{note}</p>}
          <p className="text-xs text-muted-foreground">Only you can see your review in this demo; it isn't shown to other people.</p>
        </form>
      ) : (
        <Button variant="outline" className="min-h-11 w-full" onClick={() => openAccount(true, "Sign in to rate and review.")}>Sign in to rate and review</Button>
      )}
      <div className="mt-3 flex items-center gap-2"><h3 className="text-sm font-semibold">Sample reviews</h3><Pill tone="warn">Demo</Pill></div>
      <ul className="mt-1.5 grid gap-2">
        {demoReviews(listing.id).map((r) => (
          <li key={r.name} className="rounded-lg bg-muted/40 px-3 py-2 text-sm">
            <span className="font-semibold">{r.name}</span> <Rating value={r.rating} />
            <p className="text-muted-foreground">{r.text}</p>
          </li>
        ))}
      </ul>
    </Surface>
  );
}
