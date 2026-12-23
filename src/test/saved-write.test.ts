import { beforeEach, describe, expect, it, vi } from "vitest";

const session = { access_token: "token-a", user: { id: "user-a" } };
const getSession = vi.fn(async () => ({ data: { session: session as typeof session | null } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession } } }));

const { writeSaved } = await import("@/platform/data");

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({ url, method: init.method, keepalive: init.keepalive, headers: init.headers as Record<string, string>, body: typeof init.body === "string" ? (JSON.parse(init.body) as unknown) : null }));

describe("saved-item writes", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://backend.example.test");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "publishable");
    fetchMock.mockReset();
    getSession.mockReset();
    getSession.mockResolvedValue({ data: { session } });
    vi.stubGlobal("fetch", fetchMock);
  });

  it("sends a save in one request that outlives a reload, for the signed-in person only", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ listing_id: "st-glow" }]), { status: 201 }));
    expect(await writeSaved("user-a", "st-glow", true, false)).toBe(true);
    const [c] = calls();
    expect(calls()).toHaveLength(1);
    expect(c?.method).toBe("POST");
    expect(c?.keepalive).toBe(true);
    expect(c?.url).toBe("https://backend.example.test/rest/v1/saved_items?on_conflict=user_id,listing_id&select=listing_id");
    expect(c?.headers["Authorization"]).toBe("Bearer token-a");
    expect(c?.headers["Prefer"]).toContain("resolution=ignore-duplicates");
    expect(c?.body).toEqual({ user_id: "user-a", listing_id: "st-glow", remind: false });
  });

  it("changes only the reminder of a row that already exists", async () => {
    fetchMock.mockResolvedValueOnce(new Response("[]", { status: 200 })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await writeSaved("user-a", "st-glow", true, true)).toBe(true);
    const second = calls()[1];
    expect(second?.method).toBe("PATCH");
    expect(second?.keepalive).toBe(true);
    expect(second?.url).toContain("user_id=eq.user-a&listing_id=eq.st-glow");
    expect(second?.body).toEqual({ remind: true });
  });

  it("removes with a request that outlives a reload", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await writeSaved("user-a", "st-glow", false, false)).toBe(true);
    expect(calls()[0]).toMatchObject({ method: "DELETE", keepalive: true });
  });

  it("reports a refused, failed or timed-out write as not saved", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 403 }));
    expect(await writeSaved("user-a", "st-glow", true, false)).toBe(false);
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await writeSaved("user-a", "st-glow", true, false)).toBe(false);
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    expect(await writeSaved("user-a", "st-glow", false, false)).toBe(false);
  });

  it("sends nothing when signed out or when the session belongs to someone else", async () => {
    getSession.mockResolvedValueOnce({ data: { session: null } });
    expect(await writeSaved("user-a", "st-glow", true, false)).toBe(false);
    expect(await writeSaved("user-b", "st-glow", true, false)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
