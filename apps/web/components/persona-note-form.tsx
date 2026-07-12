"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StatusBanner } from "@/components/ui/feedback";
import { cn } from "@/lib/utils";

const MAX = 200;

export function PersonaNoteForm({ initialValue }: { initialValue?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialValue ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"success" | "warning">("success");

  const remaining = MAX - value.length;
  const nearLimit = remaining <= 20;

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/agent-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selfDescription: value.slice(0, MAX) }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.ok) {
        setTone("success");
        setMessage("已保存。下次生成 Agent 时会参考这段描述。");
        router.refresh();
      } else {
        setTone("warning");
        setMessage(data.error || "保存失败，请稍后重试。");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <Textarea
        maxLength={MAX}
        onChange={(event) => {
          setValue(event.target.value);
          if (message) setMessage("");
        }}
        placeholder="用一两句话补充你希望 Agent 体现的风格、重点或身份（0-200 字），会作为生成参考。"
        rows={4}
        value={value}
      />
      <div className="flex items-center justify-between">
        <span
          className={cn(
            "text-xs tabular-nums transition-colors",
            nearLimit ? "font-medium text-amber-600 dark:text-amber-400" : "text-muted-foreground",
          )}
        >
          {value.length}/{MAX}
          {nearLimit ? `（还剩 ${remaining} 字）` : ""}
        </span>
        <Button loading={saving} onClick={() => void save()} type="button">
          保存自述
        </Button>
      </div>
      {message ? <StatusBanner tone={tone === "warning" ? "warning" : "success"}>{message}</StatusBanner> : null}
    </div>
  );
}
