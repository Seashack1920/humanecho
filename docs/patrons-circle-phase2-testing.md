# The Patron's Circle — Phase 2 testing & go-live

Phase 2 adds reward-based **patron checkout** (keep-what-you-raise, charge immediately,
$5–$10,000, account-first). It is **OFF everywhere by default** and must be exercised in
**test mode** before real money is ever enabled.

## The two flags (both must be set to turn checkout on)

| Env var | Where | Purpose |
|---|---|---|
| `PATRON_CHECKOUT` | server | Gates the `/api/patrons/checkout` route. `on`/`test`/`live` = enabled. Unset = off. |
| `NEXT_PUBLIC_PATRON_CHECKOUT` | client | Reveals the pledge form on the public page. `on` = shown. |

Per-campaign, you also tick **"Accept patron support"** in the admin (`funding_enabled`).
All three must be true for a visitor to pledge. The public page falls back to the Follow
path whenever checkout is off.

> ⚠️ **Production uses your LIVE Stripe keys** (for subscriptions). So enabling these flags
> *in production* means **real money**. Keep them unset in production until go-live is
> approved. Do all testing below in **local dev or a Vercel Preview** with **Stripe TEST keys**.

## Test-mode walkthrough (local or preview, TEST keys)

1. In the test environment set:
   - `STRIPE_SECRET_KEY=sk_test_…`, and a test `STRIPE_WEBHOOK_SECRET=whsec_…`
   - `PATRON_CHECKOUT=test`
   - `NEXT_PUBLIC_PATRON_CHECKOUT=on`
2. Forward webhooks to your local server:
   ```bash
   stripe listen --forward-to localhost:3000/api/stripe/webhook
   ```
   (Use the `whsec_…` it prints as `STRIPE_WEBHOOK_SECRET`.)
3. In `/admin/crowdfunding`, open a campaign → set **Status = Published** and tick
   **Accept patron support** → Save.
4. Visit `/patrons/<slug>`, pick an amount/tier, **Become a patron** → Stripe test
   checkout → card `4242 4242 4242 4242`, any future expiry, any CVC, any ZIP.
5. Confirm the webhook recorded it:
   - progress bar + "N patrons" update on the campaign page,
   - the pledge shows in **My Patron's Studio** and the **admin contribution ledger**,
   - a reward entitlement was granted (if a tier was chosen).
6. **Refund test:** refund the payment in the Stripe (test) dashboard → the
   `charge.refunded` webhook marks the contribution refunded, revokes the entitlement, and
   the progress total reconciles down.

### What's verified by design
- Route refuses when the flag is off, and re-validates amount, campaign/milestone/reward
  server-side (never trusts the client).
- Webhook is **idempotent**: totals are recomputed from the ledger (succeeded
  contributions), so retries / out-of-order / duplicate events can't double-count.
- Money stored in integer cents; financial vs. follow/entitlement state kept separate.

## Go-live checklist (real money — later, with your approval)

1. **Lawyer pass:** reward/refund/cancellation terms, "not an investment or donation"
   language, campaign representations. (Same review we flagged for rights/DMCA.)
2. **Confirm Stripe** is fine with reward-based crowdfunding on your account (it is for
   rewards — unlike equity).
3. Finalize real campaign copy, goals, dates, reward fulfillment plan.
4. In **production**, set `PATRON_CHECKOUT=on` + `NEXT_PUBLIC_PATRON_CHECKOUT=on` (live
   Stripe keys are already present), tick **Accept patron support** on the campaign, and
   **Publish**. Do a 1-dollar live smoke test, then refund it.
5. To pause fundraising at any time: unset the flags (instant kill-switch) or untick the
   campaign.
