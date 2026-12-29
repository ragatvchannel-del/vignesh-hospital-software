import { Video } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { canOpen } from "@/config/modules";
import { canCancel, nextSteps, SESSION_LABELS } from "@/features/appointments/status";
import { CancelForm, MoveButtons, NotesForm } from "@/features/appointments/status-actions";
import { PatientBills } from "@/features/billing/patient-bills";
import { billsFor } from "@/features/billing/queries";
import { CopyLink } from "@/features/consultation/copy-link";
import { videoReady } from "@/features/consultation/daily";
import { PrescriptionForm } from "@/features/consultation/prescription-form";
import { prescriptionFor } from "@/features/consultation/queries";
import { DoctorJoinButton } from "@/features/consultation/video-button";
import { timeLabel, visitTime } from "@/features/consultation/save-link";
import { ResetLinkButton } from "@/features/consultation/times-form";
import { DESK_ROLES, FEE_LABELS, FEE_STYLES, feeBlocksJoin } from "@/features/consultation/rules";
import { VisitFeeDesk } from "@/features/consultation/visit-fee-parts";
import { formatMoney } from "@/features/billing/money";
import { MessageButtons } from "@/features/crm/message-buttons";
import { PatientFollowUps } from "@/features/crm/patient-follow-ups";
import { LabOrdersCard } from "@/features/lab/parts";
import { ordersFor } from "@/features/lab/queries";
import { ORDER_ROLES } from "@/features/lab/rules";
import { formatAge, formatPhone, GENDER_LABELS, patientNumber } from "@/features/patients/format";
import { dbToDay, formatClock, formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Appointment" };

/** What the desk just did about the video call fee. */
const FEE_DONE: Record<string, string> = {
  paid: "UPI payment confirmed and billed. The patient can join the video call now.",
  counter: "Fee recorded and billed. The patient can join the video call now.",
  waived: "No fee for this visit. The patient can join the video call now.",
  online: "Cashfree says the fee is paid. The bill is made and the patient can join now.",
  rejected: "The patient will see your note on their join link and can pay again.",
};

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AppointmentPage({ params, searchParams }: Props) {
  const user = await requireModule("appointments");
  const isDoctor = user.role === "DOCTOR";
  const isAdmin = user.role === "ADMIN";
  const visitId = (await params).id;
  const query = await searchParams;
  const justBookedOnline = query.booked === "online";
  const feeDone = typeof query.fee === "string" ? FEE_DONE[query.fee] : undefined;

  const visit = await db.appointment.findFirst({
    where: { id: visitId, ...(isDoctor && { doctorId: user.id }) },
    select: {
      id: true, date: true, session: true, token: true, status: true, mode: true, joinCode: true, joinDevice: true, doctorId: true,
      feeStatus: true, feePaise: true, feeUtr: true, feeOrderId: true, feeProblem: true,
      reason: true, cancelReason: true, arrivedAt: true, startedAt: true, finishedAt: true,
      diagnosis: isDoctor, doctorNotes: isDoctor,
      doctor: { select: { name: true } }, patient: true,
    },
  });
  if (!visit) notFound();

  const showLab = canOpen(user.role, "lab");
  const [bills, rx, origin, labOrders] = await Promise.all([
    isDoctor ? Promise.resolve([]) : billsFor(user, { appointmentId: visit.id }),
    isDoctor ? prescriptionFor(visit.id) : Promise.resolve(null),
    siteUrl(),
    showLab ? ordersFor({ appointmentId: visit.id }) : Promise.resolve([]),
  ]);

  const day = dbToDay(visit.date);
  const { patient } = visit;
  const when = visit.mode === "ONLINE"
    ? timeLabel(await visitTime(visit.doctorId, day, visit.session))
    : `${formatDay(day)}, ${SESSION_LABELS[visit.session].toLowerCase()}`;
  const steps = nextSteps(visit.status, day, today());
  const joinUrl = visit.mode === "ONLINE" && visit.joinCode ? `${origin}/join/${visit.joinCode}` : null;
  const ready = videoReady();

  const details = [
    ["Doctor", visit.doctor.name],
    ["Date", when],
    ["Visit type", visit.mode === "ONLINE" ? "Online video consultation" : "In clinic"],
    ["Reason", visit.reason],
    ["Phone", formatPhone(patient.phone)],
    ["Blood group", patient.bloodGroup],
    ["Arrived", visit.arrivedAt && formatClock(visit.arrivedAt)],
    ["Called in", visit.startedAt && formatClock(visit.startedAt)],
    ["Finished", visit.finishedAt && formatClock(visit.finishedAt)],
    ["Cancelled because", visit.cancelReason],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  const feeLabel = formatMoney(visit.feePaise ?? 0);
  const feeDue = feeBlocksJoin(visit.feeStatus);
  const joinMessage = joinUrl
    ? `Dear ${patient.name}, your online consultation with ${visit.doctor.name} is on ${when}, token ${visit.token}. ${feeDue ? `Please pay the consultation fee of ${feeLabel} on this page, then join the video call there: ` : "Join the video call here: "}${joinUrl}`
    : "";

  const labCard = showLab && (
    <LabOrdersCard
      rows={labOrders}
      newHref={ORDER_ROLES.includes(user.role) && visit.status !== "CANCELLED" ? `/lab/new?appointment=${visit.id}` : undefined}
    />
  );

  const onlineCard = visit.mode === "ONLINE" && (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Video size={18} aria-hidden className="text-brand" />
          Online consultation
        </h2>
        {(isDoctor || isAdmin) && visit.status !== "CANCELLED" && ready && (
          <DoctorJoinButton appointmentId={visit.id} compact />
        )}
      </div>

      {!ready && (
        <p className="rounded-lg bg-wait-soft px-3 py-2 text-sm text-wait">
          Add DAILY_API_KEY and DAILY_DOMAIN to .env to start video calls.
        </p>
      )}

      {visit.feeStatus && visit.status !== "CANCELLED" && (
        <div className="space-y-3 border-b border-line pb-4">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            Consultation fee <strong>{feeLabel}</strong>
            <span className={`badge ${FEE_STYLES[visit.feeStatus]}`}>{FEE_LABELS[visit.feeStatus]}</span>
          </p>
          {feeDue && <p className="text-sm text-muted">The patient&apos;s join link asks for the fee first; they can join once it is paid or you choose no fee.</p>}
          {visit.feeProblem && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">Note to patient: {visit.feeProblem}</p>}
          {feeDue && DESK_ROLES.includes(user.role) && (
            <VisitFeeDesk
              appointmentId={visit.id}
              status={visit.feeStatus}
              feeLabel={feeLabel}
              utr={visit.feeUtr}
              hasOnlinePayment={Boolean(visit.feeOrderId)}
            />
          )}
        </div>
      )}

      {joinUrl && visit.status !== "CANCELLED" && (
        <div className="space-y-3">
          <div>
            <p className="text-sm text-muted">Patient&apos;s join link</p>
            <p className="mt-0.5 break-all text-sm font-medium">{joinUrl}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CopyLink url={joinUrl} label="Copy join link" compact />
            <MessageButtons
              phone={patient.phone}
              text={joinMessage}
              log={{ appointmentId: visit.id, patientId: patient.id }}
              compact
            />
          </div>
          <p className="text-sm text-muted">
            {visit.joinDevice
              ? "The patient has joined with this link. It now works only on that phone or browser."
              : "Only for the patient. It opens the call at the doctor's time, and only on the first phone or browser that joins."}
          </p>
          {visit.joinDevice && <ResetLinkButton appointmentId={visit.id} />}
        </div>
      )}
    </section>
  );

  return (
    <>
      <PageHeader title={`Token ${visit.token}: ${patient.name}`}>
        {patientNumber(patient.number)}, {GENDER_LABELS[patient.gender]}, {formatAge(patient.dateOfBirth)}.{" "}
        <Link href={`/patients/${patient.id}`} className="link">Open patient record</Link>
      </PageHeader>
      {feeDone && (
        <p className="mb-5 rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark" role="status">{feeDone}</p>
      )}
      {justBookedOnline && visit.mode === "ONLINE" && (
        <p className="mb-5 rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark">
          Online consultation booked. Send the patient&apos;s join link below via WhatsApp or SMS.
        </p>
      )}
      {patient.allergies && (
        <p className="mb-5 rounded-lg bg-danger-soft px-4 py-3 text-danger"><strong>Disease:</strong> {patient.allergies}</p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="card space-y-5 p-5">
          <StatusBadge status={visit.status} />
          <dl className="space-y-4">
            {details.map(([term, value]) => (
              <div key={term}>
                <dt className="text-sm text-muted">{term}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>
          {steps.length > 0 && <MoveButtons key={visit.status} id={visit.id} status={visit.status} steps={steps} patientName={patient.name} />}
          {canCancel(visit.status) && <CancelForm id={visit.id} />}
        </div>
        {!isDoctor && (
          <div className="space-y-6">
            {onlineCard}
            <PatientBills bills={bills} newHref={visit.status === "CANCELLED" ? undefined : `/billing/new?appointment=${visit.id}`} />
            {labCard}
            {canOpen(user.role, "crm") && (
              <PatientFollowUps patientId={patient.id} userId={user.id} appointmentId={visit.id} defaultPurpose="REVIEW_VISIT" withHistory={false} />
            )}
          </div>
        )}
        {isDoctor && (
          <div className="space-y-6">
            {onlineCard}
            {visit.status === "IN_CONSULTATION" || visit.status === "DONE" ? (
              <>
                <NotesForm id={visit.id} diagnosis={visit.diagnosis ?? ""} doctorNotes={visit.doctorNotes ?? ""} />
                <PrescriptionForm
                  appointmentId={visit.id}
                  initialItems={rx?.items ?? []}
                  initialAdvice={rx?.advice ?? ""}
                  initialReviewInDays={rx?.reviewInDays ?? null}
                  initialCode={rx?.code ?? null}
                  siteOrigin={origin}
                  patientPhone={patient.phone}
                  patientName={patient.name}
                  doctorName={visit.doctor.name}
                />
              </>
            ) : (
              <p className="card p-8 text-center text-muted">Call the patient in to write notes and a prescription.</p>
            )}
            {labCard}
          </div>
        )}
      </div>
    </>
  );
}
