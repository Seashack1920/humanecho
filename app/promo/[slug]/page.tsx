import type { Metadata } from 'next'
import { createClient } from '@supabase/supabase-js'
import PromoPage from './PromoPage'

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://humanechomusic.com').replace(/\/$/, '')

// Session-less server client for metadata fetches (see app/song/[id]/page.tsx).
function db() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } }
  )
}

// Open Graph / Twitter metadata so a shared promo link renders as a rich card
// (cover art + title + artist) in iMessage, WhatsApp, Slack, X, etc.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const { data: promo } = await db()
    .from('promos')
    .select('headline, blurb, cover_url, track_id, status')
    .eq('slug', slug)
    .eq('status', 'published')
    .maybeSingle()

  if (!promo) return { title: 'Human Echo' }

  const { data: track } = await db()
    .from('tracks')
    .select('title, track_image_url, tagline, album_id, artist_id')
    .eq('id', promo.track_id)
    .maybeSingle()

  let artistName = ''
  if (track?.artist_id) {
    const { data: artist } = await db().from('artists').select('name').eq('id', track.artist_id).maybeSingle()
    artistName = artist?.name || ''
  }

  let cover = promo.cover_url || track?.track_image_url || ''
  if (!cover && track?.album_id) {
    const { data: album } = await db().from('albums').select('cover_url').eq('id', track.album_id).maybeSingle()
    cover = album?.cover_url || ''
  }

  const songTitle = track?.title || 'A song'
  const title = promo.headline || (artistName ? `${songTitle} — ${artistName}` : songTitle)
  const description = promo.blurb || track?.tagline
    || (artistName ? `Listen to ${songTitle} by ${artistName} on Human Echo.` : `Listen on Human Echo.`)
  const url = `${SITE}/promo/${slug}`

  return {
    title: `${title} · Human Echo`,
    description,
    openGraph: {
      type: 'music.song',
      title,
      description,
      url,
      siteName: 'Human Echo',
      images: cover ? [{ url: cover }] : undefined,
    },
    twitter: {
      card: cover ? 'summary_large_image' : 'summary',
      title,
      description,
      images: cover ? [cover] : undefined,
    },
  }
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <PromoPage slug={slug} />
}
