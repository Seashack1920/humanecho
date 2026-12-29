'use client'

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useCurrentUser } from '@/lib/useCurrentUser'
import OriginMark, { originLabel } from '@/components/OriginMark'
import { PATRON_GOLD, PATRON_GOLD_SOFT, usd, kindLabel, MILESTONE_STATE, progressPct } from '@/lib/patrons'

const CHECKOUT_ON = ['on', 'test', 'live'].includes((process.env.NEXT_PUBLIC_PATRON_CHECKOUT || '').toLowerCase())
const QUICK_AMOUNTS = [5, 15, 35, 75, 150]

type Campaign = {
  id: string; slug: string; kind: string; title: string; subtitle: string | null
  synopsis: string | null; vision: string | null; cover_url: string | null; trailer_url: string | null
  content_origin: string | null; status: string; funding_enabled: boolean
}
type Milestone = {
  id: string; position: number; title: string; description: string | null
  goal_minor: number | null; status: string; is_current: boolean; deliverable: string | null
  raised_minor: number; backer_count: number
}
type Reward = { id: string; title: string; description: string | null; min_minor: number; perks: string[] | null; position: number }
type Journal = { id: string; title: string; body: string | null; published_at: string | null }

export default function PatronCampaignClient({ slug }: { slug: string }) {
  const router = useRouter()
  const { signedIn, user, profile } = useCurrentUser()
  const [loading, setLoading] = useState(true)
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [milestones, setMilestones] = useState<Milestone[]>([])
  const [rewards, setRewards] = useState<Reward[]>([])
  const [journal, setJournal] = useState<Journal[]>([])
  const [following, setFollowing] = useState(false)
  const [followBusy, setFollowBusy] = useState(false)
  // Pledge form (only used when funding is open)
  const [amount, setAmount] = useState('35')
  const [selReward, setSelReward] = useState<string | null>(null)
  const [recognize, setRecognize] = useState(false)
  const [recName, setRecName] = useState('')
  const [pledgeBusy, setPledgeBusy] = useState(false)
  const [pledgeErr, setPledgeErr] = useState<string | null>(null)

  useEffect(() => {
    ;(async () => {
      const { data: c } = await supabase
        .from('patron_campaigns')
        .select('id, slug, kind, title, subtitle, synopsis, vision, cover_url, trailer_url, content_origin, status, funding_enabled')
        .eq('slug', slug)
        .maybeSingle()
      if (!c) { setLoading(false); return }
      setCampaign(c as Campaign)
      const [{ data: ms }, { data: rs }, { data: js }] = await Promise.all([
        supabase.from('patron_milestones').select('id, position, title, description, goal_minor, status, is_current, deliverable, raised_minor, backer_count').eq('campaign_id', c.id).order('position', { ascending: true }),
        supabase.from('patron_rewards').select('id, title, description, min_minor, perks, position').eq('campaign_id', c.id).eq('status', 'active').order('position', { ascending: true }),
        supabase.from('patron_journal_posts').select('id, title, body, published_at').eq('campaign_id', c.id).eq('status', 'published').eq('audience', 'public').order('published_at', { ascending: false }),
      ])
      setMilestones((ms || []) as Milestone[])
      setRewards((rs || []) as Reward[])
      setJournal((js || []) as Journal[])
      setLoading(false)
    })()
  }, [slug])

  // Follow state once we know both the campaign and the user.
  useEffect(() => {
    ;(async () => {
      if (!campaign || !user) { setFollowing(false); return }
      const { data } = await supabase.from('patron_follows').select('id').eq('campaign_id', campaign.id).eq('user_id', user.id).maybeSingle()
      setFollowing(!!data)
    })()
  }, [campaign, user])

  const toggleFollow = useCallback(async () => {
    if (!campaign) return
    if (!signedIn || !user) { router.push(`/login?next=/patrons/${slug}`); return }
    setFollowBusy(true)
    if (following) {
      await supabase.from('patron_follows').delete().eq('campaign_id', campaign.id).eq('user_id', user.id)
      setFollowing(false)
    } else {
      await supabase.from('patron_follows').insert({ campaign_id: campaign.id, user_id: user.id })
      setFollowing(true)
    }
    setFollowBusy(false)
  }, [campaign, signedIn, user, following, router, slug])

  const current = milestones.find(m => m.is_current) || null
  const fundingOpen = !!campaign?.funding_enabled && CHECKOUT_ON && !!current

  const pickReward = (r: Reward | null) => {
    setSelReward(r?.id || null)
    if (r) { const min = r.min_minor / 100; if (parseFloat(amount || '0') < min) setAmount(String(min)) }
  }

  const startPledge = async () => {
    setPledgeErr(null)
    if (!campaign || !current) return
    if (!signedIn || !user) { router.push(`/login?next=/patrons/${slug}`); return }
    const amt = parseFloat(amount)
    if (!(amt >= 5)) { setPledgeErr('Minimum pledge is $5.'); return }
    if (amt > 10000) { setPledgeErr('Maximum pledge is $10,000.'); return }
    setPledgeBusy(true)
    try {
      const res = await fetch('/api/patrons/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId: campaign.id, milestoneId: current.id, rewardId: selReward,
          amount: amt, userId: user.id, email: (user as any).email,
          recognitionName: recognize ? (recName || profile?.full_name || '') : '',
          isAnonymous: !recognize,
        }),
      })
      const data = await res.json()
      if (!res.ok) { setPledgeErr(data.error || 'Something went wrong.'); setPledgeBusy(false); return }
      window.location.href = data.url
    } catch (e) {
      setPledgeErr((e as Error).message); setPledgeBusy(false)
    }
  }

  if (loading) {
    return <div style={{ maxWidth: '720px', margin: '0 auto', padding: '120px 48px', color: 'var(--text-muted)', fontFamily: 'DM Sans, sans-serif' }}>Loading…</div>
  }
  if (!campaign) {
    return (
      <div style={{ maxWidth: '640px', margin: '0 auto', padding: '120px 48px', textAlign: 'center', fontFamily: 'DM Sans, sans-serif' }}>
        <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '28px', color: 'var(--text-primary)', marginBottom: '12px' }}>Not available</div>
        <p style={{ color: 'var(--text-muted)', fontSize: '15px', marginBottom: '24px' }}>This production isn&rsquo;t published yet, or the link is incorrect.</p>
        <Link href="/patrons" style={{ color: PATRON_GOLD, textDecoration: 'underline' }}>← Back to The Patron&rsquo;s Circle</Link>
      </div>
    )
  }

  return (
    <div style={{ fontFamily: 'DM Sans, sans-serif' }}>
      {/* Hero */}
      <div style={{ position: 'relative', background: campaign.cover_url ? `center/cover no-repeat url(${campaign.cover_url})` : `linear-gradient(135deg, #10151d, #26303d 55%, ${PATRON_GOLD}2e)`, minHeight: '320px' }}>
        <div style={{ background: 'linear-gradient(to top, rgba(8,11,16,0.86), rgba(8,11,16,0.35))', minHeight: '320px', display: 'flex', alignItems: 'flex-end' }}>
          <div style={{ maxWidth: '1040px', margin: '0 auto', width: '100%', padding: '48px', boxSizing: 'border-box' }}>
            {campaign.status !== 'published' && (
              <span style={{ display: 'inline-block', fontSize: '10px', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700, color: '#fff', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '999px', padding: '4px 10px', marginBottom: '14px' }}>Draft — preview</span>
            )}
            <div style={{ fontSize: '12px', letterSpacing: '0.18em', textTransform: 'uppercase', color: PATRON_GOLD, fontWeight: 600, marginBottom: '12px' }}>{kindLabel(campaign.kind)}</div>
            <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: '48px', fontWeight: 700, color: '#f5efe4', margin: 0, lineHeight: 1.08 }}>{campaign.title}</h1>
            {campaign.subtitle && <p style={{ fontSize: '18px', color: 'rgba(245,239,228,0.8)', marginTop: '10px', marginBottom: 0 }}>{campaign.subtitle}</p>}
            {campaign.content_origin && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', marginTop: '16px', fontSize: '12px', color: 'rgba(245,239,228,0.85)', background: 'rgba(0,0,0,0.3)', borderRadius: '999px', padding: '5px 12px' }}>
                <OriginMark origin={campaign.content_origin} size={14} /> {originLabel(campaign.content_origin)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Body: story + sticky panel */}
      <div style={{ maxWidth: '1040px', margin: '0 auto', padding: '48px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 340px', gap: '48px', alignItems: 'start' }} className="patron-grid">
        {/* Story column */}
        <div>
          {campaign.synopsis && <p style={{ fontSize: '17px', color: 'var(--text-secondary)', lineHeight: 1.75, marginTop: 0 }}>{campaign.synopsis}</p>}

          {campaign.vision && (
            <section style={{ marginTop: '36px' }}>
              <h2 style={sectionTitle}>Our creative vision</h2>
              <p style={bodyText}>{campaign.vision}</p>
            </section>
          )}

          <section style={{ marginTop: '36px' }}>
            <h2 style={sectionTitle}>The production journey</h2>
            <div style={{ marginTop: '18px' }}>
              {milestones.map((m, i) => {
                const st = MILESTONE_STATE[m.status] || MILESTONE_STATE.upcoming
                return (
                  <div key={m.id} style={{ display: 'flex', gap: '16px' }}>
                    {/* rail */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <span style={{ width: '13px', height: '13px', borderRadius: '50%', background: st.dot, border: m.is_current ? `3px solid ${PATRON_GOLD}55` : 'none', flexShrink: 0, marginTop: '3px' }} />
                      {i < milestones.length - 1 && <span style={{ width: '2px', flex: 1, background: 'var(--border)', margin: '4px 0' }} />}
                    </div>
                    {/* content */}
                    <div style={{ paddingBottom: '22px', flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
                        <span style={{ fontFamily: 'Playfair Display, serif', fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>{m.title}</span>
                        <span style={{ fontSize: '11px', letterSpacing: '0.06em', textTransform: 'uppercase', color: m.is_current ? PATRON_GOLD : 'var(--text-muted)', fontWeight: 600 }}>{m.is_current ? 'Current' : st.label}</span>
                        {m.goal_minor != null && <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>· Goal {usd(m.goal_minor)}</span>}
                      </div>
                      {m.description && <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: '6px 0 0' }}>{m.description}</p>}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          <section style={{ marginTop: '36px' }}>
            <h2 style={sectionTitle}>From the studio</h2>
            {journal.length === 0 ? (
              <p style={{ ...bodyText, color: 'var(--text-muted)', fontStyle: 'italic' }}>Production updates will appear here as the work develops.</p>
            ) : (
              journal.map(j => (
                <div key={j.id} style={{ padding: '18px 0', borderBottom: '1px solid var(--border)' }}>
                  <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>{j.title}</div>
                  {j.published_at && <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>{new Date(j.published_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>}
                  {j.body && <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.7, margin: 0 }}>{j.body}</p>}
                </div>
              ))
            )}
          </section>
        </div>

        {/* Sticky support panel */}
        <aside style={{ position: 'sticky', top: '24px', borderRadius: '16px', border: `1px solid ${PATRON_GOLD}44`, background: 'var(--bg-secondary)', padding: '24px', boxShadow: '0 4px 24px rgba(0,0,0,0.06)' }}>
          <div style={{ fontSize: '11px', letterSpacing: '0.12em', textTransform: 'uppercase', color: PATRON_GOLD, fontWeight: 600, marginBottom: '10px' }}>Support this milestone</div>
          {current ? (
            <>
              <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)' }}>{current.title}</div>
              {current.goal_minor != null && <div style={{ fontSize: '14px', color: 'var(--text-secondary)', marginTop: '6px' }}>Goal: <strong style={{ color: 'var(--text-primary)' }}>{usd(current.goal_minor)}</strong></div>}
              {current.deliverable && <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.6, marginTop: '10px' }}>{current.deliverable}</p>}
            </>
          ) : (
            <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>Milestones for this production are being prepared.</div>
          )}

          {fundingOpen ? (
            <>
              {/* Live progress */}
              {current!.goal_minor != null && (
                <div style={{ marginTop: '16px' }}>
                  <div style={{ height: '8px', borderRadius: '999px', background: 'var(--border)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${progressPct(current!.raised_minor, current!.goal_minor)}%`, background: PATRON_GOLD }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '13px' }}>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 700 }}>{usd(current!.raised_minor)} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>of {usd(current!.goal_minor)}</span></span>
                    <span style={{ color: 'var(--text-muted)' }}>{current!.backer_count} patron{current!.backer_count !== 1 ? 's' : ''}</span>
                  </div>
                </div>
              )}

              {/* Pledge form */}
              <div style={{ marginTop: '18px' }}>
                <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>Choose an amount</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                  {QUICK_AMOUNTS.map(a => (
                    <button key={a} onClick={() => setAmount(String(a))} style={{ padding: '8px 14px', borderRadius: '999px', border: `1px solid ${parseFloat(amount) === a ? PATRON_GOLD : 'var(--border)'}`, background: parseFloat(amount) === a ? PATRON_GOLD_SOFT : 'transparent', color: 'var(--text-primary)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>${a}</button>
                  ))}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid var(--border)', borderRadius: '10px', padding: '0 12px', marginBottom: '14px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>$</span>
                  <input type="number" min={5} max={10000} value={amount} onChange={e => setAmount(e.target.value)} style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', color: 'var(--text-primary)', fontSize: '15px', padding: '10px 0' }} />
                </div>

                {rewards.length > 0 && (
                  <>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>Choose a reward</div>
                    <button onClick={() => pickReward(null)} style={tierBtn(selReward === null)}>
                      <span style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-primary)' }}>No reward — just support</span>
                    </button>
                    {rewards.map(r => (
                      <button key={r.id} onClick={() => pickReward(r)} style={tierBtn(selReward === r.id)}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                          <span style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-primary)' }}>{r.title}</span>
                          <span style={{ color: PATRON_GOLD, fontWeight: 700, fontSize: '14px' }}>{usd(r.min_minor)}+</span>
                        </div>
                        {r.perks && r.perks.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: '16px' }}>{r.perks.map((p, i) => <li key={i} style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{p}</li>)}</ul>}
                      </button>
                    ))}
                  </>
                )}

                <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', margin: '12px 0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={recognize} onChange={e => setRecognize(e.target.checked)} style={{ marginTop: '3px' }} />
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>List me publicly as a supporter</span>
                </label>
                {recognize && (
                  <input value={recName} onChange={e => setRecName(e.target.value)} placeholder={profile?.full_name || 'Display name'} style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '13px', marginBottom: '10px' }} />
                )}

                {pledgeErr && <div style={{ fontSize: '13px', color: '#dc3c3c', marginBottom: '10px' }}>{pledgeErr}</div>}

                <button onClick={startPledge} disabled={pledgeBusy} style={{ width: '100%', padding: '13px', borderRadius: '999px', border: 'none', background: PATRON_GOLD, color: '#1a1205', fontSize: '15px', fontWeight: 700, cursor: 'pointer' }}>
                  {pledgeBusy ? 'Redirecting…' : `Become a patron${parseFloat(amount) >= 5 ? ` · $${parseFloat(amount).toLocaleString()}` : ''}`}
                </button>
                <button onClick={toggleFollow} disabled={followBusy} style={{ width: '100%', marginTop: '8px', padding: '10px', borderRadius: '999px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-secondary)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
                  {following ? '✓ Following' : 'Just follow for now'}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Funding not open — Follow path only */}
              <div style={{ marginTop: '18px', padding: '14px 16px', borderRadius: '10px', background: PATRON_GOLD_SOFT, fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Patron support opens soon. Follow to be the first to know when you can help bring this to life.
              </div>
              <button onClick={toggleFollow} disabled={followBusy}
                style={{ width: '100%', marginTop: '14px', padding: '13px', borderRadius: '999px', border: following ? `1px solid ${PATRON_GOLD}` : 'none', background: following ? 'transparent' : PATRON_GOLD, color: following ? PATRON_GOLD : '#1a1205', fontSize: '15px', fontWeight: 700, cursor: 'pointer' }}>
                {followBusy ? '…' : following ? '✓ Following' : 'Follow this production'}
              </button>
              {rewards.length > 0 && (
                <div style={{ marginTop: '24px' }}>
                  <div style={{ fontSize: '11px', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '12px' }}>Patron rewards</div>
                  {rewards.map(r => (
                    <div key={r.id} style={{ border: '1px solid var(--border)', borderRadius: '12px', padding: '14px', marginBottom: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                        <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '14px' }}>{r.title}</span>
                        <span style={{ color: PATRON_GOLD, fontWeight: 700, fontSize: '14px' }}>{usd(r.min_minor)}+</span>
                      </div>
                      {r.perks && r.perks.length > 0 && (
                        <ul style={{ margin: '8px 0 0', paddingLeft: '16px' }}>
                          {r.perks.map((p, i) => <li key={i} style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{p}</li>)}
                        </ul>
                      )}
                    </div>
                  ))}
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Reward details are illustrative and open soon.</div>
                </div>
              )}
            </>
          )}

          <p style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.6, marginTop: '18px', marginBottom: 0 }}>
            The Patron&rsquo;s Circle is reward-based support for original works — not an investment, and no music subscription is required.
          </p>
        </aside>
      </div>

      <style>{`@media (max-width: 860px){ .patron-grid{ grid-template-columns: 1fr !important; } .patron-grid aside{ position: static !important; } }`}</style>
    </div>
  )
}

const tierBtn = (active: boolean): React.CSSProperties => ({ display: 'block', width: '100%', textAlign: 'left', border: `1px solid ${active ? PATRON_GOLD : 'var(--border)'}`, background: active ? PATRON_GOLD_SOFT : 'transparent', borderRadius: '12px', padding: '12px 14px', marginBottom: '8px', cursor: 'pointer' })

const sectionTitle: React.CSSProperties = { fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }
const bodyText: React.CSSProperties = { fontSize: '15px', color: 'var(--text-secondary)', lineHeight: 1.75, marginTop: '12px' }
