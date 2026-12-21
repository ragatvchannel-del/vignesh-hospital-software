-- CreateEnum
CREATE TYPE "VisitMode" AS ENUM ('CLINIC', 'ONLINE');

-- CreateEnum
CREATE TYPE "OnlineBookingStatus" AS ENUM ('AWAITING_PAYMENT', 'CHECKING_PAYMENT', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BookingPayBy" AS ENUM ('GATEWAY', 'UPI', 'FREE');

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'ONLINE';

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "joinCode" TEXT,
ADD COLUMN     "mode" "VisitMode" NOT NULL DEFAULT 'CLINIC',
ADD COLUMN     "videoRoom" TEXT;

-- AlterTable
ALTER TABLE "HospitalSettings" ADD COLUMN     "onlineEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "onlineFeePaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "upiId" TEXT,
ADD COLUMN     "upiName" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "onlineConsult" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "OnlineBooking" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "gender" "Gender" NOT NULL,
    "age" INTEGER NOT NULL,
    "reason" TEXT,
    "doctorId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "session" "DaySession" NOT NULL,
    "feePaise" INTEGER NOT NULL,
    "status" "OnlineBookingStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "payBy" "BookingPayBy",
    "upiReference" TEXT,
    "gatewayOrderId" TEXT,
    "problem" TEXT,
    "patientId" TEXT,
    "appointmentId" TEXT,
    "billId" TEXT,
    "confirmedAt" TIMESTAMPTZ(3),
    "confirmedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnlineBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prescription" (
    "appointmentId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "advice" TEXT,
    "reviewInDays" INTEGER,
    "writtenById" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Prescription_pkey" PRIMARY KEY ("appointmentId")
);

-- CreateIndex
CREATE UNIQUE INDEX "OnlineBooking_code_key" ON "OnlineBooking"("code");

-- CreateIndex
CREATE UNIQUE INDEX "OnlineBooking_gatewayOrderId_key" ON "OnlineBooking"("gatewayOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "OnlineBooking_appointmentId_key" ON "OnlineBooking"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "OnlineBooking_billId_key" ON "OnlineBooking"("billId");

-- CreateIndex
CREATE INDEX "OnlineBooking_status_createdAt_idx" ON "OnlineBooking"("status", "createdAt");

-- CreateIndex
CREATE INDEX "OnlineBooking_phone_createdAt_idx" ON "OnlineBooking"("phone", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_code_key" ON "Prescription"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_joinCode_key" ON "Appointment"("joinCode");

-- AddForeignKey
ALTER TABLE "OnlineBooking" ADD CONSTRAINT "OnlineBooking_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnlineBooking" ADD CONSTRAINT "OnlineBooking_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnlineBooking" ADD CONSTRAINT "OnlineBooking_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnlineBooking" ADD CONSTRAINT "OnlineBooking_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_writtenById_fkey" FOREIGN KEY ("writtenById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

