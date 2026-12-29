'use client'

/**
 * Admin — The Patron's Circle (Phase 1).
 * Build campaigns, milestones, reward tiers and journal posts. NO money:
 * per-campaign "patron support" (funding_enabled) is locked until a later phase.
 * Auto-guarded by app/admin/layout.tsx (admin only) + is-admin RLS.
 */

import { useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { usd } from '@/lib/patrons'

const dollarsToCents = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.round(n * 100) : null }
const centsToDollars = (c: number | null | undefined) => (c == null ? '' : String(c / 100))
const usdc = (c: number | null | undefined) => (c == null ? '$0' : (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: c % 100 === 0 ? 0 : 2 }))
const CHECKOUT_ON = ['on', 'test', 'live'].includes((process.env.NEXT_PUBLIC_PATRON_CHECKOUT || '').toLowerCase())

type Campaign = any
type Milestone = any
type Reward = any
type Post = any

export default function AdminPatrons() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [sel, setSel] = useState<Campaign | null>(null)
  const [milestones, setMilestones] = useState<Milestone[]>([])
  const [rewards, setRewards] = useState<Reward[]>([])
  const [posts, setPosts] = useState<Post[]>([])
  const [contribs, setContribs] = useState<any[]>([])
  const [followers, setFollowers] = useState(0)
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const loadCampaigns = useCallback(async () => {
    const { data } = await supabase.from('patron_campaigns').select('*').order('created_at', { ascending: true })
    setCampaigns(data || [])
    return data || []
  }, [])

  const selectCampaign = useCallback(async (c: Campaign) => {
    setSel(c)
    const [{ data: ms }, { data: rs }, { data: ps }, { count }, { data: cons }] = await Promise.all([
      supabase.from('patron_milestones').select('*').eq('campaign_id', c.id).order('position'),
      supabase.from('patron_rewards').select('*').eq('campaign_id', c.id).order('position'),
      supabase.from('patron_journal_posts').select('*').eq('campaign_id', c.id).order('created_at', { ascending: false }),
      supabase.from('patron_follows').select('id', { count: 'exact', head: true }).eq('campaign_id', c.id),
      supabase.from('patron_contributions').select('*').eq('campaign_id', c.id).order('created_at', { ascending: false }),
    ])
    setMilestones(ms || []); setRewards(rs || []); setPosts(ps || []); setFollowers(count || 0); setContribs(cons || [])
  }, [])

  useEffect(() => { loadCampaigns() }, [loadCampaigns])

  const flash = (type: 'ok' | 'err', text: string) => { setMsg({ type, text }); setTimeout(() => setMsg(null), 3500) }

  // ---- Campaign CRUD ----
  const createCampaign = async () => {
    const slug = prompt('New campaign slug (lowercase, e.g. moonrise-high):')?.trim()
    if (!slug) return
    const { data, error } = await supabase.from('patron_campaigns').insert({ slug, title: slug, kind: 'other', status: 'draft', funding_enabled: false }).select().single()
    if (error) return flash('err', error.message)
    await loadCampaigns(); selectCampaign(data); flash('ok', 'Campaign created')
  }
  const saveCampaign = async () => {
    if (!sel) return
    const { id, ...fields } = sel
    const patch = { ...fields, published_at: sel.status === 'published' && !sel.published_at ? new Date().toISOString() : sel.published_at }
    const { error } = await supabase.from('patron_campaigns').update(patch).eq('id', id)
    if (error) return flash('err', error.message)
    await loadCampaigns(); flash('ok', 'Saved')
  }
  const deleteCampaign = async () => {
    if (!sel || !confirm(`Delete "${sel.title}" and all its milestones, rewards and journal posts? This cannot be undone.`)) return
    const { error } = await supabase.from('patron_campaigns').delete().eq('id', sel.id)
    if (error) return flash('err', error.message)
    setSel(null); await loadCampaigns(); flash('ok', 'Deleted')
  }

  // ---- Milestones ----
  const addMilestone = async () => {
    if (!sel) return
    const pos = (milestones[milestones.length - 1]?.position ?? 0) + 1
    const { error } = await supabase.from('patron_milestones').insert({ campaign_id: sel.id, title: 'New milestone', position: pos, status: 'upcoming' })
    if (error) return flash('err', error.message)
    selectCampaign(sel)
  }
  const saveMilestone = async (m: Milestone) => {
    const { id, campaign_id, created_at, ...f } = m
    const { error } = await supabase.from('patron_milestones').update(f).eq('id', id)
    if (error) return flash('err', error.message)
    flash('ok', 'Milestone saved')
  }
  const setCurrentMilestone = async (m: Milestone) => {
    if (!sel) return
    await supabase.from('patron_milestones').update({ is_current: false }).eq('campaign_id', sel.id)
    await supabase.from('patron_milestones').update({ is_current: true, status: 'active' }).eq('id', m.id)
    selectCampaign(sel); flash('ok', `"${m.title}" is now the current milestone`)
  }
  const delMilestone = async (m: Milestone) => {
    if (!confirm(`Delete milestone "${m.title}"?`)) return
    await supabase.from('patron_milestones').delete().eq('id', m.id)
    if (sel) selectCampaign(sel)
  }

  // ---- Rewards ----
  const addReward = async () => {
    if (!sel) return
    const pos = (rewards[rewards.length - 1]?.position ?? 0) + 1
    const { error } = await supabase.from('patron_rewards').insert({ campaign_id: sel.id, title: 'New tier', min_minor: 1500, position: pos, status: 'active', fulfillment_type: 'none' })
    if (error) return flash('err', error.message)
    selectCampaign(sel)
  }
  const saveReward = async (r: Reward) => {
    const { id, campaign_id, created_at, claimed, ...f } = r
    const { error } = await supabase.from('patron_rewards').update(f).eq('id', id)
    if (error) return flash('err', error.message)
    flash('ok', 'Tier saved')
  }
  const delReward = async (r: Reward) => {
    if (!confirm(`Delete tier "${r.title}"?`)) return
    await supabase.from('patron_rewards').delete().eq('id', r.id)
    if (sel) selectCampaign(sel)
  }

  // ---- Journal ----
  const addPost = async () => {
    if (!sel) return
    const { error } = await supabase.from('patron_journal_posts').insert({ campaign_id: sel.id, title: 'New update', audience: 'public', status: 'draft' })
    if (error) return flash('err', error.message)
    selectCampaign(sel)
  }
  const savePost = async (p: Post) => {
    const { id, campaign_id, created_at, author_id, milestone_id, ...f } = p
    const patch = { ...f, published_at: p.status === 'published' && !p.published_at ? new Date().toISOString() : p.published_at }
    const { error } = await supabase.from('patron_journal_posts').update(patch).eq('id', id)
    if (error) return flash('err', error.message)
    if (sel) selectCampaign(sel); flash('ok', 'Post saved')
  }
  const delPost = async (p: Post) => {
    if (!confirm(`Delete post "${p.title}"?`)) return
    await supabase.from('patron_journal_posts').delete().eq('id', p.id)
    if (sel) selectCampaign(sel)
  }

  const patch = (field: string, value: any) => setSel((s: Campaign) => ({ ...s, [field]: value }))

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '40px 32px 120px', fontFamily: 'DM Sans, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
        <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: '32px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>The Patron&rsquo;s Circle</h1>
        <a href="/patrons" target="_blank" style={{ fontSize: '13px', color: 'var(--accent-primary)' }}>View public page ↗</a>
      </div>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px' }}>Build productions, milestones, rewards and journal. Live patron payments stay off until the PATRON_CHECKOUT env flags are enabled (currently <strong style={{ color: CHECKOUT_ON ? 'var(--accent-primary)' : 'var(--text-secondary)' }}>{CHECKOUT_ON ? 'ON' : 'OFF'}</strong>).</p>

      {msg && <div style={{ padding: '10px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '14px', background: msg.type === 'ok' ? 'rgba(43,122,143,0.12)' : 'rgba(220,60,60,0.12)', color: msg.type === 'ok' ? 'var(--accent-primary)' : '#dc3c3c' }}>{msg.text}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', gap: '28px', alignItems: 'start' }}>
        {/* Campaign list */}
        <div>
          <button style={s.btn} onClick={createCampaign}>+ New campaign</button>
          <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {campaigns.map(c => (
              <button key={c.id} onClick={() => selectCampaign(c)} style={{ textAlign: 'left', padding: '12px 14px', borderRadius: '10px', border: `1px solid ${sel?.id === c.id ? 'var(--accent-primary)' : 'var(--border)'}`, background: sel?.id === c.id ? 'rgba(43,122,143,0.08)' : 'var(--bg-secondary)', cursor: 'pointer' }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{c.title}</div>
                <div style={{ fontSize: '11px', color: c.status === 'published' ? 'var(--accent-primary)' : 'var(--text-muted)', marginTop: '2px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{c.status}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Editor */}
        {!sel ? (
          <div style={{ padding: '48px', borderRadius: '14px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: '14px' }}>Select a campaign, or create one.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
            {/* Details */}
            <section style={s.card}>
              <div style={s.h}>Details <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: '12px' }}>· {followers} follower{followers !== 1 ? 's' : ''}</span></div>
              <div style={s.row2}>
                <Field label="Title"><input style={s.input} value={sel.title || ''} onChange={e => patch('title', e.target.value)} /></Field>
                <Field label="Slug (URL)"><input style={s.input} value={sel.slug || ''} onChange={e => patch('slug', e.target.value)} /></Field>
              </div>
              <div style={s.row2}>
                <Field label="Kind"><select style={s.input} value={sel.kind || 'other'} onChange={e => patch('kind', e.target.value)}><option value="musical">Stage musical</option><option value="film">Film / cinema</option><option value="other">Other</option></select></Field>
                <Field label="Subtitle"><input style={s.input} value={sel.subtitle || ''} onChange={e => patch('subtitle', e.target.value)} /></Field>
              </div>
              <Field label="Synopsis"><textarea style={s.ta} rows={2} value={sel.synopsis || ''} onChange={e => patch('synopsis', e.target.value)} /></Field>
              <Field label="Creative vision"><textarea style={s.ta} rows={3} value={sel.vision || ''} onChange={e => patch('vision', e.target.value)} /></Field>
              <div style={s.row2}>
                <Field label="Cover image URL"><input style={s.input} value={sel.cover_url || ''} onChange={e => patch('cover_url', e.target.value)} placeholder="Cloudinary URL" /></Field>
                <Field label="Trailer URL"><input style={s.input} value={sel.trailer_url || ''} onChange={e => patch('trailer_url', e.target.value)} /></Field>
              </div>
              <div style={s.row2}>
                <Field label="Content origin"><select style={s.input} value={sel.content_origin || ''} onChange={e => patch('content_origin', e.target.value || null)}><option value="">— none —</option><option value="100% human">100% Human</option><option value="human+ai">Human + AI</option><option value="ai generated">AI Generated</option></select></Field>
                <Field label="Status"><select style={s.input} value={sel.status || 'draft'} onChange={e => patch('status', e.target.value)}><option value="draft">Draft (hidden)</option><option value="published">Published (public)</option><option value="closed">Closed</option></select></Field>
              </div>
              <label style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', marginTop: '6px', padding: '12px 14px', borderRadius: '8px', background: 'var(--bg-card)', border: '1px solid var(--border)', cursor: 'pointer' }}>
                <input type="checkbox" checked={!!sel.funding_enabled} onChange={e => patch('funding_enabled', e.target.checked)} style={{ marginTop: '3px' }} />
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>Accept patron support</strong> on the public page (shows the pledge form instead of just Follow).
                  <br /><span style={{ color: CHECKOUT_ON ? 'var(--accent-primary)' : 'var(--text-muted)' }}>Site-wide checkout is <strong>{CHECKOUT_ON ? 'ON' : 'OFF'}</strong>{CHECKOUT_ON ? '' : ' — payments stay disabled until the PATRON_CHECKOUT env flags are set, even with this ticked.'}</span>
                </span>
              </label>
              <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
                <button style={s.btn} onClick={saveCampaign}>Save details</button>
                <button style={s.btnGhost} onClick={deleteCampaign}>Delete campaign</button>
              </div>
            </section>

            {/* Milestones */}
            <section style={s.card}>
              <div style={s.h}>Production journey (milestones)</div>
              {milestones.map((m, i) => (
                <div key={m.id} style={s.sub}>
                  <div style={s.row2}>
                    <Field label="Title"><input style={s.input} value={m.title || ''} onChange={e => setMilestones(a => a.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} /></Field>
                    <Field label="Position"><input style={s.input} type="number" value={m.position ?? 0} onChange={e => setMilestones(a => a.map((x, j) => j === i ? { ...x, position: parseInt(e.target.value) || 0 } : x))} /></Field>
                  </div>
                  <div style={s.row2}>
                    <Field label="Status"><select style={s.input} value={m.status} onChange={e => setMilestones(a => a.map((x, j) => j === i ? { ...x, status: e.target.value } : x))}><option value="upcoming">Upcoming</option><option value="active">In progress</option><option value="funded">Funded</option><option value="completed">Completed</option><option value="cancelled">On hold</option></select></Field>
                    <Field label="Goal ($, blank = no target)"><input style={s.input} type="number" value={centsToDollars(m.goal_minor)} onChange={e => setMilestones(a => a.map((x, j) => j === i ? { ...x, goal_minor: e.target.value === '' ? null : dollarsToCents(e.target.value) } : x))} /></Field>
                  </div>
                  <Field label="Description"><textarea style={s.ta} rows={2} value={m.description || ''} onChange={e => setMilestones(a => a.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} /></Field>
                  <Field label="Deliverable (what funding achieves)"><input style={s.input} value={m.deliverable || ''} onChange={e => setMilestones(a => a.map((x, j) => j === i ? { ...x, deliverable: e.target.value } : x))} /></Field>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '8px', flexWrap: 'wrap' }}>
                    <button style={s.btnSm} onClick={() => saveMilestone(m)}>Save</button>
                    {m.is_current ? <span style={s.badgeGold}>Current milestone</span> : <button style={s.btnSmGhost} onClick={() => setCurrentMilestone(m)}>Make current</button>}
                    <button style={s.btnSmGhost} onClick={() => delMilestone(m)}>Delete</button>
                  </div>
                </div>
              ))}
              <button style={s.btnGhost} onClick={addMilestone}>+ Add milestone</button>
            </section>

            {/* Rewards */}
            <section style={s.card}>
              <div style={s.h}>Reward tiers</div>
              {rewards.map((r, i) => (
                <div key={r.id} style={s.sub}>
                  <div style={s.row2}>
                    <Field label="Title"><input style={s.input} value={r.title || ''} onChange={e => setRewards(a => a.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} /></Field>
                    <Field label="Minimum ($)"><input style={s.input} type="number" value={centsToDollars(r.min_minor)} onChange={e => setRewards(a => a.map((x, j) => j === i ? { ...x, min_minor: dollarsToCents(e.target.value) ?? 0 } : x))} /></Field>
                  </div>
                  <Field label="Description"><input style={s.input} value={r.description || ''} onChange={e => setRewards(a => a.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} /></Field>
                  <Field label="Perks (one per line)"><textarea style={s.ta} rows={2} value={(r.perks || []).join('\n')} onChange={e => setRewards(a => a.map((x, j) => j === i ? { ...x, perks: e.target.value.split('\n').map(s => s.trim()).filter(Boolean) } : x))} /></Field>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                    <button style={s.btnSm} onClick={() => saveReward(r)}>Save</button>
                    <button style={s.btnSmGhost} onClick={() => delReward(r)}>Delete</button>
                  </div>
                </div>
              ))}
              <button style={s.btnGhost} onClick={addReward}>+ Add tier</button>
            </section>

            {/* Journal */}
            <section style={s.card}>
              <div style={s.h}>Studio journal</div>
              {posts.map((p, i) => (
                <div key={p.id} style={s.sub}>
                  <Field label="Title"><input style={s.input} value={p.title || ''} onChange={e => setPosts(a => a.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} /></Field>
                  <Field label="Body"><textarea style={s.ta} rows={3} value={p.body || ''} onChange={e => setPosts(a => a.map((x, j) => j === i ? { ...x, body: e.target.value } : x))} /></Field>
                  <div style={s.row2}>
                    <Field label="Audience"><select style={s.input} value={p.audience} onChange={e => setPosts(a => a.map((x, j) => j === i ? { ...x, audience: e.target.value } : x))}><option value="public">Public</option><option value="patron">Patrons only (gated later)</option></select></Field>
                    <Field label="Status"><select style={s.input} value={p.status} onChange={e => setPosts(a => a.map((x, j) => j === i ? { ...x, status: e.target.value } : x))}><option value="draft">Draft</option><option value="published">Published</option></select></Field>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                    <button style={s.btnSm} onClick={() => savePost(p)}>Save</button>
                    <button style={s.btnSmGhost} onClick={() => delPost(p)}>Delete</button>
                  </div>
                </div>
              ))}
              <button style={s.btnGhost} onClick={addPost}>+ Add update</button>
            </section>

            {/* Contribution ledger */}
            <section style={s.card}>
              <div style={s.h}>Contributions{contribs.length > 0 && <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: '12px' }}> · {usdc(contribs.filter(c => c.status === 'succeeded').reduce((n, c) => n + (c.amount_minor || 0), 0))} raised from {contribs.filter(c => c.status === 'succeeded').length} pledge{contribs.filter(c => c.status === 'succeeded').length !== 1 ? 's' : ''}</span>}</div>
              {contribs.length === 0 ? (
                <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>No contributions yet. Verified pledges appear here once patron support is live.</div>
              ) : (
                contribs.map(c => (
                  <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                    <div>
                      <div style={{ fontSize: '14px', color: 'var(--text-primary)' }}>{c.is_anonymous ? 'Anonymous' : (c.recognition_name || c.backer_name || c.backer_email || 'Patron')}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{new Date(c.created_at).toLocaleString()}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>{usdc(c.amount_minor)}</div>
                      <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: c.status === 'succeeded' ? 'var(--accent-primary)' : 'var(--text-muted)' }}>{c.status}</div>
                    </div>
                  </div>
                ))
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'block', marginBottom: '12px' }}>
      <span style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>{label}</span>
      {children}
    </label>
  )
}

const s: Record<string, React.CSSProperties> = {
  card: { padding: '22px', borderRadius: '14px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' },
  h: { fontFamily: 'Playfair Display, serif', fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '16px' },
  sub: { padding: '16px', borderRadius: '10px', background: 'var(--bg-card)', border: '1px solid var(--border)', marginBottom: '12px' },
  row2: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' },
  input: { width: '100%', padding: '9px 11px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '14px', boxSizing: 'border-box' },
  ta: { width: '100%', padding: '9px 11px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '14px', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' },
  btn: { padding: '10px 18px', borderRadius: '999px', border: 'none', background: 'var(--accent-primary)', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: 'pointer' },
  btnGhost: { padding: '10px 18px', borderRadius: '999px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-primary)', fontSize: '14px', fontWeight: 600, cursor: 'pointer' },
  btnSm: { padding: '7px 14px', borderRadius: '999px', border: 'none', background: 'var(--accent-primary)', color: '#fff', fontSize: '13px', fontWeight: 600, cursor: 'pointer' },
  btnSmGhost: { padding: '7px 14px', borderRadius: '999px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-secondary)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' },
  badgeGold: { fontSize: '12px', fontWeight: 700, color: '#c19a4b', border: '1px solid #c19a4b55', borderRadius: '999px', padding: '6px 12px' },
}
