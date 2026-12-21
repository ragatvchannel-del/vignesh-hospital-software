export function FormMessage({ error, success }: { error?: string; success?: string }) {
  return (
    <div aria-live="polite" className="empty:hidden">
      {error && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      {success && <p className="rounded-md bg-brand-soft px-3 py-2 text-sm text-brand-dark">{success}</p>}
    </div>
  );
}
