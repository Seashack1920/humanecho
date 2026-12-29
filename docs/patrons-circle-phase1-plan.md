# The Patron's Circle — Phase 1 Plan (public experience + admin, NO money)

> **For sign-off before any code is written.** Phase 1 builds the entire public
> Patron's Circle and its admin, seeded with Moonrise High and the film series as
> drafts — with **zero payment capability**. Live checkout is feature-flagged OFF and
> no Stripe/contribution code ships in this phase. Real money is a later phase gated on
> your explicit approval + legal/processor review.
>
> Derived from `HUMAN_ECHO_CROWDFUNDING_INTEGRATION.md` (The Patron's Circle brief),
> adapted to the actual repo. Reward-based patronage only — never framed as investment
> or charity.

---

## 1. Principles for Phase 1

- **No money moves.** No checkout, no Stripe calls, no contributions/ledger tables. The
  "Become a patron" action shows the reward tiers read-only and a *"Patron support opens
  soon — follow to be notified"* state.
- **Two feature flags, both off:** a per-campaign `funding_enabled` (brief's explicit
  per-campaign switch) and a global `PATRON_CHECKOUT_LIVE` env (default `false`). Phase 1
  renders the Follow path regardless.
- **Drafts never public.** Public can see only `status = 'published'` campaigns; RLS
  enforces it, not just the UI.
- **Reuse the existing stack** — Supabase, `@/lib/supabase`, `useCurrentUser`, Cloudinary,
  Resend, the site's design tokens and `Header.js` / `Footer.tsx` / `AppShell.tsx`.
- **Platform-owned only.** Every campaign is `owner_type = 'platform'`; the schema carries
  a nullable `owner_artist_id` so artist campaigns drop in later with no rebuild.

## 2. Routes

| Route | File | Access | Phase-1 function |
|---|---|---|---|
| `/patrons` | `app/patrons/page.tsx` | Public | Landing: "Bring it to life" hero, "Works in the making" cards (published only), Explore / Follow actions |
| `/patrons/[slug]` | `app/patrons/[slug]/page.tsx` (+ client) | Public when published | Campaign page: synopsis, creative vision, production journey (milestone timeline), current-milestone panel, journal, Follow + (read-only) tiers |
| `/patrons/studio` | `app/patrons/studio/page.tsx` | Authenticated | My Patron's Studio: followed projects (contributions/rewards sections show "coming with patronage") |
| `/admin/crowdfunding` | `app/admin/crowdfunding/page.tsx` | Admin (auto-guarded) | Campaign builder: campaigns, milestones, rewards, journal, follower counts |

Nav: add **"Patron's Circle" → `/patrons`** to `components/Header.js` and the Explore
column in `components/Footer.tsx`. Allowlist `/patrons` in `middleware.ts` (both gate
modes) so published pages are shareable before launch; drafts stay protected by RLS.
`AppShell.tsx` keeps normal Header/Footer chrome for `/patrons` (part of the site, in nav).

## 3. Lean schema (6 tables — additive migration)

All `patron_` prefixed, money in integer **minor units** (cents), UTC timestamps.
`raised_minor` columns exist but stay `0` in Phase 1 (populated by Phase 2's verified
ledger — never seeded with sample balances).

1. **`patron_campaigns`** — `id, slug (unique), kind ('musical'|'film'|'other'), title,
   subtitle, synopsis, vision, cover_url, trailer_url, content_origin, status
   ('draft'|'published'|'closed') default 'draft', funding_enabled bool default false,
   owner_type default 'platform', owner_artist_id (nullable), policy_version, published_at,
   created_at`
2. **`patron_milestones`** — `id, campaign_id fk, position int, title, description,
   goal_minor int, currency default 'usd', status
   ('upcoming'|'active'|'funded'|'completed'|'cancelled'), is_current bool, deliverable,
   raised_minor int default 0, opens_at, closes_at, created_at`
3. **`patron_rewards`** — `id, campaign_id fk, milestone_id (nullable), title, description,
   min_minor int, perks text[], capacity int (nullable), claimed int default 0,
   fulfillment_type ('digital'|'manual'|'none'), position, status ('active'|'hidden'),
   created_at`
4. **`patron_follows`** — `id, user_id fk, campaign_id fk, notify bool default true,
   created_at` · UNIQUE `(user_id, campaign_id)`
5. **`patron_journal_posts`** — `id, campaign_id fk, milestone_id (nullable), title, body,
   media jsonb, audience ('public'|'patron') default 'public', status
   ('draft'|'published') default 'draft', published_at, author_id, created_at`
6. **`patron_audit_log`** (light) — `id, actor_id, action, entity, entity_id, meta jsonb,
   created_at` — records admin create/publish actions from day one.

**Deferred to Phase 2+** (not built now): `patron_contributions`, `patron_payment_events`,
`patron_refunds`, `patron_entitlements`, `patron_fulfillments`, `patron_recognition`,
`patron_budget_items`, `patron_scenes`.

### RLS

- `patron_campaigns`: public SELECT `where status = 'published'`; all writes `is_admin()`.
- `patron_milestones` / `patron_rewards`: public SELECT where parent campaign published;
  writes `is_admin()`.
- `patron_journal_posts`: public SELECT where parent published **and** `status='published'`
  **and** `audience='public'` (patron-only gating arrives with Phase 2 entitlements);
  writes `is_admin()`.
- `patron_follows`: user SELECT/INSERT/DELETE their **own** rows (`auth.uid() = user_id`);
  admin SELECT for counts.
- `patron_audit_log`: `is_admin()` only.

## 4. Admin flow (`/admin/crowdfunding`)

- **Campaigns list** → create / edit / preview / publish-unpublish / close.
- **Campaign editor:** slug, kind, title, subtitle, synopsis, creative vision, cover +
  trailer (Cloudinary), content-origin (so the AI-assisted film carries your disclosure
  mark), status, and the per-campaign `funding_enabled` switch (stays off in Phase 1).
- **Milestones:** add/reorder (position), title, description, goal, deliverable, status,
  mark one `is_current`.
- **Rewards:** add/reorder tiers — title, min amount, perks, optional capacity,
  fulfillment type. (Display only in Phase 1; no claiming.)
- **Journal:** draft/preview/publish posts, public vs patron-only (public rendered in
  Phase 1; patron-only stored and admin-previewable, gated live in Phase 2).
- **Followers:** per-campaign follower count (no private data beyond counts).

## 5. Public experience

- **`/patrons` landing** — hero "Bring it to life"; "Works in the making" cards (published
  campaigns): cover, title, medium, one-line synopsis, current phase, and — because
  funding is off — a **Follow** action + "Patron support opening soon" rather than a live
  progress bar. "Explore project" → campaign page.
- **`/patrons/[slug]` campaign** — story column (synopsis, "Our creative vision", "The
  production journey" milestone timeline with completed/current/upcoming states, "From the
  studio" journal) + a sticky side panel. Panel in Phase 1: current milestone, goal, and
  since `funding_enabled=false`, **"Patron support opens soon — Follow to be notified"**
  with the reward tiers shown read-only beneath. Follow requires sign-in (redirect to
  `/login`, return to the campaign).
- **`/patrons/studio`** — authenticated dashboard: followed productions with
  follow/unfollow + a notify toggle; a clearly-labeled empty "Your patronage & rewards
  will appear here" section. No access to the music catalog is granted (subscription stays
  fully separate).

## 6. Seed data (drafts, raised = $0)

Two **draft** campaigns from the brief's canon, for you to edit — **no real balances**:

- **Moonrise High** (`moonrise-high`, musical) — synopsis + vision from the brief;
  milestones: *Musical development → The Workshop ($15,000, current) → Staged reading →
  Showcase → Live production*. Sample reward tiers as placeholders.
- **Original Film Series** (`film-series`, film, AI-assisted) — milestones: *World building
  → Proof of Concept ($8,000, current) → Pilot → Series → Premiere*.

Goals come from the brief's figures as **draft targets you confirm before publish**; every
`raised_minor` is `0`. Nothing is published until you say so.

## 7. Files this phase touches

- **New:** the 4 public/admin route files above (+ their client components), one Supabase
  migration, one seed migration.
- **Edited:** `components/Header.js` (nav item), `components/Footer.tsx` (link),
  `middleware.ts` (allowlist `/patrons`, bump gate marker), `components/AppShell.tsx`
  (confirm `/patrons` gets normal chrome — likely no change needed).
- **Untouched:** all Stripe code, subscriptions, the music catalog, existing admin.

## 8. Explicitly NOT in Phase 1

Any payment/checkout · contributions & ledger · reward claiming/fulfillment · patron-only
journal gating · public recognition · Sponsor a Scene · budget-item transparency ·
financial reporting. All of these are Phase 2+ and come with the live-payment gate.

## 9. Decisions to confirm before I build

1. **Design look** — live inside the existing teal/ivory design system with a warmer gold
   accent scoped to patron pages (my recommendation), or go full cinematic navy/gold per
   the prototype?
2. **Admin route name** — `/admin/crowdfunding` (matches the brief) or `/admin/patrons`?
3. **Public URL** — `/patrons` (brief's choice) — good, or prefer `/patrons-circle` or
   `/circle`?
4. **Seed goals** — seed `$15,000` / `$8,000` as editable draft targets, or leave goals
   blank for you to fill?
5. **Funding model** (needed later, not now) — still recommending keep-what-you-raise +
   charge immediately for the eventual Phase 2.

Once you've signed off (and dropped in the prototype HTML if you want its look matched),
I'll build Phase 1 end-to-end: migration + RLS, the four routes, nav + gating, and the two
seeded drafts — all with money firmly off.
