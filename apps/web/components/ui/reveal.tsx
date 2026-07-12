"use client";

import * as React from "react";
import { motion, useReducedMotion, type HTMLMotionProps } from "framer-motion";

/**
 * Reveal / StaggerList — the single reusable entrance-motion helper for the app.
 *
 * Both honour prefers-reduced-motion: when the user opts out, children render
 * immediately with no transform/opacity animation. Motion is deliberately small
 * (slight upward drift + fade) to match the "克制、顺滑、轻盈" direction.
 */

const EASE = [0.22, 1, 0.36, 1] as const;

export interface RevealProps extends HTMLMotionProps<"div"> {
  /** Seconds to wait before animating in. */
  delay?: number;
  /** Vertical travel distance in px (default 12). */
  y?: number;
  once?: boolean;
  /** Animate on scroll into view instead of on mount. */
  inView?: boolean;
}

export function Reveal({
  children,
  delay = 0,
  y = 12,
  once = true,
  inView = false,
  transition,
  ...props
}: RevealProps) {
  const reduce = useReducedMotion();
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, y };
  const shown = { opacity: 1, y: 0 };
  const animateProps = inView
    ? { whileInView: shown, viewport: { once, margin: "-60px" } }
    : { animate: shown };

  return (
    <motion.div
      initial={hidden}
      transition={{ duration: reduce ? 0.2 : 0.42, ease: EASE, delay, ...transition }}
      {...animateProps}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export interface StaggerListProps extends HTMLMotionProps<"div"> {
  /** Delay between each child, in seconds (default 0.045). */
  step?: number;
  /** Initial delay before the first child, in seconds. */
  delayChildren?: number;
  inView?: boolean;
  once?: boolean;
}

/**
 * Wrap a set of <StaggerItem> children to reveal them in sequence. Falls back to
 * an instant render under reduced-motion.
 */
export function StaggerList({
  children,
  step = 0.045,
  delayChildren = 0,
  inView = false,
  once = true,
  ...props
}: StaggerListProps) {
  const reduce = useReducedMotion();
  const container = {
    hidden: {},
    show: {
      transition: reduce
        ? {}
        : { staggerChildren: step, delayChildren },
    },
  };
  const activation = inView
    ? { whileInView: "show" as const, viewport: { once, margin: "-40px" } }
    : { animate: "show" as const };

  return (
    <motion.div initial="hidden" variants={container} {...activation} {...props}>
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, y = 12, ...props }: HTMLMotionProps<"div"> & { y?: number }) {
  const reduce = useReducedMotion();
  const variants = {
    hidden: reduce ? { opacity: 0 } : { opacity: 0, y },
    show: {
      opacity: 1,
      y: 0,
      transition: { duration: reduce ? 0.2 : 0.4, ease: EASE },
    },
  };
  return (
    <motion.div variants={variants} {...props}>
      {children}
    </motion.div>
  );
}
