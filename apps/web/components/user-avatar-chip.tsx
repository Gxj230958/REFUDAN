"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { avatarOptions, useAvatar } from "@/lib/avatars";
import { cn } from "@/lib/utils";

/**
 * UserAvatarChip — top-bar user identity chip showing the selected avatar plus
 * name/email. Clicking opens an inline picker (localStorage-backed) that spins
 * the freshly-selected avatar, mirroring the source material's interaction.
 */
export function UserAvatarChip({
  displayName,
  email,
}: {
  displayName: string;
  email: string;
}) {
  const { avatarId, avatar, selectAvatar } = useAvatar();
  const [open, setOpen] = useState(false);
  const [rotation, setRotation] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function handleSelect(id: string) {
    if (id !== avatarId) setRotation((prev) => prev + 360);
    selectAvatar(id);
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        className="avatar-chip-button"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <motion.span
          animate={{ rotate: rotation }}
          className="avatar-frame h-9 w-9"
          transition={{ duration: 0.7, ease: [0.4, 0, 0.2, 1] }}
        >
          <span className="h-full w-full">{avatar.svg}</span>
        </motion.span>
        <span className="hidden text-left sm:block">
          <span className="block text-sm font-medium leading-tight">{displayName}</span>
          <span className="block text-xs text-muted-foreground">{email}</span>
        </span>
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="avatar-popover"
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            role="dialog"
            transition={{ duration: 0.16 }}
          >
            <div className="mb-3 flex items-center gap-3">
              <motion.span
                animate={{ rotate: rotation }}
                className="avatar-frame h-14 w-14"
                transition={{ duration: 0.7, ease: [0.4, 0, 0.2, 1] }}
              >
                <span className="h-full w-full">{avatar.svg}</span>
              </motion.span>
              <div>
                <div className="text-sm font-semibold">{displayName}</div>
                <div className="text-xs text-muted-foreground">选择你的头像</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {avatarOptions.map((option) => {
                const selected = option.id === avatarId;
                return (
                  <button
                    aria-label={`选择头像：${option.label}`}
                    aria-pressed={selected}
                    className="avatar-tile"
                    data-selected={selected}
                    key={option.id}
                    onClick={() => handleSelect(option.id)}
                    type="button"
                  >
                    <span className="h-full w-full">{option.svg}</span>
                    {selected ? (
                      <span className="absolute inset-0 flex items-center justify-center bg-primary/25">
                        <Check className="h-4 w-4 text-primary-foreground" strokeWidth={3} />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Read-only avatar bubble for reuse (e.g. compact contexts). */
export function AvatarBubble({ className }: { className?: string }) {
  const { avatar } = useAvatar();
  return (
    <span className={cn("avatar-frame", className)}>
      <span className="h-full w-full">{avatar.svg}</span>
    </span>
  );
}
