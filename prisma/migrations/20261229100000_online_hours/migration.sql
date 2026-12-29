-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "joinDevice" TEXT;

-- CreateTable
CREATE TABLE "OnlineHours" (
    "doctorId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "session" "DaySession" NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "maxPatients" INTEGER NOT NULL,

    CONSTRAINT "OnlineHours_pkey" PRIMARY KEY ("doctorId","date","session")
);

-- AddForeignKey
ALTER TABLE "OnlineHours" ADD CONSTRAINT "OnlineHours_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
