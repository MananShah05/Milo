// Finding seats for a group in the demo cinema hall. Each row has a centre aisle after seat 6,
// so "together" means side by side in one row on one side of that aisle.
import { SEATS_PER_ROW, SEAT_ROWS, seatClass, type SeatClass } from "@/catalog/data";

export const AISLE_AFTER = 6;
export interface SeatOption {
  seats: string[];
  cls: SeatClass;
  /** together: one unbroken run. aisle: same row, split by the aisle. rows: two rows, one behind the other. */
  kind: "together" | "aisle" | "rows";
}
const free = (taken: ReadonlySet<string>, row: string, n: number) => !taken.has(`${row}${n}`);
/** Unbroken runs of free seats in a row, never crossing the aisle. */
function runs(taken: ReadonlySet<string>, row: string): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  for (let n = 1; n <= SEATS_PER_ROW; n++) {
    if (free(taken, row, n)) cur.push(n);
    if (!free(taken, row, n) || n === AISLE_AFTER || n === SEATS_PER_ROW) {
      if (cur.length) out.push(cur);
      cur = [];
    }
  }
  return out;
}
const CENTRE = (SEATS_PER_ROW + 1) / 2;
const rowRank = (row: string) => Math.abs(SEAT_ROWS.indexOf(row) - (SEAT_ROWS.length - 1) * 0.6);
/** The window of `n` seats in a run that sits closest to the middle of the hall. */
function bestWindow(run: number[], n: number): { seats: number[]; off: number } | null {
  let best: { seats: number[]; off: number } | null = null;
  for (let i = 0; i + n <= run.length; i++) {
    const seats = run.slice(i, i + n);
    const off = Math.abs(seats.reduce((a, b) => a + b, 0) / n - CENTRE);
    if (!best || off < best.off) best = { seats, off };
  }
  return best;
}

/** Up to one best block per seat class where `n` people sit side by side in one row without crossing the aisle. */
export function seatsTogether(taken: ReadonlySet<string>, n: number): SeatOption[] {
  if (n < 1 || n > AISLE_AFTER) return [];
  const best = new Map<SeatClass, { seats: string[]; score: number }>();
  for (const row of SEAT_ROWS) {
    for (const run of runs(taken, row)) {
      const w = bestWindow(run, n);
      if (!w) continue;
      const score = w.off + rowRank(row) * 0.5;
      const cls = seatClass(row);
      const cur = best.get(cls);
      if (!cur || score < cur.score) best.set(cls, { seats: w.seats.map((s) => `${row}${s}`), score });
    }
  }
  return [...best].map(([cls, b]): SeatOption => ({ cls, seats: b.seats, kind: "together" }));
}

/** When nobody can sit in one unbroken run: the same row either side of the aisle, or two rows one behind the other. */
export function seatsNearby(taken: ReadonlySet<string>, n: number): SeatOption[] {
  const out: SeatOption[] = [];
  for (const row of SEAT_ROWS) {
    const left: number[] = [];
    for (let s = AISLE_AFTER; s >= 1 && free(taken, row, s); s--) left.unshift(s);
    const right: number[] = [];
    for (let s = AISLE_AFTER + 1; s <= SEATS_PER_ROW && free(taken, row, s); s++) right.push(s);
    if (left.length > 0 && right.length > 0 && left.length + right.length >= n) {
      const l = Math.min(left.length, Math.ceil(n / 2), n - 1);
      const r = n - l;
      if (r <= right.length) out.push({ cls: seatClass(row), kind: "aisle", seats: [...left.slice(left.length - l), ...right.slice(0, r)].map((s) => `${row}${s}`) });
      else if (n - right.length <= left.length) out.push({ cls: seatClass(row), kind: "aisle", seats: [...left.slice(left.length - (n - right.length)), ...right].map((s) => `${row}${s}`) });
    }
  }
  const front = Math.ceil(n / 2);
  for (let i = 0; i + 1 < SEAT_ROWS.length; i++) {
    const a = SEAT_ROWS[i];
    const b = SEAT_ROWS[i + 1];
    if (!a || !b || seatClass(a) !== seatClass(b)) continue;
    for (const run of runs(taken, a)) {
      const w = bestWindow(run, front);
      if (!w) continue;
      const behind = w.seats.filter((s) => free(taken, b, s)).slice(0, n - front);
      const first = behind[0];
      const contiguous = behind.length === n - front && first !== undefined && behind.every((s, k) => s === first + k);
      if (contiguous) {
        out.push({ cls: seatClass(a), kind: "rows", seats: [...w.seats.map((s) => `${a}${s}`), ...behind.map((s) => `${b}${s}`)] });
        break;
      }
    }
  }
  const seen = new Set<string>();
  return out.sort((x, y) => (x.kind === y.kind ? rowRank(x.seats[0]?.charAt(0) ?? "A") - rowRank(y.seats[0]?.charAt(0) ?? "A") : x.kind === "aisle" ? -1 : 1))
    .filter((o) => { const k = `${o.kind}${o.cls}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
}
