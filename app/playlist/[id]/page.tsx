import type { Metadata } from 'next'
import { createClient } from '@supabase/supabase-js'
import PlaylistViewClient from './PlaylistViewClient'

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://humanechomusic.com').replace(/\/$/, '')

// Session-less server client for metadata fetches (see app/song/[id]/page.tsx).
function db() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } }
  )
}

// Open Graph / Twitter metadata so a shared playlist link renders as a rich card
// (cover + title) in iMessage, WhatsApp, Slack, X, etc. RLS only returns the row
// to anon when is_public = true, so an unshared playlist stays private here too.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const { data: pl } = await db()
    .from('playlists')
    .select('title, description, cover_url, hero_url, is_public')
    .eq('id', id)
    .maybeSingle()

  if (!pl || !pl.is_public) return { title: 'Human Echo' }

  const title = pl.title || 'A playlist'
  const description = pl.description || 'A playlist on Human Echo.'
  const cover = pl.cover_url || pl.hero_url || ''
  const url = `${SITE}/playlist/${id}`

  return {
    title: `${title} · Human Echo`,
    description,
    openGraph: {
      type: 'music.playlist',
      title, description, url,
      siteName: 'Human Echo',
      images: cover ? [{ url: cover }] : undefined,
    },
    twitter: {
      card: cover ? 'summary_large_image' : 'summary',
      title, description,
      images: cover ? [cover] : undefined,
    },
  }
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <PlaylistViewClient id={id} />
}
