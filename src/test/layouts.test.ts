import { describe, expect, it } from "vitest";

import { LISTINGS, SEAT_ROWS, type EventListing } from "@/catalog/data";
import { AISLE_AFTER } from "@/catalog/together";
import { SPOT_LABEL, cinemaLayout, eventLayout, hasVenueView, nearestSpot, routeBetween, type SpotKind } from "@/venue/layouts";

const events = LISTINGS.filter((l): l is EventListing => l.kind === "event");
const KINDS = Object.keys(SPOT_LABEL) as SpotKind[];

describe("venue layouts", () => {
  it("gives every physical event its own layout and never the flagship concert's", () => {
    for (const e of events) {
      const layout = eventLayout(e);
      if (e.concert) expect(layout).toBeNull();
      else {
        expect(layout).not.toBeNull();
        expect(hasVenueView(e)).toBe(true);
      }
    }
    expect(eventLayout(events.find((e) => e.id === "ev-coastal-t20")!)?.kind).toBe("stadium");
    expect(eventLayout(events.find((e) => e.id === "ev-tanvi-rao")!)?.kind).toBe("auditorium");
    expect(eventLayout(events.find((e) => e.id === "ev-indie-tide")!)?.kind).toBe("grounds");
    expect(eventLayout(events.find((e) => e.id === "ev-kayak")!)?.kind).toBe("site");
    expect(LISTINGS.filter((l) => l.kind === "dining" || l.kind === "store" || l.kind === "stream").some(hasVenueView)).toBe(false);
  });

  it("maps ticket types to zones where the venue has seating areas", () => {
    for (const e of events.filter((x) => !x.concert && typeof x.hall === "number")) {
      const layout = eventLayout(e)!;
      expect(layout.zonesAreTiers).toBe(true);
      expect(layout.zones.map((z) => z.id).sort()).toEqual(e.tiers.map((t) => t.id).sort());
      for (const t of e.tiers) expect(layout.zones.find((z) => z.id === t.id)?.soldOut).toBe(t.soldOut === true);
    }
    const cinema = cinemaLayout({ classic: 190, prime: 270, recliner: 480 });
    expect(cinema.seats).toHaveLength(96);
    expect(cinema.zones.map((z) => z.id)).toEqual(["classic", "prime", "recliner"]);
  });

  it("connects every gate to every zone, and every zone to each kind of amenity and an exit", () => {
    const layouts = [cinemaLayout(null), ...events.flatMap((e) => eventLayout(e) ?? [])];
    for (const layout of layouts) {
      const gates = layout.spots.filter((s) => s.kind === "gate");
      expect(gates.length).toBeGreaterThan(0);
      for (const zone of layout.zones) {
        for (const g of gates) {
          const r = routeBetween(layout, g.node, zone.node);
          expect(r, `${layout.title}: ${g.name} → ${zone.name}`).not.toBeNull();
          expect(r!.metres).toBeGreaterThan(0);
          expect(r!.steps[0]).toContain(g.name);
          expect(r!.steps.at(-1)).toContain(zone.name);
        }
        for (const kind of KINDS) expect(nearestSpot(layout, zone.node, kind), `${layout.title}: ${zone.name} → ${kind}`).not.toBeNull();
      }
    }
  });

  it("picks the nearer of two places of the same kind", () => {
    const layout = eventLayout(events.find((e) => e.id === "ev-coastal-t20")!)!;
    const zone = layout.zones[0]!;
    const best = nearestSpot(layout, zone.node, "washroom")!;
    for (const s of layout.spots.filter((x) => x.kind === "washroom")) expect(best.route.metres).toBeLessThanOrEqual(routeBetween(layout, zone.node, s.node)!.metres);
  });

  it("puts the cinema's centre aisle where the seat picker has it", () => {
    const hall = cinemaLayout(null);
    const aisle = hall.aisles[0]!;
    expect(hall.aisles).toHaveLength(1);
    expect(aisle.steps).toHaveLength(SEAT_ROWS.length);
    const x = (id: string) => hall.seats.find((s) => s.id === id)!.x;
    for (const row of SEAT_ROWS) {
      const left = x(`${row}${AISLE_AFTER}`);
      const right = x(`${row}${AISLE_AFTER + 1}`);
      const usual = x(`${row}2`) - x(`${row}1`);
      // The aisle is the only wider gap in the row, and the walkway fits between the two seats beside it.
      expect(right - left).toBeGreaterThan(usual + 1.5);
      expect(aisle.x - aisle.w / 2).toBeGreaterThanOrEqual(left);
      expect(aisle.x + aisle.w / 2).toBeLessThanOrEqual(right);
      for (let n = 1; n < 12; n++) if (n !== AISLE_AFTER) expect(x(`${row}${n + 1}`) - x(`${row}${n}`)).toBeCloseTo(usual, 5);
    }
    // Every seat in a row is on the same side of the aisle as in the picker.
    for (const s of hall.seats) expect(s.x < aisle.x).toBe(Number(s.id.slice(1)) <= AISLE_AFTER);
    // Other venues have no seat-level aisle to draw.
    for (const e of events) expect(eventLayout(e)?.aisles ?? []).toHaveLength(0);
  });
});
