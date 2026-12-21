import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { SESSION_LABELS } from "@/features/appointments/status";
import { formatMoney } from "@/features/billing/money";
import { DeskBookingActions } from "@/features/consultation/desk-actions";
import { listOnlineBookings } from "@/features/consultation/queries";
import { bookingRef, DESK_ROLES, PAY_BY_LABELS, STATUS_LABELS, STATUS_STYLES } from "@/features/consultation/rules";
import type { OnlineBookingStatus } from "@/generated/prisma/enums";
import { dbToDay, formatClock, formatDay } from "@/lib/dates";
import { requireSignedIn } from "@/lib/session";

export const metadata: Metadata = { title: "Online bookings" };

const FILTERS: { key: string; label: string; value?: OnlineBookingStatus }[] = [
  { key: "ALL", label: "All" },
  { key: "CHECKING_PAYMENT", label: "Payment to check", value: "CHECKING_PAYMENT" },
  { key: "AWAITING_PAYMENT", label: "Waiting for payment", value: "AWAITING_PAYMENT" },
  { key: "CONFIRMED", label: "Confirmed", value: "CONFIRMED" },
  { key: "CANCELLED", label: "Cancelled", value: "CANCELLED" },
];

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function OnlineBookingsPage({ searchParams }: Props) {
  const user = await requireSignedIn();
  if (user.mustChangePassword) redirect("/account");
  if (!DESK_ROLES.includes(user.role)) redirect("/no-access");

  const statusParam = typeof (await searchParams).status === "string" ? String((await searchParams).status) : "ALL";
  const activeFilter = FILTERS.find((f) => f.key === statusParam) ?? FILTERS[0];
  const bookings = await listOnlineBookings(activeFilter.value);

  return (
    <>
      <PageHeader
        title="Online bookings"
        actions={
          <Link href="/appointments" className="button-quiet">
            <ArrowLeft size={16} aria-hidden />Appointments
          </Link>
        }
      >
        Verify UPI payments and confirm patient-booked online consultations.
      </PageHeader>

      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <Link
            key={filter.key}
            href={filter.key === "ALL" ? "/consultation/bookings" : `/consultation/bookings?status=${filter.key}`}
            className={filter.key === activeFilter.key ? "button button-small" : "button-quiet button-small"}
          >
            {filter.label}
          </Link>
        ))}
      </div>

      {bookings.length === 0 ? (
        <p className="card p-8 text-center text-muted">No online bookings in this list.</p>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {bookings.map((booking) => {
            const ref = bookingRef(booking.code);
            const day = dbToDay(booking.date);
            return (
              <li key={booking.id} className="space-y-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-medium text-muted">{ref}</span>
                      <span className="font-medium">{booking.name}</span>
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[booking.status]}`}>
                        {STATUS_LABELS[booking.status]}
                      </span>
                    </div>
                    <p className="text-sm text-muted">
                      {booking.phone} · {booking.doctor.name} · {formatDay(day)}, {SESSION_LABELS[booking.session].toLowerCase()}
                    </p>
                    <p className="text-sm">
                      Fee: <strong>{booking.feePaise === 0 ? "Free" : formatMoney(booking.feePaise)}</strong>
                      {booking.payBy && ` (${PAY_BY_LABELS[booking.payBy]})`}
                      {booking.upiReference && <> · UTR: <strong className="font-mono">{booking.upiReference}</strong></>}
                      {" · "}
                      <span className="text-muted">Booked {formatClock(booking.createdAt)}</span>
                    </p>
                    {booking.problem && (
                      <p className="text-sm text-danger">Note: {booking.problem}</p>
                    )}
                  </div>
                  {booking.appointment && (
                    <Link href={`/appointments/${booking.appointment.id}`} className="button-quiet button-small">
                      Token {booking.appointment.token}
                    </Link>
                  )}
                </div>

                {(booking.status === "CHECKING_PAYMENT" || booking.status === "AWAITING_PAYMENT") && (
                  <DeskBookingActions bookingId={booking.id} upiReference={booking.upiReference} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
