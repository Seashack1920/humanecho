import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { v2 as cloudinary } from 'cloudinary'

// ---------------------------------------------------------------------------
// Signed delivery endpoint for audio.
//
// Returns a playable URL for a track, deciding by `track_access`:
//   • public    → the plain Cloudinary URL (porch picks, promo songs, $0 albums).
//   • protected → a SIGNED URL only for an AUTHORIZED caller; everyone else 401/403.
//                 A random visitor or a scraped link can't stream it.
//
// Authorized means ANY of:
//   • a subscriber / the owning artist / an admin (identity from the Supabase JWT
//     in Authorization: Bearer — never a client-supplied id), OR
//   • the track sits on a SHARED playlist the caller is viewing, proven server-side:
//       ?pl=<playlistId>   the track is on that playlist AND the playlist is_public
//                          (personal shareable playlists).
//       ?radio=<slug>      the track is an item on that published specialty album /
//                          DJ show, and the show is public:
//                            open  → any track on the show plays;
//                            gated → preview items play for all; the rest need the
//                                    he_radio_<slug> unlock cookie (set after the
//                                    visitor gives their email at the gate).
//     These grants are the one way a protected track streams to an anonymous
//     visitor, and only ever the specific tracks on that shared page.
//
// Mirrors app/api/stream auth of app/api/product-download/route.ts.
// ---------------------------------------------------------------------------

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
  process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-key',
  { auth: { persistSession: false } },
)

cloudinary.config({
  cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
})

// Pull the file extension (mp3/wav/m4a…) out of the stored delivery URL so the
// signed URL points at the same format.
function formatFromUrl(url: string): string | undefined {
  const m = /\.([a-z0-9]+)(?:\?.*)?$/i.exec(url || '')
  return m ? m[1].toLowerCase() : undefined
}

// Slugify a requested download filename (no extension — Cloudinary appends the
// asset's format). Falls back to "track".
function attachmentName(raw?: string | null): string {
  return (raw || 'track').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'track'
}

// For a PUBLIC (unsigned /upload/) asset, insert the fl_attachment delivery flag
// so the browser downloads the original file instead of streaming it.
function withAttachment(url: string, name: string): string {
  if (url.includes('/upload/') && url.includes('res.cloudinary.com')) {
    if (/\/upload\/fl_attachment/.test(url)) return url
    return url.replace('/upload/', `/upload/fl_attachment:${name}/`)
  }
  return url
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ trackId: string }> },
) {
  try {
    const { trackId } = await params
    if (!trackId) {
      return NextResponse.json({ error: 'Missing track id.' }, { status: 400 })
    }

    // ?download=1 → return a URL that downloads the file (attachment) rather than
    // one meant for the <audio> player. ?name= sets the saved filename.
    const wantsDownload = req.nextUrl.searchParams.get('download') === '1'
    const dlName = attachmentName(req.nextUrl.searchParams.get('name'))

    const { data: track } = await db
      .from('tracks')
      .select('id, status, track_access, cloudinary_url, cloudinary_public_id, cloudinary_authenticated, artist_id')
      .eq('id', trackId)
      .maybeSingle()

    if (!track || !track.cloudinary_url) {
      return NextResponse.json({ error: 'Track not found.' }, { status: 404 })
    }

    // Public content streams to anyone — porch picks, promo songs, $0 albums.
    if (track.track_access === 'public') {
      const url = wantsDownload ? withAttachment(track.cloudinary_url, dlName) : track.cloudinary_url
      return NextResponse.json({ url, access: 'public' })
    }

    // --- Protected: find any grant that authorizes this stream. ---
    let authorized = false

    // (a) Shared personal playlist: the track is on a public playlist.
    //     Two plain lookups (no FK-join embed, which PostgREST won't resolve here).
    const plId = req.nextUrl.searchParams.get('pl')
    if (plId) {
      const { data: pl } = await db
        .from('playlists')
        .select('id')
        .eq('id', plId)
        .eq('is_public', true)
        .maybeSingle()
      if (pl) {
        const { data: row } = await db
          .from('playlist_tracks')
          .select('id')
          .eq('playlist_id', plId)
          .eq('track_id', trackId)
          .maybeSingle()
        if (row) authorized = true
      }
    }

    // (b) Shared specialty album / DJ show.
    const radioSlug = (req.nextUrl.searchParams.get('radio') || '').toLowerCase().replace(/[^a-z0-9-]/g, '')
    if (!authorized && radioSlug) {
      const { data: show } = await db
        .from('radio_playlists')
        .select('id, status, access_mode, expires_at')
        .eq('slug', radioSlug)
        .maybeSingle()
      const publicShow = show && show.status === 'published' &&
        (show.access_mode === 'gated' || show.access_mode === 'open')
      const notExpired = !show?.expires_at || new Date(show.expires_at) > new Date()
      if (publicShow && notExpired) {
        const { data: item } = await db
          .from('radio_playlist_items')
          .select('is_preview')
          .eq('playlist_id', show!.id)
          .eq('track_id', trackId)
          .eq('item_type', 'track')
          .maybeSingle()
        if (item) {
          if (show!.access_mode === 'open') authorized = true
          else if (item.is_preview) authorized = true           // gated: free preview song
          else if (req.cookies.get(`he_radio_${radioSlug}`)?.value === '1') authorized = true // unlocked by email
        }
      }
    }

    // (c) A subscriber, the owning artist, or an admin (identity from the JWT).
    if (!authorized) {
      const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
      if (token) {
        const { data: { user }, error: authErr } = await db.auth.getUser(token)
        if (!authErr && user) {
          const { data: profile } = await db
            .from('profiles')
            .select('is_subscriber, role, artist_id')
            .eq('id', user.id)
            .maybeSingle()
          if (profile?.is_subscriber || profile?.role === 'admin' ||
              (!!profile?.artist_id && profile.artist_id === track.artist_id)) {
            authorized = true
          }
        }
      }
    }

    if (!authorized) {
      return NextResponse.json({ error: 'This song is for members.' }, { status: 403 })
    }

    // Authorized. If the asset hasn't been converted to authenticated delivery
    // yet (migration still pending), serve the plain URL — the app-layer gate
    // above still applies. Once converted, serve a signed URL.
    const publicId = track.cloudinary_public_id
    if (!track.cloudinary_authenticated || !publicId) {
      const url = wantsDownload ? withAttachment(track.cloudinary_url, dlName) : track.cloudinary_url
      return NextResponse.json({ url, access: 'protected', signed: false })
    }

    const signedUrl = cloudinary.url(publicId, {
      resource_type: 'video',           // Cloudinary stores audio as the video resource type
      type: 'authenticated',
      secure: true,
      sign_url: true,
      format: formatFromUrl(track.cloudinary_url),
      // For a download, sign the attachment flag INTO the URL so an authenticated
      // asset is delivered as a file download (not a broken /upload/ link).
      ...(wantsDownload ? { flags: `attachment:${dlName}` } : {}),
    })

    return NextResponse.json({ url: signedUrl, access: 'protected', signed: true })
  } catch (err) {
    console.error('stream route error:', (err as Error).message)
    return NextResponse.json({ error: 'Could not prepare playback.' }, { status: 500 })
  }
}
