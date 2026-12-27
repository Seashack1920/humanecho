# Signed Delivery — Protecting the Paid Catalog

_Last updated: 2026-12-19_

## The goal in one line

Make "member-only" actually mean member-only: paid/member audio can only be
played by a logged-in subscriber (or the owner), via a short-lived URL that
expires and can't be replayed from a shared link or a scraped page. Free content
(porch picks, free albums, promos) stays on plain public URLs — it's meant to be
shared.

## Why today's setup leaks

Every one of the **360 audio files** is a Cloudinary **public `upload` asset**.
That means its URL (`res.cloudinary.com/dw6eudaur/video/upload/…`) is permanent
and unauthenticated — anyone with the URL plays or downloads the file forever,
subscriber or not. A shared playlist, a page's network tab, or a copied link all
expose it. Signing a *public* asset does nothing; it has to be converted to an
**authenticated** asset first.

### What we found (current state)

| Fact | Value | Implication |
|------|-------|-------------|
| Total audio files | 360 | all on Cloudinary |
| Delivery type | 360 × public `upload`, 0 authenticated | all currently open |
| Have `cloudinary_public_id` stored | 336 / 360 | **24 need backfill** before they can be signed |
| Published tracks | 252 | the rest are drafts (already hidden from anon via RLS) |
| `price` set | all 360 | price does NOT distinguish free vs paid |
| "Free" today | porch picks, free albums, promos, 3-free-plays | **no single flag exists — we must add one** |

## Target architecture

1. **A `track_access` flag** on tracks (and optionally albums), defaulting to
   `protected`. Free content is explicitly marked `public`. This one flag drives
   both the migration and the player.
2. **Authenticated Cloudinary assets** for everything marked `protected`. Their
   URLs move to the `/authenticated/` path, so their `cloudinary_url` is rewritten
   in the DB during migration.
3. **A server route — `/api/stream/[trackId]`** — that:
   - looks up the track,
   - if the track is `public`, returns its plain URL (no gate),
   - if `protected`, checks the caller is a subscriber/owner/admin (server-side,
     using the Supabase session), and if so **mints a short-lived signed URL**
     (Cloudinary token-based auth, e.g. 10-minute TTL) and returns it,
     else returns 403.
4. **The player asks the route for a URL at play time** instead of using the raw
   `cloudinary_url`. (We already do exactly this pattern for digital-product
   downloads via Supabase `createSignedUrl` — `app/api/product-download/route.ts`
   — so the shape is familiar.)

Net effect: a protected song is never exposed as a durable URL. A member gets a
keycard URL good for minutes; a non-member gets 403; a shared/scraped link dies
on expiry.

## Build stages

### Stage 0 — Groundwork (safe, reversible, no user-visible change)
- Add `track_access text default 'protected'` to `tracks` (+ `albums` if we want
  album-level control). Mark the known-free set as `public`:
  porch picks, tracks on free albums, promo songs.
- Backfill the **24 missing `cloudinary_public_id`** values (derivable from the
  existing URL).
- Add `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` to the server env (Vercel)
  if not already present. **Secret stays server-only.**

### Stage 1 — Signing route + player (safe; assets still public, so nothing breaks)
- Build `/api/stream/[trackId]` (logic above). While assets are still public it
  just returns working URLs — so we can ship and test it with zero risk.
- Switch the player / song pages / album pages / promo pages to fetch the URL
  from the route instead of reading `cloudinary_url` directly.
- Verify end-to-end: member plays fine, anon gets public tracks only.

### Stage 2 — The migration (the irreversible-ish step; do with a dry run)
- Script: for every track marked `protected`, call Cloudinary **rename** with
  `to_type: authenticated`, then write the new `/authenticated/` URL back to
  `tracks.cloudinary_url`.
- **Dry-run first** on a handful (e.g. 3 draft tracks) → confirm the route still
  serves them to a member and the public URL now 403s.
- Then run the full batch. Because the player already goes through the route
  (Stage 1), members never notice the URL change.
- Leave `public` tracks untouched.

### Stage 3 — Verify & close
- Confirm: a protected track's old `/upload/` URL is dead; its route URL works
  for a member and 403s for anon; free tracks still stream for everyone.
- Revisit the **playlist share** decision (see below) now that enforcement exists.

## Decisions needed before we start

1. **How to define the protected set.** Recommended default: **everything is
   `protected` except an explicit free list** (porch picks + designated free
   albums + promo songs). Safest — new uploads are locked unless you free them.
   Alternative: album-level flag so you free/lock a whole album at once.
2. **TTL for signed URLs.** 10 minutes is a sane default (long enough to play a
   song, short enough that a copied link is useless fast).
3. **Playlist sharing** (separate thread): once this is in, a shared playlist of
   protected songs can enforce "preview + subscribe" instead of being a free
   jukebox. Decide behavior then.

## Risks / notes
- The URL change in Stage 2 is why Stage 1 (route + player) must land first —
  so playback is decoupled from the raw URL before we move anything.
- `update_access_mode` is unreliable/possibly deprecated; the **rename-to-type**
  method is the supported path and is what the script uses.
- Owner uploads (subscriber-contributed songs) should default to `protected` too,
  which the Stage 0 default handles automatically.
- Free content keeps working with zero changes throughout.

## Rough effort
- Stage 0: ~1 sitting (schema + backfill + env).
- Stage 1: the bulk of the coding — route + wiring the player/pages + testing.
- Stage 2: the migration script + dry run + batch run.
- Stage 3: verification.

Realistic to land well before a February launch, and Stages 0–1 are safe to do
now without touching a single live file.
