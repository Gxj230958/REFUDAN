"use client";

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * AnimatedBar — a horizontal progress/axis bar that grows from 0 to `value`
 * when it scrolls into view. Used for persona personality axes and completion
 * meters. Under reduced-motion it renders at the final width immediately.
 */
export function AnimatedBar({
  value,
  label,
  showValue = true,
  className,
}: {
  value: number;
  label?: React.ReactNode;
  showValue?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const clamped = Math.min(100, Math.max(0, value));

  return (
    <div className={className}>
      {label || showValue ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          {label ? <span>{label}</span> : <span />}
          {showValue ? <span className="tabular-nums">{Math.round(value)}</span> : null}
        </div>
      ) : null}
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted">
        <motion.div
          className="h-full rounded-full bg-primary"
          initial={{ width: reduce ? `${clamped}%` : 0 }}
          whileInView={{ width: `${clamped}%` }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ duration: reduce ? 0 : 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
    </div>
  );
}
