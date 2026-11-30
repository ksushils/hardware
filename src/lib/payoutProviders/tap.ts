import type { PayoutProvider } from "./index";

/**
 * Tap Payments marketplace (not built yet). To implement: register each seller as a Tap sub-merchant
 * ("destinations"), then either split at charge time (destinations on the charge) or send() a transfer,
 * returning Tap's id as the reference. Needs TAP_SECRET_KEY.
 */
export const tapPayouts: PayoutProvider = {
  id: "TAP",
  label: "Tap Payments (coming later)",
  automatic: true,
  configured: () => false,
  async send() {
    return { ok: false, error: "Tap payouts are not set up yet. Use bank transfer." };
  },
};
