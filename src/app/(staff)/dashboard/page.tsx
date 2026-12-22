import { CalendarPlus, Check, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { canOpen, modulesFor } from "@/config/modules";
import { listAppointments } from "@/features/appointments/queries";
import { Doctors, LatestPatients, NextDays, PastDays, Queue } from "@/features/dashboard/clinic";
import { TodayCard } from "@/features/attendance/parts";
import { after } from "next/server";
import { runAutopay } from "@/features/billing/autopay";
import { runPayLinks } from "@/features/billing/pay-links";
import { CollectionPanel } from "@/features/dashboard/collection-panel";
import { bookingsByDay, setupSteps } from "@/features/dashboard/queries";
import { CrmPanel } from "@/features/dashboard/crm-panel";
import { LabPanel } from "@/features/dashboard/lab-panel";
import { StockPanel } from "@/features/dashboard/stock-panel";
import { TodayPanel } from "@/features/dashboard/today-panel";
import type { Role } from "@/generated/prisma/enums";
import { today } from "@/lib/dates";
import { requireModule } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireModule("dashboard");
  after(async () => { await runAutopay(); await runPayLinks(); });

  // Pharmacy and accounts do not see appointments.
  if (!canOpen(user.role, "appointments")) {
    return (
      <>
        <TodayPanel name={user.name} />
        <TodayCard userId={user.id} compact />
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <CollectionPanel viewer={user} />
          {canOpen(user.role, "stock") && <StockPanel />}
          {canOpen(user.role, "lab") && <LabPanel />}
          <Shortcuts role={user.role} />
        </div>
      </>
    );
  }

  const isDoctor = user.role === "DOCTOR";
  const doctorId = isDoctor ? user.id : undefined;
  const [rows, { past, next }] = await Promise.all([listAppointments(today(), doctorId), bookingsByDay(doctorId)]);
  return (
    <>
      <AutoRefresh seconds={30} />
      <TodayPanel
        name={user.name}
        rows={rows}
        actions={!isDoctor && (
          <>
            <Link href="/patients/new" className="button border border-pine-text/50 bg-transparent hover:bg-pine-light focus-visible:outline-white">
              <UserPlus size={18} aria-hidden />Register patient
            </Link>
            <Link href="/appointments/new" className="button bg-white text-pine hover:bg-brand-soft focus-visible:outline-white">
              <CalendarPlus size={18} aria-hidden />Book appointment
            </Link>
          </>
        )}
      />
      <TodayCard userId={user.id} compact />
      {user.role === "ADMIN" && <Setup />}
      {/* Cards in a row share one height. One column on phones, two on laptops, three on large screens. */}
      {isDoctor ? (
        <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
          <div className="grid lg:col-span-2 2xl:col-span-1"><Queue rows={rows} forDoctor /></div>
          <NextDays days={next} />
          <PastDays days={past} />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
          <Queue rows={rows} forDoctor={false} />
          <Doctors rows={rows} canEdit={user.role === "ADMIN"} />
          <CollectionPanel viewer={user} />
          <NextDays days={next} />
          <LatestPatients />
          <PastDays days={past} />
          {canOpen(user.role, "crm") && <CrmPanel />}
          {canOpen(user.role, "stock") && <StockPanel />}
          {canOpen(user.role, "lab") && <LabPanel />}
        </div>
      )}
    </>
  );
}

async function Setup() {
  const steps = await setupSteps();
  if (steps.every((step) => step.done)) return null;
  const current = steps.findIndex((step) => !step.done);
  return (
    <section className="card mb-6 p-5 sm:p-6">
      <h2 className="text-lg font-medium">Get ready for your first appointment</h2>
      <ol className="mt-5 grid gap-5 md:grid-cols-3 md:gap-8">
        {steps.map(({ label, help, href, done }, index) => (
          <li key={label} className="flex gap-4">
            <span
              aria-hidden
              className={`flex size-9 shrink-0 items-center justify-center rounded-full font-semibold ${
                done ? "bg-brand-soft text-brand" : index === current ? "bg-brand text-white" : "bg-neutral-soft text-muted"
              }`}
            >
              {done ? <Check size={18} /> : index + 1}
            </span>
            <div>
              <p className="font-medium">{done ? <>{label} <span className="font-normal text-muted">(done)</span></> : <Link href={href} className="link">{label}</Link>}</p>
              <p className="text-sm text-muted">{help}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Shortcuts({ role }: { role: Role }) {
  return (
    <ul className="card divide-y divide-line">
      {modulesFor(role).filter((item) => item.key !== "dashboard").map(({ key, href, label, summary, planned }) => (
        <li key={key}>
          <Link href={href} className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-canvas">
            <span>
              <span className="block font-medium">{label}</span>
              <span className="block text-sm text-muted">{summary}</span>
            </span>
            {planned && <span className="shrink-0 text-sm text-muted">Coming soon</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
