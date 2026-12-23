import { Link } from "@tanstack/react-router";
import { BadgePercent, Check, ChevronDown, Compass, Heart, MapPin, ReceiptText, UsersRound, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { CITIES, CITY_BY_ID } from "@/catalog/data";
import { AccountButton, AccountDialog } from "@/components/Account";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCommunityPoll } from "@/community/api";
import { PlansDot } from "@/components/community/PlansDot";
import { cn } from "@/lib/utils";
import { usePlatform } from "@/platform/store";

export const DEMO_LABEL = "Demo listings • simulated data";

const NAV: { to: "/" | "/plans" | "/saved" | "/orders" | "/rewards"; label: string; icon: LucideIcon }[] = [
  { to: "/", label: "Discover", icon: Compass },
  { to: "/plans", label: "Plans", icon: UsersRound },
  { to: "/saved", label: "Saved", icon: Heart },
  { to: "/orders", label: "Orders", icon: ReceiptText },
  { to: "/rewards", label: "Rewards", icon: BadgePercent },
];

function CityChooser() {
  const city = usePlatform((s) => s.city);
  const setCity = usePlatform((s) => s.setCity);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" data-testid="city-button" aria-haspopup="dialog" aria-label={`City: ${CITY_BY_ID[city].name}. Change city`} onClick={() => setOpen(true)}
        className="flex min-h-11 min-w-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
        <MapPin className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="truncate">{CITY_BY_ID[city].name}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Choose your city</DialogTitle>
            <DialogDescription>Listings, cinemas and venues change with the city. All of them are fictional demo data.</DialogDescription>
          </DialogHeader>
          <ul className="grid grid-cols-2 gap-2">
            {CITIES.map((c) => (
              <li key={c.id}>
                <button type="button" aria-pressed={c.id === city} onClick={() => { setCity(c.id); setOpen(false); }}
                  className={cn("flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm font-semibold hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", c.id === city && "border-primary bg-primary/10 text-primary")}>
                  {c.name}
                  {c.id === city && <Check className="size-4" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

const navLink = "flex items-center justify-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** Header, city chooser, account entry and navigation shared by every Discover page. */
export function Shell({ children }: { children: ReactNode }) {
  useEffect(() => usePlatform.getState().init(), []);
  useCommunityPoll();
  return (
    <div className="min-h-dvh min-w-0 bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur-sm">
        <div className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-3 py-1.5 lg:flex lg:gap-3 lg:px-6 xl:px-8">
          <Link to="/" className="rounded-md py-1.5 font-display text-xl font-extrabold tracking-tight focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring lg:text-2xl">
            Mi<span className="text-primary">lo</span>
          </Link>
          <div className="flex min-w-0 justify-start"><CityChooser /></div>
          <nav aria-label="Main" className="hidden items-center gap-1 lg:ml-4 lg:flex">
            {NAV.map((n) => (
              <Link key={n.to} to={n.to} activeOptions={{ exact: true }} activeProps={{ className: "bg-accent text-primary", "aria-current": "page" }} className={cn(navLink, "rounded-lg px-3 py-2 text-sm font-semibold")}>
                <n.icon className="size-4" aria-hidden />{n.label}{n.to === "/plans" && <PlansDot />}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 lg:ml-auto">
            <span data-testid="demo-label" className="hidden rounded-md bg-warning/12 px-2 py-1 text-[11px] font-semibold text-warning lg:inline">{DEMO_LABEL}</span>
            <AccountButton />
          </div>
        </div>
        <p data-testid="demo-label" className="bg-warning/12 px-3 py-0.5 text-center text-[11px] font-semibold text-warning lg:hidden">{DEMO_LABEL}</p>
      </header>
      <main className="w-full min-w-0 px-3 pb-28 pt-3 lg:px-6 lg:pb-12 lg:pt-5 xl:px-8">{children}</main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.map((n) => (
          <Link key={n.to} to={n.to} activeOptions={{ exact: true }} activeProps={{ className: "text-primary", "aria-current": "page" }} className={cn(navLink, "min-h-[60px] flex-col py-2 text-[11px] font-semibold")}>
            <span className="relative"><n.icon className="size-5" aria-hidden />{n.to === "/plans" && <PlansDot className="absolute -right-1.5 -top-0.5" />}</span>{n.label}
          </Link>
        ))}
      </nav>
      <AccountDialog />
    </div>
  );
}

export function PageTitle({ title, hint, aside }: { title: string; hint?: string; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3 lg:mb-6">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight lg:text-3xl">{title}</h1>
        {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      </div>
      {aside}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed px-4 py-10 text-center">
      <Icon className="size-8 text-muted-foreground" aria-hidden />
      <h2 className="font-display text-base font-semibold">{title}</h2>
      <div className="grid max-w-sm justify-items-center gap-3 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}
