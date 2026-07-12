"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ParticleButton } from "@/components/ui/particle-button";
import { ConfirmInline } from "@/components/ui/confirm-inline";
import { cn } from "@/lib/utils";

export interface ChatContact {
  id: string;
  seniorName: string;
  query: string;
  statusLabel: string;
  updatedAt: string;
  active: boolean;
}

export interface ChatTopic {
  query: string;
  firstSessionId: string;
  count: number;
  active: boolean;
}

export interface ChatBubble {
  id: string;
  actor: "junior_agent" | "senior_agent" | "protocol" | "junior_user";
  content: string;
  citations: string[];
  createdAt: string;
  sender?: "agent" | "human";
}

function actorMeta(actor: ChatBubble["actor"]) {
  switch (actor) {
    case "junior_user":
      return { label: "我", side: "right" as const, kind: "human" as const };
    case "junior_agent":
      return { label: "我的 Agent", side: "right" as const, kind: "agent" as const };
    case "senior_agent":
      return { label: "学长 Agent", side: "left" as const, kind: "agent" as const };
    default:
      return { label: "协议层", side: "center" as const, kind: "system" as const };
  }
}

function formatTime(value: string) {
  return value ? value.slice(5, 16).replace("T", " ") : "";
}

export function A2AChat({
  contacts,
  topics,
  bubbles,
  activeId,
  seniorName,
  canSend,
  canDeleteContacts,
  icebreaker,
  detailsSummaryLabel,
  children,
}: {
  contacts: ChatContact[];
  topics?: ChatTopic[];
  bubbles: ChatBubble[];
  activeId: string;
  seniorName: string;
  canSend: boolean;
  canDeleteContacts?: boolean;
  icebreaker?: { round: number; max: number; canControl: boolean };
  detailsSummaryLabel?: string;
  children?: ReactNode;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [bubbles.length, reduce]);

  async function advanceRound() {
    if (advancing || sending) return;
    setAdvancing(true);
    setError("");
    try {
      const response = await fetch(`/api/a2a/sessions/${activeId}/icebreaker`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (response.ok) {
        router.refresh();
      } else {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "推进对话失败，请稍后重试。");
      }
    } catch {
      setError("网络异常，推进对话失败。");
    } finally {
      setAdvancing(false);
    }
  }

  async function deleteContact(id: string, isActive: boolean) {
    if (deletingId) return;

    setDeletingId(id);
    setError("");
    try {
      const response = await fetch(`/api/a2a/sessions/${id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });
      if (response.ok) {
        // Deleting the open conversation: leave the detail page (the list route
        // redirects to the next session, or shows the empty state if none remain).
        if (isActive) {
          router.push("/workspace/a2a");
        } else {
          router.refresh();
        }
      } else {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "删除失败，请稍后重试。");
      }
    } catch {
      setError("网络异常，删除失败。");
    } finally {
      setDeletingId(null);
    }
  }

  async function send() {
    const content = draft.trim();
    if (!content || sending) return;

    setSending(true);
    setError("");
    try {
      const response = await fetch(`/api/a2a/sessions/${activeId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (response.ok) {
        setDraft("");
        router.refresh();
      } else {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "发送失败，请稍后重试。");
      }
    } catch {
      setError("网络异常，发送失败。");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send();
  }

  return (
    <div className={`grid gap-4 ${topics ? "lg:grid-cols-[220px_240px_1fr]" : "md:grid-cols-[280px_1fr]"}`}>
      {/* 左栏：话题（按发起的问题分组，仅学弟三栏时显示） */}
      {topics ? (
        <aside className="rounded-[var(--radius)] border border-border bg-card">
          <div className="border-b border-border px-4 py-3 text-sm font-medium">话题</div>
          <div className="max-h-[70vh] overflow-y-auto">
            {topics.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">还没有话题。</p>
            ) : (
              topics.map((topic) => (
                <Link
                  className={`block border-b border-border px-4 py-3 transition-colors hover:bg-accent ${
                    topic.active ? "bg-accent" : ""
                  }`}
                  href={`/workspace/a2a/${topic.firstSessionId}`}
                  key={topic.firstSessionId}
                >
                  <p className="line-clamp-2 text-sm">{topic.query}</p>
                  <span className="mt-1 block text-xs text-muted-foreground">{topic.count} 位学长</span>
                </Link>
              ))
            )}
          </div>
        </aside>
      ) : null}

      {/* 联系人列表（学长 Agent） */}
      <aside className="rounded-[var(--radius)] border border-border bg-card">
        <div className="border-b border-border px-4 py-3 text-sm font-medium">{topics ? "联系人" : "对话联系人"}</div>
        <div className="max-h-[70vh] overflow-y-auto">
          {contacts.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              还没有对话。去 Agent 广场筛选学长后发起第一批 A2A。
            </p>
          ) : (
            contacts.map((contact) => (
              <div
                className={cn(
                  "flex items-stretch border-b border-l-2 border-border transition-colors hover:bg-accent",
                  contact.active ? "border-l-primary bg-accent" : "border-l-transparent",
                )}
                key={contact.id}
              >
                <Link className="block min-w-0 flex-1 px-4 py-3" href={`/workspace/a2a/${contact.id}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{contact.seniorName}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{contact.statusLabel}</span>
                  </div>
                  {topics ? null : (
                    <p className="mt-1 truncate text-xs text-muted-foreground">{contact.query}</p>
                  )}
                </Link>
                {canDeleteContacts ? (
                  <ConfirmInline
                    align="end"
                    busy={deletingId === contact.id}
                    className="self-center pr-1"
                    confirmLabel="删除对话"
                    description="相关任务内容将被清空且不可恢复。"
                    onConfirm={() => void deleteContact(contact.id, contact.active)}
                    title={`删除与 ${contact.seniorName} 的对话？`}
                  >
                    <button
                      aria-label={`删除与 ${contact.seniorName} 的对话`}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                      disabled={deletingId === contact.id}
                      title="删除该对话"
                      type="button"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </ConfirmInline>
                ) : null}
              </div>
            ))
          )}
        </div>
        {error ? <p className="px-4 py-2 text-xs text-destructive">{error}</p> : null}
      </aside>

      {/* 右栏：聊天窗口（固定高度，内部滚动，避免页面被对话拉长） */}
      <div className="flex h-[70vh] min-h-[460px] flex-col rounded-[var(--radius)] border border-border bg-card">
        <div className="shrink-0 border-b border-border px-4 py-3">
          <div className="text-sm font-medium">{seniorName}</div>
          <div className="text-xs text-muted-foreground">学长 Agent · 仿真对话</div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4" ref={scrollRef}>
          {bubbles.map((bubble) => {
            const meta = actorMeta(bubble.actor);
            if (meta.side === "center") {
              return (
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  className="flex justify-center"
                  initial={reduce ? { opacity: 1 } : { opacity: 0, y: 4 }}
                  key={bubble.id}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="inline-flex max-w-[80%] items-center gap-2 rounded-full border border-border bg-muted/70 px-3 py-1 text-center text-xs text-muted-foreground">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
                    {bubble.content}
                  </div>
                </motion.div>
              );
            }
            const isRight = meta.side === "right";
            return (
              <motion.div
                animate={{ opacity: 1, x: 0 }}
                className={`flex flex-col ${isRight ? "items-end" : "items-start"}`}
                initial={reduce ? { opacity: 1 } : { opacity: 0, x: isRight ? 14 : -14 }}
                key={bubble.id}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <span>{meta.label}</span>
                  <span>{formatTime(bubble.createdAt)}</span>
                </div>
                <div
                  className={`max-w-[78%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-sm leading-6 shadow-sm ${
                    isRight
                      ? "rounded-tr-sm bg-primary text-primary-foreground"
                      : "rounded-tl-sm bg-muted text-foreground"
                  }`}
                >
                  {bubble.content}
                </div>
                {bubble.citations.length > 0 ? (
                  <div className={`mt-1 flex max-w-[78%] flex-wrap gap-1 ${isRight ? "justify-end" : ""}`}>
                    {bubble.citations.map((citation) => (
                      <span
                        className="rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-ring/50 hover:bg-secondary hover:text-foreground"
                        key={`${bubble.id}-${citation}`}
                      >
                        引用：{citation}
                      </span>
                    ))}
                  </div>
                ) : null}
              </motion.div>
            );
          })}
        </div>

        {/* 破冰对话推进控制：由学弟决定开启 / 是否推进下一轮，生成中显示加载 */}
        {icebreaker?.canControl ? (
          <div className="shrink-0 space-y-2 border-t border-border px-4 py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1" aria-label={`破冰进度 ${icebreaker.round}/${icebreaker.max}`}>
                {Array.from({ length: icebreaker.max }).map((_, index) => {
                  const filled = index < icebreaker.round;
                  const current = advancing && index === icebreaker.round;
                  return (
                    <span
                      className={cn(
                        "h-1.5 rounded-full transition-all duration-300",
                        filled ? "w-5 bg-primary" : current ? "w-5 bg-ring pulse-soft" : "w-3 bg-muted",
                      )}
                      key={index}
                    />
                  );
                })}
              </div>
              <span className="text-xs font-medium text-muted-foreground">
                {icebreaker.round}/{icebreaker.max} 轮
              </span>
            </div>
            {advancing ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
                <span>对话推进中，两个 Agent 正在生成本轮内容，请稍候…（生成期间暂不能发送提问，避免冲突）</span>
              </div>
            ) : icebreaker.round === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">还没开始破冰。点击让两个 Agent 先围绕你的问题聊一轮。</span>
                <ParticleButton className="cta-sheen" onClick={() => void advanceRound()} size="sm" type="button">
                  开启 A2A 破冰对话
                </ParticleButton>
              </div>
            ) : icebreaker.round < icebreaker.max ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  已完成 {icebreaker.round}/{icebreaker.max} 轮破冰。可以继续推进，或直接向学长提问。
                </span>
                <Button onClick={() => void advanceRound()} size="sm" type="button" variant="outline">
                  推进下一轮
                </Button>
              </div>
            ) : (
              <p className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                <span className="status-dot status-dot--success" />
                破冰对话已完成（共 {icebreaker.max} 轮），现在可以直接向学长 Agent 提问。
              </p>
            )}
          </div>
        ) : null}

        <div className="shrink-0 border-t border-border p-3">
          {canSend ? (
            <form className="flex items-end gap-2" onSubmit={handleSubmit}>
              <textarea
                className="h-16 flex-1 resize-none rounded-[var(--radius)] border border-border bg-background px-3 py-2 text-sm shadow-sm outline-none transition-all duration-150 hover:border-ring/40 focus:border-ring focus:bg-card focus:ring-2 focus:ring-ring/25 disabled:opacity-50"
                disabled={advancing}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    void send();
                  }
                }}
                placeholder={
                  advancing
                    ? "破冰对话推进中，请等待本轮生成完成后再提问…"
                    : "直接以本人身份向这位学长 Agent 提问，Ctrl/⌘ + Enter 发送"
                }
                value={draft}
              />
              <Button disabled={advancing || !draft.trim()} loading={sending} type="submit">
                发送
              </Button>
            </form>
          ) : (
            <div className="flex items-center gap-2.5 rounded-[var(--radius)] border border-border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
              <span className="status-dot status-dot--idle" />
              当前会话已结束或不可发送新消息。可在下方查看协议详情或发起真人引荐。
            </div>
          )}
          {error ? <p className="mt-2 px-1 text-sm text-destructive">{error}</p> : null}
        </div>
      </div>

      {/* 详情 / 协议进展 / 引荐操作：收进折叠面板，默认不干扰聊天 */}
      {children ? (
        <details className={topics ? "lg:col-span-3" : "md:col-span-2"}>
          <summary className="cursor-pointer rounded-[var(--radius)] border border-border bg-card px-4 py-3 text-sm font-medium">
            {detailsSummaryLabel ?? "会话详情 · 协议进展 · 真人引荐"}
          </summary>
          <div className="mt-4 space-y-5">{children}</div>
        </details>
      ) : null}
    </div>
  );
}
