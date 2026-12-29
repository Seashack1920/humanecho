import type { Metadata } from 'next'
import { createClient } from '@supabase/supabase-js'
import PatronCampaignClient from './PatronCampaignClient'

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://humanechomusic.com').replace(/\/$/, '')

// Session-less server client for metadata only. RLS returns the row to anon
// only when status = 'published', so draft campaigns stay private here too.
function db() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } }
  )
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const { data: c } = await db()
    .from('patron_campaigns')
    .select('title, subtitle, synopsis, cover_url, status')
    .eq('slug', slug)
    .maybeSingle()

  if (!c || c.status !== 'published') return { title: 'The Patron\u2019s Circle \u00b7 Human Echo' }

  const title = c.title || 'A production'
  const description = c.subtitle || c.synopsis || 'An original work in the making on Human Echo.'
  const cover = c.cover_url || ''
  const url = `${SITE}/patrons/${slug}`

  return {
    title: `${title} \u00b7 The Patron\u2019s Circle`,
    description,
    openGraph: { type: 'website', title, description, url, siteName: 'Human Echo', images: cover ? [{ url: cover }] : undefined },
    twitter: { card: cover ? 'summary_large_image' : 'summary', title, description, images: cover ? [cover] : undefined },
  }
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <PatronCampaignClient slug={slug} />
}
