"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { secretCode } from "@/features/appointments/book";
import { MAX_BILL_PAISE, parseMoney } from "@/features/billing/money";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/session";
import {
  CANCEL_ROLES, flagFor, isNumber, labNumber, MAX_PARAMETERS, MAX_TESTS_PER_ORDER, ORDER_ROLES, rangeFor, SAMPLES,
  STARTER_TESTS, TEST_ROLES, WORK_ROLES,
} from "./rules";

export type LabState = { error?: string; success?: string; values?: Record<string, string> } | undefined;

const id = z.string().min(1).max(50);
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

function refresh(order?: { patientId: string; appointmentId: string | null; code: string }) {
  revalidatePath("/lab", "layout");
  revalidatePath("/dashboard");
  if (order) {
    revalidatePath(`/patients/${order.patientId}`);
    if (order.appointmentId) revalidatePath(`/appointments/${order.appointmentId}`);
    revalidatePath(`/lab-report/${order.code}`);
  }
}

/* ─────────────────────────── Tests and their parameters ─────────────────────────── */

const number = z.string().trim().refine((value) => value === "" || isNumber(value), "Ranges must be numbers such as 13.5.");
const parameterSchema = z
  .object({
    name: text(80).min(1, "Every parameter needs a name."),
    unit: text(30),
    low: number,
    high: number,
    femaleLow: number,
    femaleHigh: number,
    normalText: text(120),
  })
  .refine((p) => !(p.low && p.high) || Number(p.low) <= Number(p.high), { message: "A low value is above its high value." })
  .refine((p) => !(p.femaleLow && p.femaleHigh) || Number(p.femaleLow) <= Number(p.femaleHigh), {
    message: "A women's low value is above its high value.",
  });
type ParameterInput = z.infer<typeof parameterSchema>;

const testSchema = z.object({
  id: id.optional(),
  name: text(120).min(2, "Enter the test name."),
  price: z.string(),
  sample: z.enum(SAMPLES),
  method: text(80),
  active: z.enum(["true", "false"]).optional(),
});

const blankToNull = (value: string) => (value === "" ? null : value);
const parameterRows = (parameters: ParameterInput[]) =>
  parameters.map((p, position) => ({
    position, name: p.name, unit: blankToNull(p.unit), low: blankToNull(p.low), high: blankToNull(p.high),
    femaleLow: blankToNull(p.femaleLow), femaleHigh: blankToNull(p.femaleHigh), normalText: blankToNull(p.normalText),
  }));

export async function saveTest(_: LabState, form: FormData): Promise<LabState> {
  const user = await requireModule("lab", TEST_ROLES);
  const values = Object.fromEntries([...form].filter(([, value]) => typeof value === "string")) as Record<string, string>;
  const parsed = testSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const input = parsed.data;
  const pricePaise = parseMoney(input.price);
  if (pricePaise === null || pricePaise > MAX_BILL_PAISE) return { error: "Enter the price, such as 250.", values };

  let raw: unknown;
  try {
    raw = JSON.parse(values.parameters ?? "[]");
  } catch {
    return { error: "The parameters could not be read. Reload the page and try again.", values };
  }
  const list = z.array(parameterSchema).max(MAX_PARAMETERS, `A test can have at most ${MAX_PARAMETERS} parameters.`).safeParse(raw);
  if (!list.success) return { error: list.error.issues[0].message, values };
  if (list.data.length === 0) return { error: "Add at least one parameter, such as the result line.", values };
  const rows = parameterRows(list.data);

  try {
    const testId = await db.$transaction(async (tx) => {
      if (input.id) {
        const test = await tx.labTest.findUnique({ where: { id: input.id }, select: { serviceId: true } });
        if (!test) throw new Error("missing");
        await tx.service.update({
          where: { id: test.serviceId },
          data: { name: input.name, pricePaise, ...(input.active && { active: input.active === "true" }) },
        });
        await tx.labTest.update({ where: { id: input.id }, data: { sample: input.sample, method: blankToNull(input.method) } });
        await tx.labParameter.deleteMany({ where: { testId: input.id } });
        await tx.labParameter.createMany({ data: rows.map((row) => ({ ...row, testId: input.id! })) });
        await writeAudit(tx, {
          userId: user.id, action: "labTest.update", entity: "LabTest", entityId: input.id,
          details: { name: input.name, pricePaise, parameters: rows.length },
        });
        return input.id;
      }
      // A lab price added earlier on the price list becomes this test.
      const existing = await tx.service.findUnique({
        where: { department_name: { department: "LAB", name: input.name } },
        select: { id: true, labTest: { select: { id: true } } },
      });
      if (existing?.labTest) throw new Prisma.PrismaClientKnownRequestError("duplicate", { code: "P2002", clientVersion: "" });
      const service = existing
        ? await tx.service.update({ where: { id: existing.id }, data: { pricePaise, active: true } })
        : await tx.service.create({ data: { department: "LAB", name: input.name, pricePaise } });
      const test = await tx.labTest.create({
        data: { serviceId: service.id, sample: input.sample, method: blankToNull(input.method), parameters: { create: rows } },
      });
      await writeAudit(tx, {
        userId: user.id, action: "labTest.add", entity: "LabTest", entityId: test.id,
        details: { name: input.name, pricePaise, parameters: rows.length },
      });
      return test.id;
    });
    refresh();
    revalidatePath("/billing/prices");
    if (!input.id) redirect(`/lab/tests/${testId}?added=1`);
    return { success: "Saved. Orders already made keep their old names and ranges." };
  } catch (error) {
    if (isDuplicate(error)) return { error: `A lab test named "${input.name}" already exists.`, values };
    if (error instanceof Error && error.message === "missing") return { error: "This test could not be found." };
    throw error;
  }
}

