// The shared trip plan: booking → section and gate → walks → leave-by and return times.
import { useMemo } from "react";

import {
  LOT_CLOSE_MIN,
  MODE_BY_ID,
  planOutbound,
  planReturn,
  type Outbound,
  type Return,
  type TripInput,
} from "@/sim/journey";
import { LOT_BY_ID, minutesToClock } from "@/sim/travel";
import { useApp, useMySeat } from "@/store";
import { findRoute, placeName, walkMinutes, type RouteResult } from "@/venue/graph";
import { SECTION_BY_ID } from "@/venue/model";

/** Clock time in IST; times past midnight are marked as the next day. */
export const clockIST = (min: number) => `${minutesToClock(min)}${min >= 1440 ? " (Sun)" : ""}`;

function walk(from: string, to: string, stepFree: boolean): { route: RouteResult; minutes: number; stepFreeOk: boolean } {
  let route = findRoute(from, to, stepFree);
  let stepFreeOk = true;
  if (!route.ok && stepFree) {
    route = findRoute(from, to, false);
    stepFreeOk = false;
  }
  return { route, minutes: route.ok ? walkMinutes(route.seconds) : 0, stepFreeOk };
}

export interface Trip {
  input: TripInput;
  dropId: string;
  dropName: string;
  seatId: string | null;
  seatName: string;
  gateId: string;
  gateName: string;
  out: Outbound;
  back: Return;
  arrival: RouteResult;
  exit: RouteResult;
  stepFreeOk: boolean;
}

export function computeTrip(input: TripInput, travelId: string | null, seatId: string | null, stepFree: boolean): Trip {
  const mode = MODE_BY_ID[input.mode];
  const dropId = mode.poi ?? travelId ?? (input.mode === "car" ? "P2" : "B1");
  const seat = seatId ? SECTION_BY_ID[seatId] : undefined;
  const gateId = seat?.gate ?? "G1";
  const names = {
    drop: placeName(dropId),
    gate: placeName(gateId).split(" · ")[0] ?? "Gate 1",
    seat: seat?.name ?? "the arena (no seat booked yet)",
  };
  const toGate = walk(dropId, gateId, stepFree);
  const toSeat = seat ? walk(gateId, seat.id, stepFree) : null;
  const exit = walk(seat?.id ?? gateId, dropId, stepFree);
  const arrival = seat ? walk(dropId, seat.id, stepFree) : toGate;
  const lot = LOT_BY_ID[dropId];
  return {
    input,
    dropId,
    dropName: names.drop,
    seatId: seat?.id ?? null,
    seatName: names.seat,
    gateId,
    gateName: names.gate,
    out: planOutbound(input, { toGateMin: toGate.minutes, gateToSeatMin: toSeat?.minutes ?? 0 }, names),
    back: planReturn(input, { seatToDropMin: exit.minutes }, names, lot ? LOT_CLOSE_MIN[lot.type] : null, clockIST),
    arrival: arrival.route,
    exit: exit.route,
    stepFreeOk: toGate.stepFreeOk && (toSeat?.stepFreeOk ?? true) && exit.stepFreeOk,
  };
}

export function useTrip(): Trip {
  const input = useApp((s) => s.trip);
  const travelId = useApp((s) => s.travelId);
  const stepFree = useApp((s) => s.stepFree);
  const seatId = useMySeat();
  return useMemo(() => computeTrip(input, travelId, seatId, stepFree), [input, travelId, seatId, stepFree]);
}

/** Home time for display; a plan that misses its last departure or lot closing has none. */
export const homeLabel = (t: Trip) =>
  t.back.warnings.some((w) => w.level === "missed") ? "Not possible this way" : `${clockIST(t.back.home)} IST`;
