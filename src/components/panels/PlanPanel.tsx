import { CalendarPlus, Check, Download, Navigation, RotateCcw, Share2, Ticket, TrainFront, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { Heading, Pill, SimTag, Surface } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildIcs, buildItineraryHtml, buildShareText, downloadBlob, downloadIcs, type ItineraryInput } from "@/lib/downloads";
import { MODE_BY_ID, SHOW, areaName } from "@/sim/journey";
import { formatIST } from "@/sim/sales";
import { useApp } from "@/store";
import { clockIST, homeLabel, useTrip } from "@/trip";
import { placeName } from "@/venue/graph";
import { EVENT, MEETUP_IDS, SECTION_BY_ID, formatINR } from "@/venue/model";

import { Stepper, Timeline } from "./TripPlanner";

export function PlanPanel() {
  const passes = useApp((s) => s.passes);
  const meetupId = useApp((s) => s.meetupId);
  const stepFree = useApp((s) => s.stepFree);
  const setMeetup = useApp((s) => s.setMeetup);
  const setTrip = useApp((s) => s.setTrip);
  const setTab = useApp((s) => s.setTab);
  const goTo = useApp((s) => s.goTo);
  const resetDemo = useApp((s) => s.resetDemo);
  const signedIn = useApp((s) => Boolean(s.user));
  const trip = useTrip();
  const [shared, setShared] = useState<string | null>(null);
  const [shareText, setShareText] = useState<string | null>(null);

  const active = passes.filter((p) => p.status === "active");
  const excluded = passes.length - active.length;
  const mode = MODE_BY_ID[trip.input.mode];
  const from = areaName(trip.input);

  const itineraryInput = (): ItineraryInput => {
    const now = Date.now();
    return {
      generatedAt: `${formatIST(now)} IST, ${new Date(now).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}`,
      tickets: active.map((p) => {
        const sec = SECTION_BY_ID[p.sectionId];
        return { id: p.id, section: sec?.name ?? p.sectionId, seat: p.seat, gate: sec ? (placeName(sec.gate).split(" · ")[0] ?? sec.gate) : "", price: p.facePrice };
      }),
      excluded,
      group: trip.input.groupSize,
      meetup: placeName(meetupId),
      stepFree,
      from,
      transport: mode.label,
      leaveBy: `${clockIST(trip.out.leaveBy)} IST`,
      seatedBy: `${clockIST(trip.out.seatedBy)} IST`,
      outSteps: trip.out.steps.map((s) => ({ time: clockIST(s.t), label: s.label })),
      homeBy: homeLabel(trip),
      backSteps: trip.back.steps.map((s) => ({ time: clockIST(s.t), label: s.label })),
      warnings: trip.back.warnings.map((w) => w.text),
      arrival: { from: trip.dropName, to: trip.seatId ? trip.seatName : trip.gateName, route: trip.arrival },
      back: { from: trip.seatId ? trip.seatName : trip.gateName, to: trip.dropName, route: trip.exit },
    };
  };

  const itinerary = () =>
    downloadBlob(new Blob([buildItineraryHtml(itineraryInput())], { type: "text/html;charset=utf-8" }), "milo-itinerary.html");

  const share = async () => {
    const text = buildShareText(itineraryInput());
    setShareText(null);
    if (navigator.share) {
      try {
        await navigator.share({ title: `${EVENT.artist} — plan`, text });
        setShared("Shared");
        return;
      } catch (e) {
        if ((e as DOMException).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShared("Copied to clipboard");
    } catch {
      setShared("Couldn't copy automatically — select the text below.");
      setShareText(text);
    }
  };

  const calendar = () =>
    downloadIcs(
      buildIcs({
        uid: "show-aarohi-sen-2027-01-16",
        start: Date.parse(EVENT.startUtc),
        end: Date.parse(EVENT.endUtc),
        title: `${EVENT.artist} — ${EVENT.tour} (demo event)`,
        description: `Gates ${EVENT.gatesClock}, show ${EVENT.startClock}, expected finish ${EVENT.endClock} IST. Leave ${from} by ${clockIST(trip.out.leaveBy)} (${mode.label}).${trip.seatId ? ` ${trip.seatName}, enter by ${trip.gateName}.` : ""} Meetup point: ${placeName(meetupId)}.\nSimulated demo data from Milo.`,
        location: `${EVENT.venue}, ${EVENT.city}`,
        alarmMinutes: Math.max(30, SHOW.startMin - trip.out.leaveBy + 30),
        now: Date.now(),
      }),
      "milo-show.ics",
    );

  return (
    <div className="grid gap-3">
      <Surface>
        <Heading aside={<SimTag />}>Show times (IST)</Heading>
        <dl className="grid grid-cols-3 gap-2 text-center" data-testid="plan-times">
          {[
            ["Gates", EVENT.gatesClock],
            ["Show", EVENT.startClock],
            ["Ends about", EVENT.endClock],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-muted/60 px-2 py-2">
              <dt className="text-[11px] font-medium text-muted-foreground">{k}</dt>
              <dd className="font-display text-sm font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Surface>

      <Surface>
        <Heading aside={<Pill>{signedIn ? "Saved to your account" : "Saved on this device"}</Pill>}>My active passes</Heading>
        {active.length === 0 ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">No active passes. Book a seat and your section, entry gate and routes fill in here.</p>
            <Button variant="secondary" size="sm" onClick={() => setTab("tickets")}>
              <Ticket /> Book tickets
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold" data-testid="plan-seat">
              {trip.seatName} · {active.length} pass{active.length === 1 ? "" : "es"} · enter by {trip.gateName}
            </p>
            <ul className="mt-1.5 grid gap-1 text-xs text-muted-foreground">
              {active.map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span className="truncate">{SECTION_BY_ID[p.sectionId]?.short} · {p.seat} · {p.id}</span>
                  <span className="tabular-nums">{formatINR(p.facePrice)}</span>
                </li>
              ))}
            </ul>
            <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={() => trip.seatId && goTo(trip.gateId, { type: "place", id: trip.seatId })}>
              <Navigation /> Route from {trip.gateName} to my seat
            </Button>
          </>
        )}
        {excluded > 0 && (
          <p className="mt-2 text-xs text-muted-foreground" data-testid="plan-excluded">
            {excluded} listed or transferred pass{excluded === 1 ? " is" : "es are"} left out of this plan.
          </p>
        )}
      </Surface>

      <Surface className="border-primary/40">
        <Heading aside={<Button size="xs" variant="ghost" onClick={() => setTab("travel")}><TrainFront /> Change</Button>}>
          Getting there
        </Heading>
        <p className="text-sm">
          Leave <strong>{from}</strong> by <strong data-testid="plan-leave-by" className="text-primary">{clockIST(trip.out.leaveBy)} IST</strong> · {mode.label}
        </p>
        <p className="mb-2 text-xs text-muted-foreground">Seated by {clockIST(trip.out.seatedBy)}, {SHOW.earlyMin} min before the show.</p>
        <Timeline steps={trip.out.steps} />
      </Surface>

      <Surface>
        <Heading>Getting home</Heading>
        <p className="text-sm">
          <span data-testid="plan-travel">{trip.dropName}</span> · home about <strong>{homeLabel(trip)}</strong>
        </p>
        {trip.back.warnings.map((w) => (
          <p key={w.text} role="alert" className="my-1.5 flex items-start gap-1.5 text-xs font-semibold text-warning">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {w.text}
          </p>
        ))}
        <div className="mt-2">
          <Timeline steps={trip.back.steps} />
        </div>
        <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={() => goTo(trip.seatId ?? trip.gateId, { type: "place", id: trip.dropId })}>
          <Navigation /> Show exit route on the map
        </Button>
      </Surface>

      <Surface>
        <Heading>Group and meetup</Heading>
        <Stepper label="People in your group" value={trip.input.groupSize} unit="" step={1} min={1} max={12} onChange={(v) => setTrip({ groupSize: v })} />
        <Label htmlFor="meetup" className="mt-3 block text-xs text-muted-foreground">
          Where your group meets if you get separated or have no signal
        </Label>
        <Select value={meetupId} onValueChange={setMeetup}>
          <SelectTrigger id="meetup" aria-label="Meetup point" className="mt-1.5">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MEETUP_IDS.map((id) => (
              <SelectItem key={id} value={id}>
                {placeName(id)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="ghost" size="sm" className="mt-1 w-full text-muted-foreground" onClick={() => goTo(trip.seatId ?? trip.gateId, { type: "place", id: meetupId })}>
          <Navigation /> Show on map
        </Button>
      </Surface>

      <Surface className="border-primary/40">
        <Heading>Take it offline and share</Heading>
        <p className="mb-2.5 text-xs text-muted-foreground">
          One readable file with show times, your passes, group, meetup point, leave-by and return times, both walking routes and the ticket guide. It opens without a network.
        </p>
        <div className="grid gap-2">
          <Button onClick={itinerary}>
            <Download /> Download offline itinerary
          </Button>
          <Button variant="secondary" onClick={share}>
            {shared?.startsWith("Copied") || shared === "Shared" ? <Check /> : <Share2 />} Share plan with my group
          </Button>
          {shared && <p role="status" data-testid="share-status" className="text-center text-xs text-muted-foreground">{shared}</p>}
          {shareText && <textarea readOnly rows={7} value={shareText} aria-label="Plan text" className="w-full rounded-md border bg-muted/60 p-2 text-xs" onFocus={(e) => e.currentTarget.select()} />}
          <Button variant="ghost" onClick={calendar}>
            <CalendarPlus /> Add show to calendar (.ics)
          </Button>
        </div>
      </Surface>

      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={resetDemo}>
        <RotateCcw /> Reset demo data
      </Button>
    </div>
  );
}