/** Adds the chosen common tests, each with the price the lab typed. */
export async function addStarterTests(_: LabState, form: FormData): Promise<LabState> {
  const user = await requireModule("lab", TEST_ROLES);
  const values = Object.fromEntries([...form].filter(([, value]) => typeof value === "string")) as Record<string, string>;
  const picked = form.getAll("pick").map(Number).filter((index) => Number.isInteger(index) && STARTER_TESTS[index]);
  if (picked.length === 0) return { error: "Tick at least one test.", values };

  const chosen: { index: number; pricePaise: number }[] = [];
  for (const index of picked) {
    const pricePaise = parseMoney(values[`price${index}`] ?? "");
    if (pricePaise === null || pricePaise === 0 || pricePaise > MAX_BILL_PAISE) {
      return { error: `Enter a price for ${STARTER_TESTS[index].name}.`, values };
    }
    chosen.push({ index, pricePaise });
  }

  const added = await db.$transaction(async (tx) => {
    const names: string[] = [];
    for (const { index, pricePaise } of chosen) {
      const starter = STARTER_TESTS[index];
      const existing = await tx.service.findUnique({
        where: { department_name: { department: "LAB", name: starter.name } },
        select: { id: true, labTest: { select: { id: true } } },
      });
      if (existing?.labTest) continue;
      const service = existing
        ? await tx.service.update({ where: { id: existing.id }, data: { pricePaise, active: true } })
        : await tx.service.create({ data: { department: "LAB", name: starter.name, pricePaise } });
      const rows = starter.parameters.map((p) => ({
        name: p.name, unit: p.unit ?? "", low: p.low ?? "", high: p.high ?? "", femaleLow: p.femaleLow ?? "",
        femaleHigh: p.femaleHigh ?? "", normalText: p.normalText ?? "",
      }));
      await tx.labTest.create({
        data: { serviceId: service.id, sample: starter.sample, method: starter.method ?? null, parameters: { create: parameterRows(rows) } },
      });
      names.push(starter.name);
    }
    if (names.length > 0) {
      await writeAudit(tx, { userId: user.id, action: "labTest.starter", entity: "LabTest", details: { names } });
    }
    return names.length;
  });
  refresh();
  revalidatePath("/billing/prices");
  if (added === 0) return { error: "These tests are already on your list.", values };
  redirect(`/lab/tests?added=${added}`);
}

/* ─────────────────────────── Orders ─────────────────────────── */

const orderSchema = z.object({
  patientId: id,
  appointmentId: z.string().max(50),
  doctorId: z.string().max(50),
  note: text(300),
});

