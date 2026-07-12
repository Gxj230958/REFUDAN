"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBanner } from "@/components/ui/feedback";

const selectClassName =
  "h-10 rounded-[var(--radius)] border border-border bg-background px-3 text-sm shadow-sm outline-none transition-all duration-150 hover:border-ring/40 focus:border-ring focus:ring-2 focus:ring-ring/25";

export function AdvanceSessionForm({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  async function advance() {
    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch(`/api/a2a/sessions/${sessionId}/advance`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (response.ok) {
        router.refresh();
        return;
      }

      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setMessage(data.error || "推进下一轮 A2A 失败，请稍后重试。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <Button loading={submitting} onClick={() => void advance()} type="button" variant="outline">
        推进下一轮协商
      </Button>
      {message ? <div className="mt-3"><StatusBanner tone="warning">{message}</StatusBanner></div> : null}
    </div>
  );
}

export function RatingForm({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"success" | "warning">("success");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch("/api/ratings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId,
          score: Number(formData.get("score") || 5),
          note: String(formData.get("note") || ""),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.ok) {
        setTone("success");
        setMessage("评分已提交，学长评分与积分结算已回流。");
        router.refresh();
      } else {
        setTone("warning");
        setMessage(data.error || "评分提交失败，请稍后重试。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid gap-2">
          <Label htmlFor="score">会话评分</Label>
          <select className={selectClassName} defaultValue="5" id="score" name="score">
            <option value="5">5 分</option>
            <option value="4">4 分</option>
            <option value="3">3 分</option>
            <option value="2">2 分</option>
            <option value="1">1 分</option>
          </select>
        </label>
      </div>
      <label className="grid gap-2">
        <Label htmlFor="note">补充反馈</Label>
        <Textarea
          defaultValue="这次 A2A 对话给出了比较具体的行动建议，后续真人沟通值得继续推进。"
          id="note"
          name="note"
        />
      </label>
      <div className="button-row">
        <Button loading={submitting} type="submit" variant="secondary">
          提交评分
        </Button>
      </div>
      {message ? <StatusBanner tone={tone === "warning" ? "warning" : "success"}>{message}</StatusBanner> : null}
    </form>
  );
}

export function HandoffResponseForm({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState<"approved" | "rejected" | null>(null);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"success" | "warning">("success");
  const [responseNote, setResponseNote] = useState("");

  async function respond(status: "approved" | "rejected") {
    setSubmitting(status);
    setMessage("");

    try {
      const response = await fetch(`/api/handoff-requests/${requestId}/respond`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status, responseNote }),
      });

      if (response.ok) {
        router.refresh();
        return;
      }

      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setTone("warning");
      setMessage(data.error || "处理真人沟通请求失败，请稍后重试。");
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor={`response-note-${requestId}`}>回复给学弟的话</Label>
        <Textarea
          id={`response-note-${requestId}`}
          onChange={(event) => setResponseNote(event.target.value)}
          placeholder="可以说明你愿意开放的联系方式、沟通边界，或者礼貌解释为什么暂不接受。"
          value={responseNote}
        />
      </div>
      <div className="button-row">
        <Button disabled={submitting !== null} loading={submitting === "approved"} onClick={() => void respond("approved")} type="button">
          <Check className="h-4 w-4" />
          批准真人引荐
        </Button>
        <Button
          disabled={submitting !== null}
          loading={submitting === "rejected"}
          onClick={() => void respond("rejected")}
          type="button"
          variant="ghost"
        >
          <X className="h-4 w-4" />
          暂不接受
        </Button>
      </div>
      {message ? <StatusBanner tone={tone === "warning" ? "warning" : "success"}>{message}</StatusBanner> : null}
    </div>
  );
}

export function HandoffRequestForm({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"success" | "warning">("success");

  async function submit() {
    setSubmitting(true);
    try {
      const response = await fetch("/api/handoff-requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId,
          note,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as { status?: string; error?: string };
      if (response.ok) {
        setTone("success");
        setMessage(`引荐请求已发送，当前状态：${data.status ?? "pending"}。`);
        router.refresh();
      } else {
        setTone("warning");
        setMessage(data.error || "发送真人引荐请求失败，请稍后重试。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor={`handoff-note-${sessionId}`}>给学长的补充说明</Label>
        <Textarea
          id={`handoff-note-${sessionId}`}
          onChange={(event) => setNote(event.target.value)}
          placeholder="说明你还希望继续深入讨论什么，以及为什么真人沟通比当前 A2A 总结更有帮助。"
          value={note}
        />
      </div>
      <div className="button-row">
        <Button loading={submitting} onClick={() => void submit()} type="button">
          发送真人引荐请求
        </Button>
      </div>
      {message ? <StatusBanner tone={tone === "warning" ? "warning" : "success"}>{message}</StatusBanner> : null}
    </div>
  );
}
