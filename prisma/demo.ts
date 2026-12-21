// Fills an empty database on this PC with made-up patients and appointments.
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type AppointmentStatus, type Department, type Gender } from "../src/generated/prisma/client";
import { financialYearOf, METHODS } from "../src/features/billing/rules";
import { addDays, dayToDb, toDay, today } from "../src/lib/dates";
import { hashPassword } from "../src/lib/password";

const url = new URL(process.env.DATABASE_URL ?? "");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) });

const PATIENTS: [string, Gender, number, string?][] = [
  ["Demo Arun Kumar", "MALE", 34, "Fever for three days"], ["Demo Lakshmi Devi", "FEMALE", 58, "Blood pressure review"],
  ["Demo Mohammed Irfan", "MALE", 41, "Back pain"], ["Demo Priya Raman", "FEMALE", 27, "Skin rash"],
  ["Demo Joseph Antony", "MALE", 66, "Diabetes review"], ["Demo Kavitha Selvam", "FEMALE", 45],
  ["Demo Baby Nila", "FEMALE", 3, "Cough"], ["Demo Suresh Babu", "MALE", 52, "Chest discomfort"],
  ["Demo Meena Sundaram", "FEMALE", 38, "Headache"], ["Demo Ravi Shankar", "MALE", 29, "Knee injury"],
  ["Demo Fathima Begum", "FEMALE", 61, "Follow-up"], ["Demo Ganesh Murthy", "MALE", 47, "Stomach pain"],
];
const DOCTORS = [
  { username: "demo.anitha", name: "Demo Dr. Anitha", speciality: "General medicine" },
  { username: "demo.karthik", name: "Demo Dr. Karthik", speciality: "Orthopaedics" },
];

const PRICES: [Department, string, number, number?][] = [
  ["CONSULTATION", "General consultation", 300], ["CONSULTATION", "Specialist consultation", 500], ["CONSULTATION", "Follow-up visit", 150],
  ["LAB", "Complete blood count", 350], ["LAB", "Blood sugar, fasting", 100], ["LAB", "Lipid profile", 700],
  ["PHARMACY", "Paracetamol 500 mg, strip of 10", 20, 500], ["PHARMACY", "Cough syrup 100 ml", 95, 500], ["PHARMACY", "Crepe bandage", 180, 500],
  ["PROCEDURE", "Wound dressing", 250], ["PROCEDURE", "Nebulisation", 150],
];

/** Every doctor's visit that was seen gets a consultation bill; a few are unpaid. */
async function addBills(doctors: { id: string }[], patients: { id: string }[]) {
  for (const [department, name, rupees, gstRateBp = 0] of PRICES) {
    await db.service.upsert({
      where: { department_name: { department, name } },
      update: {},
      create: { department, name, pricePaise: rupees * 100, gstRateBp },
    });
  }
  const admin = await db.user.findFirstOrThrow({ where: { role: "ADMIN" } });
  const seen = await db.appointment.findMany({
    where: { status: "DONE", doctorId: { in: doctors.map((d) => d.id) }, patientId: { in: patients.map((p) => p.id) } },
    include: { patient: true },
    orderBy: [{ date: "asc" }, { token: "asc" }],
  });
  for (const [index, visit] of seen.entries()) {
    const service = await db.service.findFirstOrThrow({ where: { department: "CONSULTATION", name: PRICES[index % 3][1] } });
    const createdAt = visit.finishedAt ?? new Date();
    const financialYear = financialYearOf(toDay(createdAt));
    const paid = index % 9 === 8 ? 0 : service.pricePaise;
    const { last: serial } = await db.billCounter.upsert({
      where: { financialYear }, create: { financialYear, last: 1 }, update: { last: { increment: 1 } },
    });
    await db.bill.create({
      data: {
        financialYear, serial, requestKey: randomUUID(), department: "CONSULTATION", patientId: visit.patientId, appointmentId: visit.id,
        customerName: visit.patient.name, customerPhone: visit.patient.phone, taxed: false, taxPaise: 0,
        subtotalPaise: service.pricePaise, totalPaise: service.pricePaise, paidPaise: paid, madeById: admin.id, createdAt,
        items: {
          create: {
            position: 0, serviceId: service.id, name: service.name, quantity: 1, unitPricePaise: service.pricePaise,
            gstRateBp: 0, discountPaise: 0, taxPaise: 0, totalPaise: service.pricePaise,
          },
        },
        payments: paid ? { create: { amountPaise: paid, method: METHODS[index % 3], takenById: admin.id, createdAt } } : undefined,
      },
    });
  }
}

async function main() {
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Demo data can only be added on this PC.");
  if ((await db.patient.count()) > 0) throw new Error("There are already patients here, so no demo data was added.");

  const doctors = [];
  for (const details of DOCTORS) {
    doctors.push(await db.user.create({
      data: {
        ...details,
        role: "DOCTOR",
        // Nobody knows this password; an admin can reset it to sign in as the doctor.
        passwordHash: await hashPassword(randomBytes(16).toString("hex")),
        hours: {
          create: [
            { session: "MORNING", weekdays: [0, 1, 2, 3, 4, 5, 6], startMinute: 540, endMinute: 780, maxPatients: 30 },
            { session: "EVENING", weekdays: [1, 2, 3, 4, 5, 6], startMinute: 1020, endMinute: 1200, maxPatients: 20 },
          ],
        },
      },
    }));
  }

  const now = today();
  const patients = [];
  for (const [index, [name, gender, age]] of PATIENTS.entries()) {
    patients.push(await db.patient.create({
      data: {
        name, gender, dobEstimated: true, phone: `90000000${String(index).padStart(2, "0")}`,
        dateOfBirth: dayToDb(`${Number(now.slice(0, 4)) - age}-01-15`),
        allergies: index === 1 ? "Penicillin" : null,
      },
    }));
  }

  const todayStatuses: AppointmentStatus[] = ["DONE", "DONE", "IN_CONSULTATION", "WAITING", "WAITING", "BOOKED"];
  for (let back = 6; back >= 0; back--) {
    const perDoctor = back === 0 ? 6 : 2 + ((back * 5) % 4);
    for (const [d, doctor] of doctors.entries()) {
      for (let i = 0; i < perDoctor; i++) {
        const index = back === 0 ? d * 6 + i : (back * 3 + d * 6 + i) % patients.length;
        const status = back === 0 ? todayStatuses[i] : i === 3 ? "NO_SHOW" : "DONE";
        const minutesAgo = (n: number) => new Date(Date.now() - back * 86_400_000 - n * 60_000);
        await db.appointment.create({
          data: {
            patientId: patients[index].id, doctorId: doctor.id, date: dayToDb(addDays(now, -back)),
            session: "MORNING", token: i + 1, status, reason: PATIENTS[index][3],
            arrivedAt: status === "BOOKED" || status === "NO_SHOW" ? null : minutesAgo(90 - i * 10),
            startedAt: status === "DONE" || status === "IN_CONSULTATION" ? minutesAgo(60 - i * 10) : null,
            finishedAt: status === "DONE" ? minutesAgo(50 - i * 10) : null,
          },
        });
      }
    }
  }
  await addBills(doctors, patients);
  console.log("Added 2 demo doctors, 12 demo patients, a price list, and a week of appointments and bills.");
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
