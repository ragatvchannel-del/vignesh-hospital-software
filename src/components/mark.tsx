import Image from "next/image";

/** The hospital's emblem, a small WebP already sized for this use. The name is always written beside it. */
export function Mark({ className = "size-7" }: { className?: string }) {
  return (
    <Image
      src="/logo-mark.webp"
      alt=""
      width={80}
      height={80}
      unoptimized
      className={`${className} shrink-0 rounded-lg bg-white ring-1 ring-line`}
    />
  );
}
