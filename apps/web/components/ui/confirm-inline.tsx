"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * ConfirmInline — a lightweight, in-place confirmation layer to replace
 * window.confirm() for destructive actions. It renders the trigger, and on
 * activation swaps in a small confirm panel anchored to the trigger. Keeps the
 * original action wiring intact; the caller just moves the destructive handler
 * onto onConfirm.
 */

export interface ConfirmInlineProps {
  /** The trigger element (usually a destructive button). */
  children: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  align?: "start" | "end";
  className?: string;
}

export function ConfirmInline({
  children,
  title = "确认执行此操作？",
  description,
  confirmLabel = "确认",
  cancelLabel = "取消",
  busy = false,
  onConfirm,
  align = "end",
  className,
}: ConfirmInlineProps) {
  const [open, setOpen] = React.useState(false);
  const reduce = useReducedMotion();
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    function onDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={cn("relative inline-flex", className)} ref={rootRef}>
      <span onClick={() => !busy && setOpen((value) => !value)}>{children}</span>
      <AnimatePresence>
        {open ? (
          <motion.div
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className={cn(
              "absolute top-[calc(100%+8px)] z-50 w-72 rounded-[calc(var(--radius)+2px)] border border-destructive/30 bg-popover p-4 text-left shadow-[var(--shadow-hover)]",
              align === "end" ? "right-0" : "left-0",
            )}
            exit={{ opacity: 0, y: reduce ? 0 : -4, scale: reduce ? 1 : 0.98 }}
            initial={{ opacity: 0, y: reduce ? 0 : -4, scale: reduce ? 1 : 0.98 }}
            role="dialog"
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="min-w-0 space-y-1">
                <div className="text-sm font-semibold text-foreground">{title}</div>
                {description ? (
                  <p className="text-xs leading-5 text-muted-foreground">{description}</p>
                ) : null}
              </div>
            </div>
            <div className="mt-3.5 flex justify-end gap-2">
              <Button onClick={() => setOpen(false)} size="sm" variant="ghost" type="button" disabled={busy}>
                {cancelLabel}
              </Button>
              <Button
                onClick={() => onConfirm()}
                size="sm"
                type="button"
                variant="destructive"
                disabled={busy}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {confirmLabel}
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
