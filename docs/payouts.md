# Seller payouts

Sellers are paid on a schedule, in batches that staff approve. Nothing is ever paid automatically.
The goal is to hold seller money no longer than needed. Only the rules below keep an available balance back.

## How money becomes payable

1. An order is delivered. The seller's earning goes onto their statement, held for `marketplace.holdDays` (default 14) to cover returns.
2. After the hold period the earning is **available**.
3. The payable amount is `min(available, total balance)`, minus the reserve and minus payouts already requested.
   Using the smaller of the two means a refund dated in the future can't be paid out first and clawed back later.

A seller is **left out** of a payout run (each reason is shown in Admin → Seller payouts → "Next payout run" and on the seller's page) when:

| Reason | Fix |
| --- | --- |
| Seller suspended or not approved | Reactivate the seller |
| Payout hold (staff set it, with a reason the seller sees) | Release the hold on the seller page |
| No IBAN | The seller adds one in Shop settings |
| Bank details not verified | Staff click **Mark bank details verified** on the seller page |
| Bank change pending | See "Bank-detail changes" below |
| Negative balance (refunds/adjustments exceeded earnings) | Recovered automatically from future earnings |
| Below minimum payout (`marketplace.minPayout`) | Rolls over to the next run |
| Already in an open batch | Finish or cancel that batch |

**Reserve.** Admin → Settings → Payouts sets a default reserve (% of the payable balance kept back). It defaults to 0.
A per-seller override is on the seller page. Use it for new or high-risk sellers.

## Payout runs (batches)

Admin → Sellers → Payouts.

1. **Draft.** On each payout day the daily job creates a DRAFT batch, for example `PB-261130-01`. Staff can also click **Create payout batch now**.
   The batch holds every eligible seller:
   - Payouts the seller already requested are folded in.
   - The rest of the payable balance is added as a "scheduled" payout.
   - The seller's bank details are snapshotted on each payout.
2. **Approve.** Approval re-checks every seller. Anyone put on hold, with a bank change, or whose IBAN changed since drafting is removed automatically and listed.
3. **Bank file.** Download a CSV or Excel file with one transfer per seller (beneficiary, IBAN, bank, amount, AED, reference `PB-… shop-slug`).
   Cells are protected against spreadsheet formula injection. Upload it to your bank's bulk payments, or pay each line manually.
4. **Mark paid** with the bank's bulk reference. Each payout:
   - becomes PAID;
   - gets one `PAYOUT` line on the seller statement;
   - gets one ledger journal (Dr Seller payable / Cr Payouts clearing);
   - sends one email to the seller.

   This step is idempotent. Retrying, double-clicking, or marking a payout paid individually as well never posts twice.

**Cancel or remove.** These work until a batch is paid:
- Removing a scheduled payout deletes it. The seller keeps the balance.
- Removing a seller's own request puts it back in the request queue.
- A batch with no payouts left is cancelled.

Single payout requests can still be approved, paid or rejected in the request table, as before.

## Schedule

Admin → Settings → Payouts & seller compliance:

- **Weekly / every two weeks / monthly / manual.** Monthly days 29–31 use the last day of short months.
- All dates are UAE time (UTC+4).
- **Draft automatically.** If this is off, the job does nothing and staff create batches by hand.

Cron (installed by `deploy/deploy.sh`), daily:

```
10 5 * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:PORT/api/cron/sellers
```

This runs licence reminders and, on payout days, drafts the batch. It creates at most one scheduled batch per day.
Staff get an email with a link to review the batch.

## Bank-detail changes

Changing the IBAN that money goes to is the main fraud risk on a marketplace, for example a stolen seller login.

- **First IBAN:** saved at once. Staff verify it, for example against a bank letter in the trade-licence name, before the first payout.
- **Changing only the bank name or account-holder label** (same IBAN): applied at once.
- **New IBAN:** becomes a pending change. The old IBAN stays in force and payouts pause. Then:
  1. A confirmation link goes to the seller's **login email** and their **current contact email**. Only a sha256 hash of the token is stored.
     Opening the link shows a button. Confirming needs a real click (POST), so email scanners that pre-open links can't confirm it.
  2. Staff are emailed. On the seller page they see the pending details, whether the seller confirmed, and when the cooldown ends (`payouts.bankChangeCooldownHours`, default 72).
  3. Staff can **Approve** only after confirmation **and** the cooldown. Approval applies the IBAN, marks it verified, takes the seller out of any unpaid batch (it carried the old IBAN) and emails the seller.
     **Reject** keeps the old account.
- Sellers can cancel a pending change from Shop settings.

## Providers

`src/lib/payoutProviders/` defines the interface: `configured()`, `onboardingUrl()`, `send()`. Today only **Bank transfer (bank file)** is active.

Stripe Connect and Tap are stubs that document what to build. They will plug into the same batches, holds, reserves and ledger. The provider moves the money and returns a reference.
Choosing a provider is a business decision (fees, AED settlement, seller onboarding/KYC).

## Deploying to an existing store

`scripts/backfill-bank-verified.ts` (run by `deploy.sh`, once) marks every seller who already had an IBAN as verified. Without it, existing sellers would drop out of the first payout run.
New IBANs added after that need staff verification.
