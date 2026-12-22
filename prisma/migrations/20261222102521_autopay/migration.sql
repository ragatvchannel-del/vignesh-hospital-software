-- CreateTable
CREATE TABLE "AutopayMandate" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "maxPaise" INTEGER NOT NULL,
    "reference" TEXT,
    "problem" TEXT,
    "madeById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "checkedAt" TIMESTAMPTZ(3),

    CONSTRAINT "AutopayMandate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutopayCharge" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT NOT NULL,
    "instalmentId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "scheduledOn" DATE NOT NULL,
    "status" TEXT NOT NULL,
    "failureReason" TEXT,
    "billPaymentId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AutopayCharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AutopayMandate_subscriptionId_key" ON "AutopayMandate"("subscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "AutopayMandate_code_key" ON "AutopayMandate"("code");

-- CreateIndex
CREATE INDEX "AutopayMandate_planId_idx" ON "AutopayMandate"("planId");

-- CreateIndex
CREATE INDEX "AutopayMandate_status_idx" ON "AutopayMandate"("status");

-- CreateIndex
CREATE UNIQUE INDEX "AutopayCharge_paymentId_key" ON "AutopayCharge"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "AutopayCharge_billPaymentId_key" ON "AutopayCharge"("billPaymentId");

-- CreateIndex
CREATE INDEX "AutopayCharge_mandateId_idx" ON "AutopayCharge"("mandateId");

-- CreateIndex
CREATE INDEX "AutopayCharge_instalmentId_idx" ON "AutopayCharge"("instalmentId");

-- AddForeignKey
ALTER TABLE "AutopayMandate" ADD CONSTRAINT "AutopayMandate_planId_fkey" FOREIGN KEY ("planId") REFERENCES "EmiPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutopayMandate" ADD CONSTRAINT "AutopayMandate_madeById_fkey" FOREIGN KEY ("madeById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutopayCharge" ADD CONSTRAINT "AutopayCharge_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "AutopayMandate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutopayCharge" ADD CONSTRAINT "AutopayCharge_instalmentId_fkey" FOREIGN KEY ("instalmentId") REFERENCES "EmiInstalment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutopayCharge" ADD CONSTRAINT "AutopayCharge_billPaymentId_fkey" FOREIGN KEY ("billPaymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

