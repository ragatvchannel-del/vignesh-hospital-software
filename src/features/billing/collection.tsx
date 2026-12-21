import type { Role } from "@/generated/prisma/enums";
import { formatDay, today } from "@/lib/dates";
import { formatMoney } from "./money";
import { collectionOn } from "./queries";
import { METHOD_LABELS } from "./rules";

/** The day's takings: everyone's for managers, only their own for other staff. */
export async function Collection({ viewer, day }: { viewer: { id: string; role: Role }; day: string }) {
  const { everyone, total, byMethod } = await collectionOn(viewer, day);
  // A fourth column appears on days with online payments.
  const wide = byMethod.length > 3;
  const when = day === today() ? "today" : `on ${formatDay(day, { day: "numeric", month: "short" })}`;
  return (
    <dl className={`card mb-6 grid gap-px overflow-hidden bg-line ${wide ? "grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr_1fr]" : "grid-cols-3 md:grid-cols-[2fr_1fr_1fr_1fr]"}`}>
      <div className={`flex flex-col-reverse justify-end bg-surface px-5 py-4 md:col-span-1 ${wide ? "col-span-2" : "col-span-3"}`}>
        <dt className="text-sm text-muted">{everyone ? "Collected" : "Collected by you"} {when}</dt>
        <dd className="text-3xl font-semibold tracking-tight">{formatMoney(total)}</dd>
      </div>
      {byMethod.map(({ method, paise }) => (
        <div key={method} className="flex flex-col-reverse justify-end bg-surface px-3 py-4 sm:px-5">
          <dt className="text-sm text-muted">{METHOD_LABELS[method]}</dt>
          <dd className="font-semibold break-words sm:text-xl">{formatMoney(paise)}</dd>
        </div>
      ))}
    </dl>
  );
}
