import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { v2 as cloudinary } from 'cloudinary'

// ---------------------------------------------------------------------------
// Reconcile a track's Cloudinary delivery type to its access level.
//
// Single source of truth for "is this song free or protected":
//   public  (plain 'upload' delivery)  = porch pick OR promo song OR on a $0 album
//   protected ('authenticated' delivery) = everything else  ← default
//
// It (1) recomputes the desired access from those rules, (2) updates
// tracks.track_access, and (3) converts the Cloudinary asset if its delivery
// type doesn't match (upload <-> authenticated, always with invalidate:true so
// the old cached URL dies). Idempotent — safe to call any number of times.
//
// Call after an upload, or after anything that changes free-set membership
// (porch picks, promos, album price). Auth: admin or the owning artist.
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

export async function POST(req: NextRequest) {
  try {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
    if (!token) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })
    const { data: { user }, error: authErr } = await db.auth.getUser(token)
    if (authErr || !user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })

    const { trackId } = await req.json().catch(() => ({}))
    if (!trackId) return NextResponse.json({ error: 'Missing track id.' }, { status: 400 })

    const { data: track } = await db
      .from('tracks')
      .select('id, artist_id, album_id, track_access, cloudinary_url, cloudinary_public_id, cloudinary_authenticated')
      .eq('id', trackId)
      .maybeSingle()
    if (!track) return NextResponse.json({ error: 'Track not found.' }, { status: 404 })

    // Authorization: admin or the owning artist.
    const { data: profile } = await db
      .from('profiles').select('role, artist_id').eq('id', user.id).maybeSingle()
    const isAdmin = profile?.role === 'admin'
    const isOwner = !!profile?.artist_id && profile.artist_id === track.artist_id
    if (!isAdmin && !isOwner) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 })

    // --- Recompute desired access from the free-set rule ---
    const [{ data: porchRow }, { count: promoCount }, { data: album }] = await Promise.all([
      db.from('site_settings').select('value').eq('key', 'porch_picks').maybeSingle(),
      db.from('promos').select('id', { count: 'exact', head: true }).eq('track_id', trackId).eq('status', 'published'),
      track.album_id
        ? db.from('albums').select('price').eq('id', track.album_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    let porchIds: string[] = []
    try { porchIds = porchRow?.value ? JSON.parse(porchRow.value) : [] } catch { porchIds = [] }
    const isPorch = porchIds.includes(trackId)
    const isPromo = (promoCount || 0) > 0
    const isFreeAlbum = album != null && Number((album as any).price) === 0
    const desired = (isPorch || isPromo || isFreeAlbum) ? 'public' : 'protected'

    if (track.track_access !== desired) {
      await db.from('tracks').update({ track_access: desired }).eq('id', trackId)
    }

    const publicId = track.cloudinary_public_id
    if (!publicId) {
      return NextResponse.json({ access: desired, action: 'noop', note: 'no cloudinary_public_id' })
    }

    // --- Reconcile Cloudinary delivery type to match desired access ---
    let action = 'noop'
    if (desired === 'protected' && !track.cloudinary_authenticated) {
      await cloudinary.uploader.rename(publicId, publicId, {
        resource_type: 'video', type: 'upload', to_type: 'authenticated', invalidate: true,
      })
      await db.from('tracks').update({ cloudinary_authenticated: true }).eq('id', trackId)
      action = 'protected'
    } else if (desired === 'public' && track.cloudinary_authenticated) {
      const r = await cloudinary.uploader.rename(publicId, publicId, {
        resource_type: 'video', type: 'authenticated', to_type: 'upload', invalidate: true,
      })
      await db.from('tracks').update({
        cloudinary_authenticated: false,
        cloudinary_url: (r as any).secure_url || track.cloudinary_url,
      }).eq('id', trackId)
      action = 'unprotected'
    }

    return NextResponse.json({ access: desired, action })
  } catch (err) {
    console.error('sync-access error:', (err as Error).message)
    return NextResponse.json({ error: 'Could not sync track access.' }, { status: 500 })
  }
}
