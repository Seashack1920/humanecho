import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { v2 as cloudinary } from 'cloudinary'

// ---------------------------------------------------------------------------
// Signed delivery endpoint for audio.
//
// Returns a playable URL for a track, deciding by `track_access`:
//   • public    → the plain Cloudinary URL (porch picks, promo songs, $0 albums).
//   • protected → only for a subscriber / the owning artist / an admin, and once
//                 the asset has been converted to Cloudinary `authenticated`
//                 delivery, a SIGNED URL. A random visitor, a scraped link, or a
//                 shared playlist can't stream it.
//
// The caller's identity comes from their Supabase JWT (Authorization: Bearer),
// never from a client-supplied id. Mirrors app/api/stream auth of
// app/api/product-download/route.ts.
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

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ trackId: string }> },
) {
  try {
    const { trackId } = await params
    if (!trackId) {
      return NextResponse.json({ error: 'Missing track id.' }, { status: 400 })
    }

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
      return NextResponse.json({ url: track.cloudinary_url, access: 'public' })
    }

    // --- Protected: must be a subscriber, the owning artist, or an admin. ---
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
    if (!token) {
      return NextResponse.json({ error: 'Members only.' }, { status: 401 })
    }

    const { data: { user }, error: authErr } = await db.auth.getUser(token)
    if (authErr || !user) {
      return NextResponse.json({ error: 'Members only.' }, { status: 401 })
    }

    const { data: profile } = await db
      .from('profiles')
      .select('is_subscriber, role, artist_id')
      .eq('id', user.id)
      .maybeSingle()

    const isSubscriber = !!profile?.is_subscriber
    const isAdmin = profile?.role === 'admin'
    const isOwner = !!profile?.artist_id && profile.artist_id === track.artist_id

    if (!isSubscriber && !isAdmin && !isOwner) {
      return NextResponse.json({ error: 'This song is for members.' }, { status: 403 })
    }

    // Authorized. If the asset hasn't been converted to authenticated delivery
    // yet (migration still pending), serve the plain URL — the app-layer gate
    // above still applies. Once converted, serve a signed URL.
    if (!track.cloudinary_authenticated) {
      return NextResponse.json({ url: track.cloudinary_url, access: 'protected', signed: false })
    }

    const publicId = track.cloudinary_public_id
    if (!publicId) {
      // No public_id to sign with — fall back to the stored URL for an authorized user.
      return NextResponse.json({ url: track.cloudinary_url, access: 'protected', signed: false })
    }

    const signedUrl = cloudinary.url(publicId, {
      resource_type: 'video',           // Cloudinary stores audio as the video resource type
      type: 'authenticated',
      secure: true,
      sign_url: true,
      format: formatFromUrl(track.cloudinary_url),
    })

    return NextResponse.json({ url: signedUrl, access: 'protected', signed: true })
  } catch (err) {
    console.error('stream route error:', (err as Error).message)
    return NextResponse.json({ error: 'Could not prepare playback.' }, { status: 500 })
  }
}
