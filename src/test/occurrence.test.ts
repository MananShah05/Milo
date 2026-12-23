import { describe, expect, it } from "vitest";

import { CONCERT_ID, LISTINGS, LISTING_BY_ID, cinemasIn, dayKey, showsFor, type Movie } from "@/catalog/data";
import { soloSlot, soloSlotOpen, soloTimes, soloVenues } from "@/catalog/occurrence";
import { partyFrom, partySearch } from "@/community/party";
import type { PlanDetail } from "@/community/shared";

const NOW = Date.parse("2026-12-23T04:30:00Z"); // 10:00 IST
const film = LISTINGS.find((l): l is Movie => l.kind === "movie" && l.status === "now" && l.cities.includes("mumbai"))!;
const tomorrow = dayKey(NOW, 1);

describe("Going solo scope", () => {
  it("is one cinema and one showtime for a film", () => {
    const venues = soloVenues(film, "mumbai");
    expect(venues.map((v) => v.id)).toEqual(cinemasIn("mumbai").map((c) => c.id));
    for (const v of venues) {
      const times = showsFor(film, v.id, tomorrow).map((s) => s.time);
      expect(soloTimes(film, v.id, tomorrow)).toEqual(times);
      for (const t of times) expect(soloSlotOpen(film, tomorrow, soloSlot(v.id, t), NOW)).toBe(true);
    }
    expect(soloSlotOpen(film, tomorrow, "", NOW)).toBe(false);
    expect(soloSlotOpen(film, tomorrow, "mumbai-c1", NOW)).toBe(false);
    expect(soloSlotOpen(film, tomorrow, "mumbai-c9@19:50", NOW)).toBe(false);
    expect(soloSlotOpen(film, tomorrow, "mumbai-c1@03:00", NOW)).toBe(false);
  });

  it("refuses a showtime that has already started", () => {
    const today = dayKey(NOW);
    const early = cinemasIn("mumbai").find((c) => showsFor(film, c.id, today).some((s) => s.time === "10:15"));
    if (early) {
      expect(soloSlotOpen(film, today, soloSlot(early.id, "10:15"), NOW)).toBe(true);
      expect(soloSlotOpen(film, today, soloSlot(early.id, "10:15"), NOW + 3_600_000)).toBe(false);
    }
  });

  it("keeps cities and entry slots apart for events and dining, and offers nothing for stores or streaming", () => {
    const comedy = LISTING_BY_ID["ev-tanvi-rao"]!;
    expect(soloVenues(comedy, "mumbai")).toHaveLength(1);
    expect(soloVenues(comedy, "kolkata")).toHaveLength(0);
    const day = dayKey(NOW, 2);
    expect(soloSlotOpen(comedy, day, "mumbai@20:00", NOW)).toBe(true);
    expect(soloSlotOpen(comedy, day, "kolkata@20:00", NOW)).toBe(false);
    expect(soloSlotOpen(comedy, day, "mumbai@21:00", NOW)).toBe(false);
    const kayak = LISTING_BY_ID["ev-kayak"]!;
    expect(soloTimes(kayak, kayak.cities[0]!, day).length).toBeGreaterThan(1);
    for (const l of LISTINGS.filter((x) => x.kind === "store" || x.kind === "stream")) expect(soloVenues(l, l.cities[0]!)).toHaveLength(0);
  });
});

describe("Sit together group", () => {
  const plan = { id: "11111111-1111-4111-8111-111111111111", title: "Arena night", listingId: CONCERT_ID, mine: "accepted", host: "asha_m", members: ["dev_p", "ravi_t"] } as unknown as PlanDetail;
  it("reads only well-formed group fields from an address", () => {
    expect(partySearch({ plan: plan.id, party: "3", who: "asha_m,dev_p" })).toEqual({ plan: plan.id, party: 3, who: "asha_m,dev_p" });
    expect(partySearch({ plan: "x", party: 9, who: "<b>" })).toEqual({});
    expect(partySearch({ party: 1 })).toEqual({});
    expect(partySearch({ party: 6 })).toEqual({});
  });
  it("counts only for the plan's own listing, its host or accepted members, and 2 to 5 people", () => {
    expect(partyFrom(plan, CONCERT_ID, { party: 3, who: "asha_m,dev_p,stranger" })).toMatchObject({ n: 3, who: ["asha_m", "dev_p"], title: "Arena night" });
    expect(partyFrom(plan, "ev-tanvi-rao", { party: 3 })).toBeNull();
    expect(partyFrom({ ...plan, mine: "requested" } as unknown as PlanDetail, CONCERT_ID, { party: 3 })).toBeNull();
    expect(partyFrom({ ...plan, mine: null } as PlanDetail, CONCERT_ID, { party: 3 })).toBeNull();
    for (const n of [1, 6, 9, 2.5, "x"]) expect(partyFrom(plan, CONCERT_ID, { party: n })).toBeNull();
    expect(partyFrom(null, CONCERT_ID, { party: 3 })).toBeNull();
  });
});
