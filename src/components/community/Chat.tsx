// A plan's group chat or a 1:1 chat with a friend. Messages come from the server and refresh on a timer;
// nothing is invented, so an empty chat says so.
import { SendHorizontal } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { call, useCommunity, useLoad } from "@/community/api";
import { LIMITS } from "@/community/shared";
import { ReportButton, at } from "@/components/community/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const TIME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

/** How much of the bottom of the screen the on-screen keyboard covers. */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

export function Chat({ plan, dm }: { plan: string | null; dm: string | null }) {
  const { data, error, loading, reload } = useLoad("messages", { plan, dm }, `${plan}|${dm}`, 5000);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const inset = useKeyboardInset();
  const count = data?.messages.length ?? 0;
  const lastId = data?.messages[count - 1]?.id ?? 0;
  // Follow the newest message only when that is what the person is looking at: a 1:1 chat as it opens, a
  // message they just sent, the keyboard opening, or when they are already at the end of the chat. A plan's
  // chat sits below its details and tools, so a new message must not pull the page away from those.
  const opened = useRef(false);
  const sent = useRef(false);
  useLayoutEffect(() => {
    const el = end.current;
    if (!lastId || !el) return;
    const atEnd = el.getBoundingClientRect().top < window.innerHeight + 160;
    if ((!opened.current && dm !== null) || sent.current || inset > 0 || atEnd) el.scrollIntoView({ block: "end" });
    opened.current = true;
    sent.current = false;
  }, [lastId, inset, dm]);
  useEffect(() => {
    if (data) void useCommunity.getState().refresh();
  }, [lastId, data !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    const r = await call("send", { plan, dm, body });
    setBusy(false);
    if (!r.ok) return setProblem(r.error);
    setProblem(null);
    setText("");
    sent.current = true;
    await reload();
  };

  if (loading) return <p className="py-6 text-center text-sm text-muted-foreground">Loading messages…</p>;
  if (!data) return <p role="alert" className="py-6 text-center text-sm font-semibold text-warning">{error ?? "This chat isn't available."}</p>;
  return (
    <section data-testid="chat" aria-label={`Chat: ${data.title}`}>
      <ol className="grid gap-2 pb-24 lg:pb-3" aria-live="polite">
        {count === 0 && <li className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">No messages yet. {data.canSend ? "Say hello to get things started." : ""}</li>}
        {data.messages.map((m) => (
          <li key={m.id} className={cn("grid max-w-[85%] gap-0.5", m.mine ? "justify-self-end" : "justify-self-start")}>
            {!m.mine && <span className="text-[11px] font-semibold text-muted-foreground">{at(m.from)}</span>}
            <button type="button" disabled={m.mine} aria-label={m.mine ? undefined : `Message from ${at(m.from)}: ${m.body}. Show options`} onClick={() => setPicked(picked === m.id ? null : m.id)}
              className={cn("rounded-2xl px-3.5 py-2 text-left text-[15px] leading-snug [overflow-wrap:anywhere] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", m.mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted")}>
              {m.body}
            </button>
            <span className={cn("text-[11px] text-muted-foreground", m.mine && "text-right")}>{TIME.format(m.at)}</span>
            {picked === m.id && !m.mine && <ReportButton target={{ messageId: m.id }} label="Report this message" className="justify-self-start" />}
          </li>
        ))}
        <div ref={end} className="h-px scroll-mb-40" />
      </ol>
      <div data-testid="chat-bar" className="fixed inset-x-0 z-20 border-t bg-card px-3 py-2 lg:sticky lg:bottom-0 lg:rounded-xl lg:border" style={{ bottom: inset > 0 ? inset : undefined }} data-keyboard={inset > 0 ? "open" : "closed"}>
        {data.canSend ? (
          <form className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <Input data-testid="chat-input" aria-label="Message" value={text} onChange={(e) => { setText(e.target.value.slice(0, LIMITS.messageLength)); setProblem(null); }} placeholder="Write a message" autoComplete="off" enterKeyHint="send" className="h-11 text-base" />
            <Button type="submit" aria-label="Send message" className="size-11 p-0" disabled={busy || !text.trim()}><SendHorizontal className="size-5" aria-hidden /></Button>
          </form>
        ) : (
          <p className="py-2 text-center text-sm text-muted-foreground">{data.note ?? "You can't write here."}</p>
        )}
        {problem && <p role="alert" className="mx-auto mt-1 max-w-3xl text-xs font-semibold text-warning">{problem}</p>}
      </div>
    </section>
  );
}
