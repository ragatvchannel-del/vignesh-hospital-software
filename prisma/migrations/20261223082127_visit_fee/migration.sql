-- CreateEnum
CREATE TYPE "VisitFeeStatus" AS ENUM ('UNPAID', 'CHECKING', 'PAID', 'WAIVED');

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "feeOrderId" TEXT,
ADD COLUMN     "feePaise" INTEGER,
ADD COLUMN     "feeProblem" TEXT,
ADD COLUMN     "feeStatus" "VisitFeeStatus",
ADD COLUMN     "feeUtr" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_feeUtr_key" ON "Appointment"("feeUtr");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_feeOrderId_key" ON "Appointment"("feeOrderId");

