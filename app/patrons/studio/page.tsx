'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useCurrentUser } from '@/lib/useCurrentUser'
import { PATRON_GOLD, kindLabel } from '@/lib/patrons'

type Followed = { id: string; slug: string; kind: string; title: string; subtitle: string | null; cover_url: string | null }

export default function PatronStudio() {
  const router = useRouter()
  const { loading: authLoading, signedIn, user } = useCurrentUser()
  const [loading, setLoading] = useState(true)
  const [followed, setFollowed] = useState<Followed[]>([])

  useEffect(() => {
    if (authLoading) return
    if (!signedIn || !user) { setLoading(false); return }
    ;(async () => {
      const { data: follows } = await supabase.from('patron_follows').select('campaign_id').eq('user_id', user.id)
      const ids = (follows || []).map(f => f.campaign_id)
      if (ids.length === 0) { setFollowed([]); setLoading(false); return }
      const { data: cs } = await supabase
        .from('patron_campaigns')
        .select('id, slug, kind, title, subtitle, cover_url')
        .in('id', ids)
      setFollowed((cs || []).map((c: any) => ({ id: c.id, slug: c.slug, kind: c.kind, title: c.title, subtitle: c.subtitle, cover_url: c.cover_url })))
      setLoading(false)
    })()
  }, [authLoading, signedIn, user])

  if (authLoading || loading) {
    return <div style={{ maxWidth: '720px', margin: '0 auto', padding: '120px 48px', color: 'var(--text-muted)', fontFamily: 'DM Sans, sans-serif' }}>Loading…</div>
  }

  if (!signedIn) {
    return (
      <div style={{ maxWidth: '560px', margin: '0 auto', padding: '120px 48px', textAlign: 'center', fontFamily: 'DM Sans, sans-serif' }}>
        <div style={{ fontSize: '12px', letterSpacing: '0.2em', textTransform: 'uppercase', color: PATRON_GOLD, fontWeight: 600, marginBottom: '12px' }}>My Patron&rsquo;s Studio</div>
        <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: '32px', color: 'var(--text-primary)', marginBottom: '14px' }}>Sign in to follow productions</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '15px', lineHeight: 1.7, marginBottom: '24px' }}>Your followed productions, and one day your patronage and rewards, live here. No music subscription required.</p>
        <button onClick={() => router.push('/login?next=/patrons/studio')} style={{ padding: '13px 28px', borderRadius: '999px', border: 'none', background: PATRON_GOLD, color: '#1a1205', fontSize: '15px', fontWeight: 700, cursor: 'pointer' }}>Sign in</button>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: '960px', margin: '0 auto', padding: '80px 48px 120px', fontFamily: 'DM Sans, sans-serif' }}>
      <div style={{ fontSize: '12px', letterSpacing: '0.2em', textTransform: 'uppercase', color: PATRON_GOLD, fontWeight: 600, marginBottom: '10px' }}>My Patron&rsquo;s Studio</div>
      <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: '40px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>Your collection</h1>
      <p style={{ fontSize: '15px', color: 'var(--text-muted)', marginBottom: '40px' }}>The works you&rsquo;re following and supporting.</p>

      {/* Following */}
      <h2 style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', color: 'var(--text-primary)', marginBottom: '16px' }}>Following</h2>
      {followed.length === 0 ? (
        <div style={{ padding: '32px', borderRadius: '14px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: '14px' }}>
          You&rsquo;re not following any productions yet. <Link href="/patrons" style={{ color: PATRON_GOLD }}>Explore The Patron&rsquo;s Circle →</Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '20px', marginBottom: '48px' }}>
          {followed.map(c => (
            <Link key={c.id} href={`/patrons/${c.slug}`} style={{ textDecoration: 'none', borderRadius: '14px', overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
              <div style={{ aspectRatio: '16 / 9', background: c.cover_url ? `center/cover no-repeat url(${c.cover_url})` : `linear-gradient(135deg, #10151d, #26303d 60%, ${PATRON_GOLD}33)` }} />
              <div style={{ padding: '14px 16px 18px' }}>
                <div style={{ fontSize: '10px', letterSpacing: '0.1em', textTransform: 'uppercase', color: PATRON_GOLD, fontWeight: 600, marginBottom: '6px' }}>{kindLabel(c.kind)}</div>
                <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>{c.title}</div>
                <div style={{ fontSize: '13px', color: PATRON_GOLD, marginTop: '10px', fontWeight: 600 }}>Visit production →</div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Patronage & rewards — placeholder until Phase 2 */}
      <h2 style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', color: 'var(--text-primary)', marginBottom: '16px' }}>Your patronage &amp; rewards</h2>
      <div style={{ padding: '32px', borderRadius: '14px', background: 'var(--bg-secondary)', border: '1px dashed var(--border)', color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.7 }}>
        When patron support opens, the productions you back and the rewards you unlock will appear here — separate from your music subscription.
      </div>
    </div>
  )
}
