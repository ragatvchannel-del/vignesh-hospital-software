"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function CopyLink({ url, label = "Copy link", compact = false }: { url: string; label?: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins.
    }
  }

  return (
    <button type="button" onClick={copy} className={`button-quiet ${compact ? "button-small" : ""}`}>
      {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      {copied ? "Copied" : label}
    </button>
  );
}
