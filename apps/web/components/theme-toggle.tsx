"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  return (
    <button
      aria-label="切换主题"
      className="group inline-flex h-10 w-10 items-center justify-center overflow-hidden rounded-[var(--radius)] border border-border bg-card text-foreground shadow-sm outline-none transition-all duration-150 hover:-translate-y-px hover:border-ring/40 hover:shadow-hover focus-visible:ring-2 focus-visible:ring-ring/40 active:scale-95"
      onClick={() => setTheme(dark ? "light" : "dark")}
      type="button"
    >
      <Sun
        aria-hidden="true"
        className="hidden h-4 w-4 transition-transform duration-300 group-hover:rotate-45 dark:block"
      />
      <Moon
        aria-hidden="true"
        className="block h-4 w-4 transition-transform duration-300 group-hover:-rotate-12 dark:hidden"
      />
    </button>
  );
}
