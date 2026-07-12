"use client";

import * as React from "react";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ParticleButtonProps extends ButtonProps {
  /** Fired after the click handler runs; kept for parity with the source material. */
  onSuccess?: () => void;
  /** How long the particle burst stays mounted, in ms. */
  successDuration?: number;
}

function SuccessParticles({ origin }: { origin: { x: number; y: number } }) {
  return (
    <AnimatePresence>
      {Array.from({ length: 8 }).map((_, index) => (
        <motion.div
          animate={{
            scale: [0, 1, 0],
            x: [0, (index % 2 ? 1 : -1) * (18 + ((index * 37) % 46))],
            y: [0, -(20 + ((index * 53) % 44))],
          }}
          className="pointer-events-none fixed z-[60] h-1.5 w-1.5 rounded-full bg-primary"
          initial={{ scale: 0, x: 0, y: 0 }}
          key={index}
          style={{ left: origin.x, top: origin.y }}
          transition={{ duration: 0.6, delay: index * 0.06, ease: "easeOut" }}
        />
      ))}
    </AnimatePresence>
  );
}

/**
 * ParticleButton — wraps the shared Button and emits a small particle burst on
 * click. Purely decorative; the underlying button behaviour (type, disabled,
 * onClick, asChild) is preserved so it can replace <Button> at any CTA.
 */
export function ParticleButton({
  children,
  onClick,
  onSuccess,
  successDuration = 700,
  className,
  disabled,
  ...props
}: ParticleButtonProps) {
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!disabled) {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (rect) {
        setOrigin({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        window.setTimeout(() => setOrigin(null), successDuration);
      }
      onSuccess?.();
    }
    onClick?.(event);
  };

  return (
    <>
      {origin ? <SuccessParticles origin={origin} /> : null}
      <Button
        className={cn("transition-transform duration-100", origin && "scale-[0.97]", className)}
        disabled={disabled}
        onClick={handleClick}
        ref={buttonRef}
        {...props}
      >
        {children}
      </Button>
    </>
  );
}
