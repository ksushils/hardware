import type { PayoutProvider } from "./index";

/**
 * Stripe Connect (not built yet). To implement: create Express connected accounts for sellers
 * (onboardingUrl → account links), then send() = stripe.transfers.create({ amount, currency: "aed",
 * destination: account }) and return the transfer id as the reference. Needs STRIPE_SECRET_KEY with Connect enabled.
 */
export const stripeConnect: PayoutProvider = {
  id: "STRIPE_CONNECT",
  label: "Stripe Connect (coming later)",
  automatic: true,
  configured: () => false,
  async send() {
    return { ok: false, error: "Stripe Connect payouts are not set up yet. Use bank transfer." };
  },
};
