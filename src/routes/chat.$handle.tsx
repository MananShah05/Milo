import { createFileRoute } from "@tanstack/react-router";

import { Chat } from "@/components/community/Chat";
import { BackToPlans, ReportButton } from "@/components/community/bits";
import { Shell } from "@/components/platform/Shell";
import { Button } from "@/components/ui/button";
import { useApp } from "@/store";

export const Route = createFileRoute("/chat/$handle")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Chat with a friend | Milo (demo)" },
      { name: "description", content: "A private 1:1 chat between friends on Milo Plans." },
      { property: "og:title", content: "Chat with a friend | Milo (demo)" },
      { property: "og:description", content: "A private 1:1 chat between friends on Milo Plans." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChatPage,
});

function ChatPage() {
  const { handle } = Route.useParams();
  const user = useApp((s) => s.user);
  const openAccount = useApp((s) => s.setAuthOpen);
  const clean = /^[a-z0-9_]{3,20}$/.test(handle) ? handle : null;
  return (
    <Shell>
      <BackToPlans />
      <div className="mx-auto max-w-3xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h1 className="min-w-0 truncate font-display text-xl font-bold">@{handle}</h1>
          {clean && user && <ReportButton target={{ handle: clean }} />}
        </div>
        {!user ? <Button className="min-h-11" onClick={() => openAccount(true, "Sign in to chat with friends.")}>Sign in to chat</Button> : clean ? <Chat plan={null} dm={clean} /> : <p className="text-sm text-muted-foreground">That handle isn't valid.</p>}
      </div>
    </Shell>
  );
}
