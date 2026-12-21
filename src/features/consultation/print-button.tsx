"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label = "Print prescription" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="button print:hidden">
      <Printer size={16} aria-hidden />
      {label}
    </button>
  );
}
