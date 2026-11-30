import type { PayoutProvider } from "./index";

/** Default: staff export the batch's bank file, make the transfers in online banking, then mark the batch paid. */
export const manualBankTransfer: PayoutProvider = {
  id: "MANUAL_BANK_TRANSFER",
  label: "Bank transfer (export bank file)",
  automatic: false,
  configured: () => true,
};
