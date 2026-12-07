import { BillingCurrency } from "../types";

export function formatMinorCurrency(
  amountMinor: number,
  currency: BillingCurrency
): string {
  const major = amountMinor / 100;
  if (currency === "INR") {
    const hasPaise = amountMinor % 100 !== 0;
    return `₹${major.toLocaleString("en-IN", {
      minimumFractionDigits: hasPaise ? 2 : 0,
      maximumFractionDigits: 2,
    })}`;
  }
  return `$${major.toFixed(2)}`;
}
