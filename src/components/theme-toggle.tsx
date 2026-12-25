"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { THEME_KEY } from "./theme-script";

function apply(theme: string | null) {
  if (theme === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
}

/** Light or dark. The choice is kept on this device; the icon is picked in CSS so it is right before React loads. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  // Other open tabs follow along.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY) apply(event.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function toggle() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    apply(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Storage is blocked: the theme still changes, but is not remembered.
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      title="Light or dark theme"
      className={`flex size-10 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-neutral-soft hover:text-ink print:hidden ${className}`}
    >
      <Moon size={19} aria-hidden className="dark:hidden" />
      <Sun size={19} aria-hidden className="hidden dark:block" />
      <span className="sr-only dark:hidden">Switch to dark theme</span>
      <span className="sr-only hidden dark:block">Switch to light theme</span>
    </button>
  );
}
