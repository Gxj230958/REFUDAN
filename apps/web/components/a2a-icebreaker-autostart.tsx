"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Auto-generates the multi-turn A2A ice-breaking dialogue the first time a
 * participant opens a session. Fires once on mount, shows a lightweight banner
 * while DeepSeek produces the turns, then refreshes the server component to
 * render the finished conversation.
 */
export function IcebreakerAutostart({
  sessionId,
  needsGeneration,
}: {
  sessionId: string;
  needsGeneration: boolean;
}) {
  const router = useRouter();
  const started = useRef(false);
  const [status, setStatus] = useState<"generating" | "error">("generating");

  useEffect(() => {
    if (!needsGeneration || started.current) return;
    started.current = true;

    void (async () => {
      try {
        const response = await fetch(`/api/a2a/sessions/${sessionId}/icebreaker`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        if (response.ok) {
          router.refresh();
        } else {
          setStatus("error");
        }
      } catch {
        setStatus("error");
      }
    })();
  }, [needsGeneration, sessionId, router]);

  if (!needsGeneration) return null;

  return (
    <div className="flex items-center gap-3 rounded-[var(--radius)] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
      {status === "error" ? (
        "破冰对话生成失败，请刷新页面重试。"
      ) : (
        <>
          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
          双方 Agent 正在展开多轮破冰对话，请稍候…
        </>
      )}
    </div>
  );
}
