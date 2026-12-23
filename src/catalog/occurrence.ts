// The exact occurrence of a listing that "Going solo" is scoped to: one venue and one start time on a date.
// A film has several cinemas and showtimes a day, an activity several entry slots, a restaurant several
// table times, and most listings run in more than one city, so a date alone would mix people who are
// going to different places or sittings. The page and the server both use these rules.
import { CITY_BY_ID, cinemasIn, clock, placeOf, showsFor, startOf, type CityId, type Listing } from "./data";

export interface SoloVenue {
  id: string;
  name: string;
}
const ARENA = "arena";
/** Venues for a listing in a city: the cinemas showing a film, otherwise the listing's one place there. */
export function soloVenues(l: Listing, city: CityId): SoloVenue[] {
  if (l.kind === "stream" || l.kind === "store" || !l.cities.includes(city)) return [];
  if (l.kind === "movie") return cinemasIn(city).map((c) => ({ id: c.id, name: `${c.name}, ${c.area}` }));
  if (l.kind === "event" && l.concert) return [{ id: ARENA, name: placeOf(l, city).name }];
  const p = placeOf(l, city);
  return [{ id: city, name: `${p.name}, ${CITY_BY_ID[city].name}` }];
}
/** Start times (HH:MM) at a venue on a date. */
export function soloTimes(l: Listing, venueId: string, date: string): string[] {
  if (l.kind === "movie") return showsFor(l, venueId, date).map((s) => s.time);
  if (l.kind === "event") return l.slots ?? [l.time];
  if (l.kind === "dining") return l.slots;
  return [];
}
export const soloSlot = (venueId: string, time: string) => `${venueId}@${time}`;
export const soloSlotLabel = (venueName: string, time: string) => `${clock(time)} at ${venueName}`;

/** True when the slot names a real venue and start time of this listing on this date that hasn't started. */
export function soloSlotOpen(l: Listing, date: string, slot: string, now: number): boolean {
  const at = slot.lastIndexOf("@");
  if (at < 1) return false;
  const venue = slot.slice(0, at);
  const time = slot.slice(at + 1);
  if (!/^\d{2}:\d{2}$/.test(time)) return false;
  const known = l.cities.some((c) => soloVenues(l, c).some((v) => v.id === venue));
  return known && soloTimes(l, venue, date).includes(time) && startOf(date, time) > now;
}
