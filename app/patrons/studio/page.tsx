'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useCurrentUser } from '@/lib/useCurrentUser'
import { PATRON_GOLD, kindLabel, usd } from '@/lib/patrons'

type Followed = { id: string; slug: string; kind: string; title: string; subtitle: string | null; cover_url: string | null }
type Contribution = { id: string; amount_minor: number; status: string; created_at: string; campaign_id: string; reward_id: string | null }

export default function PatronStudio() {
  const router = useRouter()
  const { loading: authLoading, signedIn, user } = useCurrentUser()
  const [loading, setLoading] = useState(true)
  const [followed, setFollowed] = useState<Followed[]>([])
  const [contribs, setContribs] = useState<Contribution[]>([])
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [rewardNames, setRewardNames] = useState<Record<string, string>>({})

  useEffect(() => {
    if (authLoading) return
    if (!signedIn || !user) { setLoading(false); return }
    ;(async () => {
      const [{ data: follows }, { data: cons }] = await Promise.all([
        supabase.from('patron_follows').select('campaign_id').eq('user_id', user.id),
        supabase.from('patron_contributions').select('id, amount_minor, status, created_at, campaign_id, reward_id').eq('user_id', user.id).order('created_at', { ascending: false }),
      ])
      const followIds = (follows || []).map(f => f.campaign_id)
      const contribList = (cons || []) as Contribution[]
      setContribs(contribList)

      // Campaign titles for both followed + supported productions.
      const campIds = Array.from(new Set([...followIds, ...contribList.map(c => c.campaign_id)]))
      if (campIds.length) {
        const { data: cs } = await supabase.from('patron_campaigns').select('id, slug, kind, title, subtitle, cover_url').in('id', campIds)
        const tmap: Record<string, string> = {}
        ;(cs || []).forEach((c: any) => { tmap[c.id] = c.title })
        setTitles(tmap)
        setFollowed((cs || []).filter((c: any) => followIds.includes(c.id)).map((c: any) => ({ id: c.id, slug: c.slug, kind: c.kind, title: c.title, subtitle: c.subtitle, cover_url: c.cover_url })))
      }
      const rewardIds = contribList.map(c => c.reward_id).filter(Boolean) as string[]
      if (rewardIds.length) {
        const { data: rs } = await supabase.from('patron_rewards').select('id, title').in('id', rewardIds)
        const rmap: Record<string, string> = {}
        ;(rs || []).forEach((r: any) => { rmap[r.id] = r.title })
        setRewardNames(rmap)
      }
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

      {/* Patronage & rewards */}
      <h2 style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', color: 'var(--text-primary)', marginBottom: '16px' }}>Your patronage &amp; rewards</h2>
      {contribs.length === 0 ? (
        <div style={{ padding: '32px', borderRadius: '14px', background: 'var(--bg-secondary)', border: '1px dashed var(--border)', color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.7 }}>
          When patron support opens, the productions you back and the rewards you unlock will appear here — separate from your music subscription.
        </div>
      ) : (
        <div style={{ borderRadius: '14px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', overflow: 'hidden' }}>
          {contribs.map((c, i) => (
            <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '16px 20px', borderTop: i ? '1px solid var(--border)' : 'none' }}>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>{titles[c.campaign_id] || 'A production'}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px' }}>
                  {new Date(c.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
                  {c.reward_id && rewardNames[c.reward_id] ? ` · ${rewardNames[c.reward_id]}` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>{usd(c.amount_minor)}</div>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: c.status === 'succeeded' ? PATRON_GOLD : c.status === 'refunded' ? 'var(--text-muted)' : 'var(--text-muted)' }}>{c.status === 'succeeded' ? 'Supported' : c.status}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
