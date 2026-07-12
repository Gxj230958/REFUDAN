"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { Role } from "@/lib/domain";
import {
  filterNavItemsByRole,
  isNavItemActive,
  workspacePrimaryNavItems,
  workspaceSecondaryNavItems,
} from "@/lib/navigation";

export function WorkspaceNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const primaryItems = filterNavItemsByRole(workspacePrimaryNavItems, role);
  const secondaryItems = filterNavItemsByRole(workspaceSecondaryNavItems, role);
  const hasActivePrimaryItem = primaryItems.some((item) => isNavItemActive(pathname, item));

  useEffect(() => {
    if (!expanded) return;
    function onDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setExpanded(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setExpanded(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [expanded]);

  return (
    <div className="relative flex flex-col gap-2" ref={rootRef}>
      <button
        aria-controls="workspace-primary-nav"
        aria-expanded={expanded}
        className="nav-link"
        data-active={hasActivePrimaryItem}
        onClick={() => setExpanded((value) => !value)}
        type="button"
      >
        导航
        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {expanded ? (
          <motion.div
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="absolute right-0 top-full z-30 mt-3 w-56 max-w-[calc(100vw-3rem)] origin-top-right rounded-[var(--radius)] border border-border bg-card p-3 shadow-[var(--shadow-hover)]"
            exit={{ opacity: 0, y: reduce ? 0 : -6, scale: reduce ? 1 : 0.97 }}
            initial={{ opacity: 0, y: reduce ? 0 : -6, scale: reduce ? 1 : 0.97 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <nav aria-label="工作台主导航" className="flex flex-col gap-2" id="workspace-primary-nav">
              {primaryItems.map((item) => (
                <Link
                  className="nav-link"
                  data-active={isNavItemActive(pathname, item)}
                  href={item.href}
                  key={item.href}
                  onClick={() => setExpanded(false)}
                  prefetch={false}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            {secondaryItems.length > 0 ? (
              <nav aria-label="工作台次级导航" className="mt-3 flex flex-col gap-2">
                {secondaryItems.map((item) => (
                  <Link
                    className="nav-link"
                    data-active={isNavItemActive(pathname, item)}
                    href={item.href}
                    key={item.href}
                    onClick={() => setExpanded(false)}
                    prefetch={false}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
