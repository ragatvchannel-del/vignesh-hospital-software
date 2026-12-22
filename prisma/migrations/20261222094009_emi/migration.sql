-- CreateTable
CREATE TABLE "EmiPlan" (
    "id" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "paidBeforePaise" INTEGER NOT NULL,
    "financedPaise" INTEGER NOT NULL,
    "phone" TEXT,
    "note" TEXT,
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelReason" TEXT,
    "cancelledById" TEXT,
    "madeById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmiPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmiInstalment" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "dueOn" DATE NOT NULL,
    "amountPaise" INTEGER NOT NULL,

    CONSTRAINT "EmiInstalment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmiPlan_billId_idx" ON "EmiPlan"("billId");

-- CreateIndex
CREATE INDEX "EmiPlan_cancelledAt_idx" ON "EmiPlan"("cancelledAt");

-- CreateIndex
CREATE INDEX "EmiInstalment_dueOn_idx" ON "EmiInstalment"("dueOn");

-- CreateIndex
CREATE UNIQUE INDEX "EmiInstalment_planId_number_key" ON "EmiInstalment"("planId", "number");

-- AddForeignKey
ALTER TABLE "EmiPlan" ADD CONSTRAINT "EmiPlan_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmiPlan" ADD CONSTRAINT "EmiPlan_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmiPlan" ADD CONSTRAINT "EmiPlan_madeById_fkey" FOREIGN KEY ("madeById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmiInstalment" ADD CONSTRAINT "EmiInstalment_planId_fkey" FOREIGN KEY ("planId") REFERENCES "EmiPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