export async function createOrder(_: LabState, form: FormData): Promise<LabState> {
  const user = await requireModule("lab", ORDER_ROLES);
  const values = Object.fromEntries([...form].filter(([key, value]) => key !== "test" && typeof value === "string")) as Record<string, string>;
  const testIds = [...new Set(form.getAll("test").map(String))];
  values.tests = testIds.join(",");
  const parsed = orderSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const input = parsed.data;
  if (testIds.length === 0) return { error: "Tick at least one test.", values };
  if (testIds.length > MAX_TESTS_PER_ORDER) return { error: `Order at most ${MAX_TESTS_PER_ORDER} tests at a time.`, values };

  const patient = await db.patient.findUnique({ where: { id: input.patientId }, select: { id: true, gender: true } });
  if (!patient) return { error: "The patient could not be found." };
  const visit = input.appointmentId
    ? await db.appointment.findFirst({
        where: { id: input.appointmentId, patientId: patient.id, status: { not: "CANCELLED" } },
        select: { id: true, doctorId: true },
      })
    : null;
  if (input.appointmentId && !visit) return { error: "This visit is cancelled or belongs to another patient.", values };

  // A doctor orders in their own name; others pick the doctor who asked.
  let doctorId = user.role === "DOCTOR" ? user.id : input.doctorId || visit?.doctorId || null;
  if (doctorId && doctorId !== user.id) {
    const doctor = await db.user.findFirst({ where: { id: doctorId, role: "DOCTOR", active: true }, select: { id: true } });
    if (!doctor) doctorId = null;
  }

  const tests = await db.labTest.findMany({
    where: { id: { in: testIds }, service: { active: true } },
    include: { service: { select: { name: true } }, parameters: { orderBy: { position: "asc" } } },
  });
  if (tests.length !== testIds.length || tests.some((test) => test.parameters.length === 0)) {
    return { error: "A test is no longer offered. Reload the page and choose again.", values };
  }
  // Keep the order the tests were ticked in.
  tests.sort((a, b) => testIds.indexOf(a.id) - testIds.indexOf(b.id));

  const order = await db.$transaction(async (tx) => {
    const saved = await tx.labOrder.create({
      data: {
        patientId: patient.id, appointmentId: visit?.id ?? null, doctorId, orderedById: user.id,
        note: input.note || null, code: secretCode(),
        items: {
          create: tests.map((test, position) => ({
            position, testId: test.id, name: test.service.name, sample: test.sample, method: test.method,
            // Ranges are copied now, so later edits to the test do not change this report.
            results: {
              create: test.parameters.map((parameter, index) => ({
                position: index, name: parameter.name, unit: parameter.unit, normalText: parameter.normalText,
                ...rangeFor(parameter, patient.gender),
              })),
            },
          })),
        },
      },
      select: { id: true, number: true, patientId: true, appointmentId: true, code: true },
    });
    await writeAudit(tx, {
      userId: user.id, action: "lab.order", entity: "LabOrder", entityId: saved.id,
      details: { number: labNumber(saved.number), tests: tests.map((test) => test.service.name) },
    });
    return saved;
  });
  refresh(order);
  redirect(`/lab/${order.id}?ordered=1`);
}

/** Changes the status only if nobody else changed it first. */
async function move(
  orderId: string,
  from: Prisma.LabOrderWhereInput,
  data: Prisma.LabOrderUncheckedUpdateManyInput,
  audit: { userId: string; action: string; details?: Prisma.InputJsonValue },
) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.labOrder.updateMany({ where: { AND: [{ id: orderId }, from] }, data });
    if (count === 0) return null;
    await writeAudit(tx, { ...audit, entity: "LabOrder", entityId: orderId });
    return tx.labOrder.findUniqueOrThrow({ where: { id: orderId }, select: { patientId: true, appointmentId: true, code: true } });
  });
}

export async function collectSample(_: LabState, form: FormData): Promise<LabState> {
  const user = await requireModule("lab", WORK_ROLES);
  const orderId = id.safeParse(form.get("id"));
  if (!orderId.success) return { error: "This order could not be found." };
  const order = await move(
    orderId.data,
    { status: "ORDERED" },
    { status: "COLLECTED", collectedAt: new Date(), collectedById: user.id },
    { userId: user.id, action: "lab.collect" },
  );
  if (!order) return { error: "This sample was already collected, or the order is cancelled." };
  refresh(order);
  redirect(`/lab/${orderId.data}?done=collected`);
}

const resultSchema = z.array(z.object({ id, value: text(60), abnormal: z.boolean() })).max(MAX_TESTS_PER_ORDER * MAX_PARAMETERS);

