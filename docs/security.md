# Account security

## Two-factor authentication (2FA)

Anyone with an account (customers, sellers, staff) can turn on 2FA at **Account → Security**. It uses an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.

Turning it on:
1. Scan the QR code, or type the key.
2. Enter the 6-digit code to confirm.
3. Save the 10 recovery codes. They are shown once.

Signing in:
1. After a correct password, no session is created. The user gets a 5-minute signed `tr_2fa` cookie and is sent to `/login/verify`.
2. A correct app code or an unused recovery code creates the normal session.
3. A password reset also goes through this step.

### Making it mandatory

Admin → Settings → **Security**:

- **Require 2FA for staff.** Admin and staff accounts without 2FA are redirected to Account → Security before any admin page or admin action works.
- **Require 2FA for seller owners.** The same applies to the seller portal. Recommended once sellers receive scheduled payouts.

The page shows how many staff and sellers already have 2FA on. Turn it on for yourself first.

### Lost phone

- A user with a recovery code signs in with it, then turns 2FA off and on again (or creates new recovery codes).
- Otherwise:
  - **Staff accounts:** an admin resets the user's 2FA in Settings → Staff & permissions (**Reset 2FA**). This needs the Staff permission; only admins can reset admins.
  - **Sellers:** staff with the Sellers permission reset it on the seller's admin page.

  Verify the person's identity first. Resets are recorded in the activity log.

### Technical notes

- **Algorithm:** TOTP per RFC 6238. SHA-1, 30-second step, 6 digits, ±1 step allowed for clock drift, constant-time comparison. Implemented on `node:crypto` (`src/lib/totp.ts`) and tested against the RFC vectors.
- **Secret storage:** encrypted at rest with AES-256-GCM. The key is derived from `AUTH_SECRET` with HKDF.
  **Changing `AUTH_SECRET` invalidates every enrolled authenticator** (and all sessions). Users would have to be reset.
- **Recovery codes:** stored as sha256 hashes. Each works once.
- **Rate limits:** verification, setup and disable attempts are rate-limited per IP and per account.
- **Turning 2FA off:** needs the password and a current code.

## Seller compliance

- **Trade licence reminders.** The daily job (`/api/cron/sellers`) emails sellers whose licence expires within `marketplace.licenceReminderDays` (default 30), or has expired. Sellers get at most one email a week. Staff get one digest email.
- **Auto-pause on expiry** (optional). It suspends sellers whose licence has expired; their earned balance is not touched.
- **Admin views.** Admin → Sellers has a **Licence due** filter and badges on each seller. The admin home to-do list counts expiring licences, bank changes to review and payout batches waiting.
- **Renewal.** Updating the licence expiry on the seller page restarts the reminder cycle.
- **Bank-detail change controls:** see `docs/payouts.md`.
