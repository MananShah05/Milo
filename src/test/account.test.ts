import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AccountData } from "@/account/data";
import type { Pass } from "@/sim/passes";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signOut: vi.fn(async () => ({ error: null })) } } }));
vi.mock("@/lib/account.functions", () => ({
  bookTickets: vi.fn(),
  listPassForReturn: vi.fn(),
  withdrawPassListing: vi.fn(),
  settlePass: vi.fn(),
}));
vi.mock("@/account/data", () => ({
  loadAccountData: vi.fn(),
  savePrefs: vi.fn(async () => undefined),
  saveDisplayName: vi.fn(async () => null),
}));

const { loadAccountData } = await import("@/account/data");
const { bookTickets } = await import("@/lib/account.functions");
const { useApp } = await import("@/store");

const KEY = "encore-atlas:v2";
const pass = (id: string): Pass => ({ id, bookingId: id.slice(0, -2), sectionId: "207", seat: "Row A · Seat 12", facePrice: 3496, status: "active" });
const account = (ids: string[]): AccountData => ({ displayName: "Asha", bookings: [], passes: ids.map(pass), events: [], prefs: null });
const A = { id: "user-a", email: "a@example.test" };
const B = { id: "user-b", email: "b@example.test" };
const settle = () => new Promise((r) => setTimeout(r, 0));
const passIds = () => useApp.getState().passes.map((p) => p.id);
const stored = () => localStorage.getItem(KEY) ?? "";

beforeEach(async () => {
  vi.mocked(loadAccountData).mockReset();
  vi.mocked(bookTickets).mockReset();
  useApp.getState().setUser(null);
  localStorage.setItem(KEY, JSON.stringify({ passes: [pass("EA-GUEST001-1")], meetupId: "MP2" }));
  useApp.setState({ ready: false });
  useApp.getState().init();
});

describe("accounts and guest data", () => {
  it("guests keep their device data but cannot make a new booking", async () => {
    expect(passIds()).toEqual(["EA-GUEST001-1"]);
    const r = await useApp.getState().book("207", 1);
    expect(r).toMatchObject({ ok: false, needsAuth: true });
    expect(bookTickets).not.toHaveBeenCalled();
  });

  it("signing in shows only the account's data and never claims or stores it on the device", async () => {
    vi.mocked(loadAccountData).mockResolvedValue(account(["EA-AAAAAAAA-1"]));
    useApp.getState().setUser(A);
    expect(passIds()).toEqual([]); // guest passes are hidden straight away
    await settle();
    expect(passIds()).toEqual(["EA-AAAAAAAA-1"]);
    expect(useApp.getState().meetupId).toBe("MP1"); // guest preferences are not copied in

    useApp.getState().setMeetup("MP3"); // triggers a save to the device
    expect(stored()).toContain("EA-GUEST001-1");
    expect(stored()).toContain("MP2");
    expect(stored()).not.toContain("EA-AAAAAAAA-1");
    expect(stored()).not.toContain("MP3");
  });

  it("signing out removes the account's data and restores the guest's", async () => {
    vi.mocked(loadAccountData).mockResolvedValue(account(["EA-AAAAAAAA-1"]));
    useApp.getState().setUser(A);
    await settle();
    await useApp.getState().signOut();
    const s = useApp.getState();
    expect(s.user).toBeNull();
    expect(passIds()).toEqual(["EA-GUEST001-1"]);
    expect(s.meetupId).toBe("MP2");
    expect(s.displayName).toBeNull();
    expect(JSON.stringify(s)).not.toContain("EA-AAAAAAAA-1");
  });

  it("switching accounts never shows the previous person's data, even when their answer arrives late", async () => {
    let finishA: (d: AccountData) => void = () => undefined;
    vi.mocked(loadAccountData).mockImplementation((id) =>
      id === A.id ? new Promise<AccountData>((r) => (finishA = r)) : Promise.resolve(account(["EA-BBBBBBBB-1"])),
    );
    useApp.getState().setUser(A);
    useApp.getState().setUser(B);
    await settle();
    finishA(account(["EA-AAAAAAAA-1"]));
    await settle();
    expect(passIds()).toEqual(["EA-BBBBBBBB-1"]);
  });

  it("refuses a sixth ticket before and after asking the server", async () => {
    vi.mocked(loadAccountData).mockResolvedValue(account(["EA-AAAAAAAA-1", "EA-AAAAAAAA-2", "EA-AAAAAAAA-3", "EA-AAAAAAAA-4"]));
    useApp.getState().setUser(A);
    await settle();
    const local = await useApp.getState().book("207", 2);
    expect(local.ok).toBe(false);
    expect(bookTickets).not.toHaveBeenCalled();

    // Another device used the last ticket: the server's refusal is what the buyer sees.
    vi.mocked(bookTickets).mockResolvedValue({ ok: false, code: "limit", used: 5 });
    const remote = await useApp.getState().book("207", 1);
    expect(remote).toMatchObject({ ok: false });
    expect(remote.ok ? "" : remote.error).toMatch(/5 tickets per account.*used 5/);
  });
});
