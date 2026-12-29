import type { Metadata } from 'next'
import { createClient } from '@supabase/supabase-js'
import RadioShowClient from './RadioShowClient'

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://humanechomusic.com').replace(/\/$/, '')

function db() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } }
  )
}

// Rich OG card for a shared specialty-album / DJ-show link.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const { data: show } = await db()
    .from('radio_playlists')
    .select('title, description, cover_url, status, access_mode')
    .eq('slug', slug)
    .maybeSingle()

  // Only published, public shows get a rich card.
  if (!show || show.status !== 'published' || show.access_mode === 'members') return { title: 'Human Echo' }

  const title = show.title || 'A show'
  const description = show.description || 'A specialty album on Human Echo.'
  const cover = show.cover_url || ''
  const url = `${SITE}/radio/${slug}`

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

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <RadioShowClient slug={slug} />
}