export async function saveResults(_: LabState, form: FormData): Promise<LabState> {
  const user = await requireModule("lab", WORK_ROLES);
  const orderId = id.safeParse(form.get("id"));
  if (!orderId.success) return { error: "This order could not be found." };
  const finish = form.get("finish") === "yes";
  const remarks = text(1000).safeParse(String(form.get("remarks") ?? ""));
  if (!remarks.success) return { error: remarks.error.issues[0].message };
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("results") ?? "[]"));
  } catch {
    return { error: "The results could not be read. Reload the page and try again." };
  }
  const parsed = resultSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const typed = new Map(parsed.data.map((row) => [row.id, row]));

  const outcome = await db.$transaction(async (tx) => {
    // Locks the order, so two people cannot finish it at the same moment.
    await tx.$queryRaw`SELECT "id" FROM "LabOrder" WHERE "id" = ${orderId.data} FOR UPDATE`;
    const order = await tx.labOrder.findUnique({
      where: { id: orderId.data },
      select: {
        id: true, number: true, status: true, patientId: true, appointmentId: true, code: true,
        items: { select: { name: true, results: { select: { id: true, name: true, low: true, high: true } } } },
      },
    });
    if (!order) return { error: "This order could not be found." };
    if (order.status === "ORDERED") return { error: "Collect the sample before entering results." };
    if (order.status === "REPORTED") return { error: "This report is finished. Use Correct report to change it." };
    if (order.status === "CANCELLED") return { error: "This order is cancelled." };

    const missing: string[] = [];
    let flagged = 0;
    for (const item of order.items) {
      for (const row of item.results) {
        const input = typed.get(row.id);
        const value = input?.value ?? "";
        if (value === "") missing.push(`${item.name}: ${row.name}`);
        const flag = flagFor(value, row, input?.abnormal ?? false);
        if (flag) flagged += 1;
        await tx.labResult.update({ where: { id: row.id }, data: { value: value || null, flag } });
      }
    }
    if (finish && missing.length > 0) {
      const shown = missing.slice(0, 3).join(", ");
      // Rolls back, so nothing half-done is kept.
      throw new MissingResults(`Enter every result before finishing. Missing: ${shown}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""}.`);
    }
    await tx.labOrder.update({
      where: { id: order.id },
      data: {
        remarks: remarks.data || null,
        ...(finish && { status: "REPORTED", reportedAt: new Date(), reportedById: user.id }),
      },
    });
    await writeAudit(tx, {
      userId: user.id, action: finish ? "lab.report" : "lab.results", entity: "LabOrder", entityId: order.id,
      details: { number: labNumber(order.number), flagged, missing: missing.length },
    });
    return { order };
  }).catch((error) => {
    if (error instanceof MissingResults) return { error: error.message };
    throw error;
  });

  if ("error" in outcome) return { error: outcome.error };
  refresh(outcome.order);
  if (finish) redirect(`/lab/${orderId.data}?done=reported`);
  return { success: "Results saved. Finish the report when every result is in." };
}

class MissingResults extends Error {}

export async function reopenReport(_: LabState, form: FormData): Promise<LabState> {
  const user = await requireModule("lab", WORK_ROLES);
  const orderId = id.safeParse(form.get("id"));
  const reason = z.string().trim().min(3, "Enter what needs correcting.").max(200).safeParse(form.get("reason"));
  if (!orderId.success) return { error: "This order could not be found." };
  if (!reason.success) return { error: reason.error.issues[0].message };
  const order = await move(
    orderId.data,
    { status: "REPORTED" },
    { status: "COLLECTED", reportedAt: null, reportedById: null },
    { userId: user.id, action: "lab.reopen", details: { reason: reason.data } },
  );
  if (!order) return { error: "This report is not finished, so it can be changed already." };
  refresh(order);
  redirect(`/lab/${orderId.data}?done=reopened`);
}

export async function cancelOrder(_: LabState, form: FormData): Promise<LabState> {
  const user = await requireModule("lab", CANCEL_ROLES);
  const orderId = id.safeParse(form.get("id"));
  const reason = z.string().trim().min(3, "Enter why the order is cancelled.").max(200).safeParse(form.get("reason"));
  if (!orderId.success) return { error: "This order could not be found." };
  if (!reason.success) return { error: reason.error.issues[0].message };
  const billed = await db.labOrder.findFirst({ where: { id: orderId.data, bill: { cancelledAt: null } }, select: { id: true } });
  if (billed) return { error: "This order has a bill. Ask Admin or Accounts to cancel the bill first, so the money is returned." };
  const order = await move(
    orderId.data,
    { status: { in: ["ORDERED", "COLLECTED"] }, OR: [{ billId: null }, { bill: { cancelledAt: { not: null } } }] },
    { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason.data },
    { userId: user.id, action: "lab.cancel", details: { reason: reason.data } },
  );
  if (!order) return { error: "This order is already reported or cancelled." };
  refresh(order);
  redirect(`/lab/${orderId.data}?done=cancelled`);
}
