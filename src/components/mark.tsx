/** The hospital's cross. */
export function Mark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="10" fill="#fff" />
      <path d="M27 14h10v13h13v10H37v13H27V37H14V27h13z" fill="#0f6653" />
    </svg>
  );
}
