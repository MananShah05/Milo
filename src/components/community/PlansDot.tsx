import { useCommunity } from "@/community/api";
import { cn } from "@/lib/utils";

/** A small dot on the Plans link when a request or message is waiting. */
export function PlansDot({ className }: { className?: string }) {
  const n = useCommunity((s) => (s.me ? s.me.friendRequests + s.me.joinRequests + s.me.unread + s.me.checkins + s.me.settlements : 0));
  if (n === 0) return null;
  return <span data-testid="plans-dot" role="status" aria-label={`${n} waiting in Plans`} className={cn("size-2.5 rounded-full bg-primary ring-2 ring-card", className)} />;
}
