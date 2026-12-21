/** All money is whole paise, so there are no decimal rounding surprises. */
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const formatMoney = (paise: number) => rupees.format(paise / 100);

/** "1250" or "1,250.50" to paise; null when it is not a valid amount. */
export function parseMoney(text: string): number | null {
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(text.replace(/[,\s₹]/g, ""));
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}

export const moneyToInput = (paise: number) => (paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2));
export const formatRate = (basisPoints: number) => `${basisPoints / 100}%`;

/** GST rates offered on the price list, in hundredths of a percent. */
export const GST_RATES = [0, 500, 1200, 1800, 2800, 4000] as const;
export const MAX_BILL_PAISE = 1_000_000_000; // one crore rupees

type Line = { quantity: number; unitPricePaise: number; gstRateBp: number };

/**
 * Used by the form for its preview and by the server for the real bill.
 * Prices include GST, so the tax is worked out from inside each line. The
 * discount is shared between lines by value, because it lowers the tax.
 */
export function calculateBill<T extends Line>(lines: T[], discountPaise: number, withGst: boolean) {
  const subtotalPaise = lines.reduce((sum, line) => sum + line.quantity * line.unitPricePaise, 0);
  let runningGross = 0;
  let sharedOut = 0;
  const items = lines.map((line) => {
    const gross = line.quantity * line.unitPricePaise;
    runningGross += gross;
    const sharedSoFar = subtotalPaise === 0 ? 0 : Number((BigInt(discountPaise) * BigInt(runningGross)) / BigInt(subtotalPaise));
    const discount = sharedSoFar - sharedOut;
    sharedOut = sharedSoFar;
    const totalPaise = gross - discount;
    const gstRateBp = withGst ? line.gstRateBp : 0;
    // CGST and SGST are equal halves, so round one half and double it.
    const half = Math.round((totalPaise * gstRateBp) / (10_000 + gstRateBp) / 2);
    return { ...line, gstRateBp, discountPaise: discount, taxPaise: half * 2, totalPaise };
  });
  return {
    items,
    subtotalPaise,
    taxPaise: items.reduce((sum, item) => sum + item.taxPaise, 0),
    totalPaise: subtotalPaise - discountPaise,
  };
}
