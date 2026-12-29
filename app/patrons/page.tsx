'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { PATRON_GOLD, PATRON_GOLD_SOFT, kindLabel } from '@/lib/patrons'

type Campaign = {
  id: string; slug: string; kind: string; title: string; subtitle: string | null
  synopsis: string | null; cover_url: string | null; status: string
}
type Milestone = { campaign_id: string; title: string; is_current: boolean }

export default function PatronsLanding() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [current, setCurrent] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    ;(async () => {
      // RLS returns published campaigns to everyone, drafts only to admins.
      const { data: cs } = await supabase
        .from('patron_campaigns')
        .select('id, slug, kind, title, subtitle, synopsis, cover_url, status')
        .order('created_at', { ascending: true })
      const list = (cs || []) as Campaign[]
      setCampaigns(list)
      if (list.length) {
        const { data: ms } = await supabase
          .from('patron_milestones')
          .select('campaign_id, title, is_current')
          .in('campaign_id', list.map(c => c.id))
          .eq('is_current', true)
        const map: Record<string, string> = {}
        ;(ms as Milestone[] | null)?.forEach(m => { map[m.campaign_id] = m.title })
        setCurrent(map)
      }
      setLoading(false)
    })()
  }, [])

  return (
    <div style={{ fontFamily: 'DM Sans, sans-serif' }}>
      {/* Hero */}
      <div style={{ maxWidth: '900px', margin: '0 auto', padding: '96px 48px 40px', textAlign: 'center' }}>
        <div style={{ fontSize: '12px', letterSpacing: '0.24em', textTransform: 'uppercase', color: PATRON_GOLD, marginBottom: '18px', fontWeight: 600 }}>
          The Patron&rsquo;s Circle
        </div>
        <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: '56px', lineHeight: 1.05, fontWeight: 700, color: 'var(--text-primary)', marginBottom: '20px' }}>
          Bring it to life.
        </h1>
        <p style={{ fontSize: '18px', color: 'var(--text-secondary)', lineHeight: 1.7, maxWidth: '620px', margin: '0 auto' }}>
          Discover original works in the making. Meet the characters, experience the music, and help bring our stories to the stage and screen.
        </p>
      </div>

      {/* Works in the making */}
      <div style={{ maxWidth: '1040px', margin: '0 auto', padding: '24px 48px 120px' }}>
        <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '24px' }}>
          Works in the making
        </div>

        {loading ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Loading…</div>
        ) : campaigns.length === 0 ? (
          <div style={{ padding: '48px', borderRadius: '16px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', textAlign: 'center', color: 'var(--text-muted)', fontSize: '15px' }}>
            New productions are on the way. Check back soon.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '28px' }}>
            {campaigns.map(c => (
              <Link key={c.id} href={`/patrons/${c.slug}`} style={{ textDecoration: 'none', display: 'block', borderRadius: '16px', overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg-secondary)', transition: 'transform 0.2s, box-shadow 0.2s' }}>
                {/* Cover / placeholder */}
                <div style={{ position: 'relative', aspectRatio: '16 / 10', background: c.cover_url ? `center/cover no-repeat url(${c.cover_url})` : `linear-gradient(135deg, #10151d, #26303d 60%, ${PATRON_GOLD}33)` }}>
                  {c.status !== 'published' && (
                    <span style={{ position: 'absolute', top: '12px', left: '12px', fontSize: '10px', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700, color: '#fff', background: 'rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: '999px', padding: '4px 10px' }}>
                      Draft — preview
                    </span>
                  )}
                  {!c.cover_url && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Playfair Display, serif', fontSize: '22px', color: 'rgba(245,239,228,0.85)', padding: '24px', textAlign: 'center' }}>
                      {c.subtitle || c.title}
                    </div>
                  )}
                </div>
                {/* Body */}
                <div style={{ padding: '20px 22px 24px' }}>
                  <div style={{ fontSize: '11px', letterSpacing: '0.1em', textTransform: 'uppercase', color: PATRON_GOLD, fontWeight: 600, marginBottom: '8px' }}>
                    {kindLabel(c.kind)}
                  </div>
                  <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
                    {c.title}
                  </div>
                  <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {c.synopsis}
                  </p>
                  {current[c.id] && (
                    <div style={{ marginTop: '14px', display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)', background: PATRON_GOLD_SOFT, borderRadius: '999px', padding: '5px 12px' }}>
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: PATRON_GOLD }} />
                      Current phase: {current[c.id]}
                    </div>
                  )}
                  <div style={{ marginTop: '18px', fontSize: '14px', fontWeight: 600, color: PATRON_GOLD }}>
                    Explore project →
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
