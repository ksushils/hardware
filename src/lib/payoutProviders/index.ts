import "server-only";
import { manualBankTransfer } from "./manual";
import { stripeConnect } from "./stripeConnect";
import { tapPayouts } from "./tap";

/**
 * Payout provider interface. Today payouts are made by bank transfer from a bank file (MANUAL_BANK_TRANSFER).
 * Split-payment / payout providers (Stripe Connect, Tap Marketplace) plug in here later without changing
 * batches, holds, reserves or the ledger: a provider only moves the money and reports the reference back.
 */
export type ProviderTransfer = { payoutIds: string[]; sellerId: string; amount: number; currency: "AED"; iban: string; beneficiary: string; reference: string };
export type ProviderResult = { ok: true; reference: string } | { ok: false; error: string };

export interface PayoutProvider {
  id: "MANUAL_BANK_TRANSFER" | "STRIPE_CONNECT" | "TAP";
  label: string;
  /** Can this provider send money itself? (false = staff transfer from a bank file and mark paid) */
  automatic: boolean;
  /** Is it configured (API keys present)? */
  configured(): boolean;
  /** Seller onboarding link (connected account / sub-merchant), when the provider needs one. */
  onboardingUrl?(sellerId: string): Promise<string>;
  /** Send one transfer. Only called for automatic providers. */
  send?(t: ProviderTransfer): Promise<ProviderResult>;
}

const PROVIDERS: Record<PayoutProvider["id"], PayoutProvider> = {
  MANUAL_BANK_TRANSFER: manualBankTransfer,
  STRIPE_CONNECT: stripeConnect,
  TAP: tapPayouts,
};

export function getPayoutProvider(id: string | undefined): PayoutProvider {
  return PROVIDERS[(id as PayoutProvider["id"]) ?? "MANUAL_BANK_TRANSFER"] ?? manualBankTransfer;
}
export const allPayoutProviders = () => Object.values(PROVIDERS);
