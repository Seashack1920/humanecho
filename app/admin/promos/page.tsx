'use client'

/**
 * Promo / smart-link builder.
 *
 * A promo is a public landing page for ONE existing published track, at
 * /promo/<slug>. It has optional custom copy, an optional email-capture module
 * (every signup is tagged `promo:<slug>` in email_captures), and a configurable
 * front-porch call-to-action. Meant to be used a lot — one per single/campaign.
 *
 * Auth: protected by app/admin/layout.tsx (admin-only). Writes go through the
 * browser supabase client under the promos p_admin_write / is_admin() RLS policy.
 */

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { uploadToCloudinary } from '@/lib/cloudinaryUpload'
import { syncTrackAccess } from '@/lib/trackAccess'

const s: Record<string, any> = {
  page:        { maxWidth: '920px', margin: '0 auto', padding: '40px 24px', fontFamily: 'DM Sans, sans-serif' },
  h1:          { fontFamily: 'Playfair Display, serif', fontSize: '32px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '8px' },
  subtitle:    { fontSize: '14px', color: 'var(--text-muted)', marginBottom: '32px' },
  card:        { background: 'var(--bg-secondary)', borderRadius: '16px', padding: '28px', marginBottom: '24px', border: '1px solid var(--border)' },
  label:       { display: 'block', fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)', marginBottom: '6px' },
  hint:        { fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' },
  input:       { width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '14px', outline: 'none', boxSizing: 'border-box' },
  select:      { width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '14px', outline: 'none', boxSizing: 'border-box' },
  textarea:    { width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '14px', outline: 'none', boxSizing: 'border-box', minHeight: '70px', resize: 'vertical' },
  row:         { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' },
  field:       { marginBottom: '16px' },
  btn:         { padding: '12px 28px', borderRadius: '8px', background: 'var(--accent-primary)', color: 'white', fontSize: '15px', fontWeight: '500', border: 'none', cursor: 'pointer' },
  btnSecondary:{ padding: '12px 28px', borderRadius: '8px', background: 'none', color: 'var(--text-secondary)', fontSize: '15px', border: '1px solid var(--border)', cursor: 'pointer' },
  btnEdit:     { padding: '7px 14px', borderRadius: '6px', background: 'var(--bg-card)', color: 'var(--text-secondary)', fontSize: '13px', border: '1px solid var(--border)', cursor: 'pointer' },
  btnDanger:   { padding: '7px 14px', borderRadius: '6px', background: 'rgba(220,60,60,0.1)', color: '#dc3c3c', fontSize: '13px', border: '1px solid rgba(220,60,60,0.3)', cursor: 'pointer' },
  btnGhost:    { padding: '7px 12px', borderRadius: '6px', background: 'none', color: 'var(--text-muted)', fontSize: '13px', border: '1px solid var(--border)', cursor: 'pointer' },
  sectionTitle:{ fontFamily: 'Playfair Display, serif', fontSize: '18px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '16px' },
  divider:     { height: '1px', background: 'var(--border)', margin: '22px 0' },
  manageRow:   { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderRadius: '10px', background: 'var(--bg-card)', border: '1px solid var(--border)', marginBottom: '8px', gap: '12px' },
  manageLabel: { fontSize: '14px', fontWeight: '500', color: 'var(--text-primary)' },
  manageMeta:  { fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' },
  badge:       (ok: boolean) => ({ display: 'inline-block', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: '500', marginLeft: '8px', background: ok ? 'rgba(43,180,100,0.15)' : 'rgba(150,150,150,0.15)', color: ok ? '#2bb464' : 'var(--text-muted)' }),
  toggleRow:   { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', cursor: 'pointer' },
}

function slugify(text: string): string {
  return (text || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
}

type TrackLite = { id: string; title: string | null; artist_id: string | null; track_image_url: string | null }
type Promo = {
  id: string | null
  slug: string
  track_id: string
  headline: string
  blurb: string
  cover_url: string
  cta_label: string
  cta_url: string
  collect_email: boolean
  signup_headline: string
  signup_body: string
  signup_button_label: string
  status: string
  view_count?: number
}

const emptyPromo = (): Promo => ({
  id: null, slug: '', track_id: '', headline: '', blurb: '', cover_url: '',
  cta_label: 'Step onto our front porch for more new songs', cta_url: '/welcome', collect_email: true,
  signup_headline: 'Get on the list', signup_body: '', signup_button_label: 'Join the list',
  status: 'draft', view_count: 0,
})

export default function AdminPromosPage() {
  const [promos, setPromos]   = useState<any[]>([])
  const [tracks, setTracks]   = useState<TrackLite[]>([])
  const [artistNames, setArtistNames] = useState<Record<string, string>>({})
  const [form, setForm]       = useState<Promo>(emptyPromo())
  const [editing, setEditing] = useState(false)
  const [trackFilter, setTrackFilter] = useState('')
  const [saving, setSaving]   = useState(false)
  const [uploading, setUploading] = useState(false)
  const [err, setErr]         = useState('')
  const [origin, setOrigin]   = useState('')

  useEffect(() => { if (typeof window !== 'undefined') setOrigin(window.location.origin) }, [])

  const loadAll = useCallback(async () => {
    const [{ data: pr }, { data: tr }, { data: ar }] = await Promise.all([
      supabase.from('promos').select('*').order('created_at', { ascending: false }),
      supabase.from('tracks').select('id, title, artist_id, track_image_url').eq('status', 'published').order('created_at', { ascending: false }),
      supabase.from('artists').select('id, name'),
    ])
    setPromos(pr || [])
    setTracks(tr || [])
    const names: Record<string, string> = {}
    ;(ar || []).forEach((a: any) => { names[a.id] = a.name })
    setArtistNames(names)
  }, [])

  useEffect(() => { loadAll() }, [loadAll])

  const selectedTrack = tracks.find(t => t.id === form.track_id) || null

  const startNew  = () => { setForm(emptyPromo()); setEditing(true); setErr(''); setTrackFilter('') }
  const startEdit = (p: any) => {
    setForm({
      id: p.id, slug: p.slug || '', track_id: p.track_id || '', headline: p.headline || '',
      blurb: p.blurb || '', cover_url: p.cover_url || '', cta_label: p.cta_label || 'Step onto our front porch for more new songs',
      cta_url: p.cta_url || '/welcome', collect_email: !!p.collect_email,
      signup_headline: p.signup_headline || 'Get on the list', signup_body: p.signup_body || '',
      signup_button_label: p.signup_button_label || 'Join the list', status: p.status || 'draft',
      view_count: p.view_count || 0,
    })
    setEditing(true); setErr(''); setTrackFilter('')
  }
  const cancel = () => { setEditing(false); setForm(emptyPromo()); setErr('') }

  const set = (k: keyof Promo, v: any) => setForm(f => ({ ...f, [k]: v }))

  // Auto-suggest a slug from the headline (or the chosen track) until the user
  // types their own.
  const onHeadlineChange = (v: string) => {
    setForm(f => {
      const autoPrev = slugify(f.headline) || slugify(trackTitle(f.track_id))
      const next = { ...f, headline: v }
      if (!f.slug || f.slug === autoPrev) next.slug = slugify(v)
      return next
    })
  }
  const trackTitle = (tid: string) => tracks.find(t => t.id === tid)?.title || ''
  const onPickTrack = (tid: string) => {
    setForm(f => {
      const next = { ...f, track_id: tid }
      if (!f.slug && !f.headline) next.slug = slugify(trackTitle(tid))
      return next
    })
  }

  const uploadCover = async (file: File | null) => {
    if (!file) return
    setUploading(true)
    try {
      const { url } = await uploadToCloudinary(file, 'promos', 'image')
      set('cover_url', url)
    } catch (e) { alert('Upload failed: ' + (e as Error).message) }
    setUploading(false)
  }

  const save = async () => {
    setErr('')
    const slug = slugify(form.slug) || slugify(form.headline) || slugify(trackTitle(form.track_id))
    if (!form.track_id) { setErr('Pick a song first.'); return }
    if (!slug) { setErr('Add a headline or slug for the link.'); return }
    setSaving(true)
    const payload = {
      slug,
      track_id: form.track_id,
      headline: form.headline.trim() || null,
      blurb: form.blurb.trim() || null,
      cover_url: form.cover_url.trim() || null,
      cta_label: form.cta_label.trim() || 'Step onto our front porch for more new songs',
      cta_url: form.cta_url.trim() || '/welcome',
      collect_email: form.collect_email,
      signup_headline: form.signup_headline.trim() || 'Get on the list',
      signup_body: form.signup_body.trim() || null,
      signup_button_label: form.signup_button_label.trim() || 'Join the list',
      status: form.status,
    }
    // If editing, note the old song so it reverts to protected when the promo moves to a different track.
    const oldTrackId = form.id
      ? (await supabase.from('promos').select('track_id').eq('id', form.id).maybeSingle()).data?.track_id
      : null
    const resp = form.id
      ? await supabase.from('promos').update(payload).eq('id', form.id)
      : await supabase.from('promos').insert(payload)
    setSaving(false)
    if (resp.error) {
      setErr(resp.error.message.toLowerCase().includes('duplicate') || resp.error.message.includes('promos_slug_key')
        ? `The link /promo/${slug} is already taken — choose a different slug.`
        : resp.error.message)
      return
    }
    // Reconcile Cloudinary access: a published promo's song becomes public; a replaced song reverts.
    const toSync = Array.from(new Set([form.track_id, oldTrackId].filter(Boolean) as string[]))
    await Promise.all(toSync.map(id => syncTrackAccess(id)))
    setEditing(false); setForm(emptyPromo()); loadAll()
  }

  const remove = async (p: any) => {
    if (!window.confirm(`Delete the promo "${p.headline || trackTitle(p.track_id) || p.slug}"? This cannot be undone.`)) return
    const { error } = await supabase.from('promos').delete().eq('id', p.id)
    if (error) { alert('Could not delete: ' + error.message); return }
    // Its song reverts to protected (unless it's still a porch pick / on a $0 album).
    if (p.track_id) await syncTrackAccess(p.track_id)
    loadAll()
  }

  const copyLink = async (slug: string) => {
    try { await navigator.clipboard.writeText(`${origin}/promo/${slug}`) } catch { /* blocked */ }
  }

  const filteredTracks = tracks.filter(t => {
    if (!trackFilter.trim()) return true
    const q = trackFilter.toLowerCase()
    return (t.title || '').toLowerCase().includes(q) || (artistNames[t.artist_id || ''] || '').toLowerCase().includes(q)
  }).slice(0, 60)

  return (
    <div style={s.page}>
      <h1 style={s.h1}>Promo Links</h1>
      <p style={s.subtitle}>Single-song landing pages for sharing. Each lives at <code>/promo/&lt;slug&gt;</code> — free to play, with an optional email capture (tagged <code>promo:&lt;slug&gt;</code>) and a front-porch button.</p>

      {!editing && (
        <button style={s.btn} onClick={startNew}>+ New promo</button>
      )}

      {editing && (
        <div style={s.card}>
          <div style={s.sectionTitle}>{form.id ? 'Edit promo' : 'New promo'}</div>

          {/* Song picker */}
          <div style={s.field}>
            <label style={s.label}>Song *</label>
            <input style={{ ...s.input, marginBottom: '8px' }} placeholder="Filter by song or artist…" value={trackFilter} onChange={e => setTrackFilter(e.target.value)} />
            <select style={s.select} value={form.track_id} onChange={e => onPickTrack(e.target.value)}>
              <option value="">— pick a published song —</option>
              {filteredTracks.map(t => (
                <option key={t.id} value={t.id}>{t.title || '(untitled)'}{t.artist_id && artistNames[t.artist_id] ? ` — ${artistNames[t.artist_id]}` : ''}</option>
              ))}
            </select>
            {selectedTrack && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '10px' }}>
                <img src={form.cover_url || selectedTrack.track_image_url || ''} alt="" style={{ width: '44px', height: '44px', borderRadius: '8px', objectFit: 'cover', background: 'var(--bg-card)' }} />
                <div style={s.manageMeta}>{selectedTrack.title}{selectedTrack.artist_id && artistNames[selectedTrack.artist_id] ? ` — ${artistNames[selectedTrack.artist_id]}` : ''}</div>
              </div>
            )}
          </div>

          <div style={s.row}>
            <div>
              <label style={s.label}>Headline <span style={{ color: 'var(--text-muted)' }}>(optional)</span></label>
              <input style={s.input} placeholder={selectedTrack?.title || 'Defaults to the song title'} value={form.headline} onChange={e => onHeadlineChange(e.target.value)} />
            </div>
            <div>
              <label style={s.label}>Link slug *</label>
              <input style={s.input} placeholder="my-new-single" value={form.slug} onChange={e => set('slug', e.target.value)} />
              <div style={s.hint}>{origin}/promo/{slugify(form.slug) || slugify(form.headline) || slugify(trackTitle(form.track_id)) || '…'}</div>
            </div>
          </div>

          <div style={s.field}>
            <label style={s.label}>Blurb <span style={{ color: 'var(--text-muted)' }}>(optional)</span></label>
            <textarea style={s.textarea} placeholder="A line or two of copy under the title." value={form.blurb} onChange={e => set('blurb', e.target.value)} />
          </div>

          <div style={s.field}>
            <label style={s.label}>Cover image <span style={{ color: 'var(--text-muted)' }}>(optional — defaults to the song's art)</span></label>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input style={{ ...s.input, flex: 1, minWidth: '220px' }} placeholder="https://… or upload →" value={form.cover_url} onChange={e => set('cover_url', e.target.value)} />
              <label style={{ ...s.btnGhost, display: 'inline-block', cursor: uploading ? 'default' : 'pointer' }}>
                {uploading ? 'Uploading…' : 'Upload'}
                <input type="file" accept="image/*" style={{ display: 'none' }} disabled={uploading} onChange={e => { uploadCover(e.target.files?.[0] || null); e.target.value = '' }} />
              </label>
            </div>
          </div>

          <div style={s.divider} />

          {/* Email capture */}
          <div style={s.toggleRow} onClick={() => set('collect_email', !form.collect_email)}>
            <input type="checkbox" checked={form.collect_email} onChange={e => set('collect_email', e.target.checked)} style={{ width: '16px', height: '16px' }} />
            <span style={{ fontSize: '14px', color: 'var(--text-primary)', fontWeight: 500 }}>Show an email signup on this page</span>
          </div>
          {form.collect_email && (
            <>
              <div style={s.row}>
                <div>
                  <label style={s.label}>Signup headline</label>
                  <input style={s.input} value={form.signup_headline} onChange={e => set('signup_headline', e.target.value)} />
                </div>
                <div>
                  <label style={s.label}>Button label</label>
                  <input style={s.input} value={form.signup_button_label} onChange={e => set('signup_button_label', e.target.value)} />
                </div>
              </div>
              <div style={s.field}>
                <label style={s.label}>Signup body <span style={{ color: 'var(--text-muted)' }}>(optional)</span></label>
                <textarea style={s.textarea} placeholder="Why join? One short line." value={form.signup_body} onChange={e => set('signup_body', e.target.value)} />
              </div>
            </>
          )}

          <div style={s.divider} />

          {/* CTA + status */}
          <div style={s.row}>
            <div>
              <label style={s.label}>Button label (call-to-action)</label>
              <input style={s.input} value={form.cta_label} onChange={e => set('cta_label', e.target.value)} />
            </div>
            <div>
              <label style={s.label}>Button link</label>
              <input style={s.input} value={form.cta_url} onChange={e => set('cta_url', e.target.value)} />
              <div style={s.hint}>Where the CTA goes — e.g. /welcome (the porch) or /holding.</div>
            </div>
          </div>
          <div style={s.field}>
            <label style={s.label}>Status</label>
            <select style={s.select} value={form.status} onChange={e => set('status', e.target.value)}>
              <option value="draft">Draft (not public)</option>
              <option value="published">Published (live)</option>
            </select>
          </div>

          {err && <div style={{ color: '#dc3c3c', fontSize: '13px', marginBottom: '14px' }}>{err}</div>}

          <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
            <button style={s.btn} onClick={save} disabled={saving}>{saving ? 'Saving…' : form.id ? 'Save changes' : 'Create promo'}</button>
            <button style={s.btnSecondary} onClick={cancel}>Cancel</button>
          </div>
        </div>
      )}

      {/* Existing promos */}
      {!editing && (
        <div style={{ marginTop: '28px' }}>
          <div style={s.sectionTitle}>Your promos ({promos.length})</div>
          {promos.length === 0 && <div style={s.manageMeta}>No promos yet. Create one to get a shareable /promo link.</div>}
          {promos.map(p => (
            <div key={p.id} style={s.manageRow}>
              <div style={{ minWidth: 0 }}>
                <div style={s.manageLabel}>
                  {p.headline || trackTitle(p.track_id) || '(untitled)'}
                  <span style={s.badge(p.status === 'published')}>{p.status === 'published' ? 'Live' : 'Draft'}</span>
                </div>
                <div style={s.manageMeta}>/promo/{p.slug} · {p.view_count || 0} views{p.collect_email ? ' · email on' : ''}</div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
                <button style={s.btnGhost} onClick={() => copyLink(p.slug)}>Copy link</button>
                <a style={{ ...s.btnGhost, textDecoration: 'none' }} href={`/promo/${p.slug}`} target="_blank" rel="noopener noreferrer">Open</a>
                <button style={s.btnEdit} onClick={() => startEdit(p)}>Edit</button>
                <button style={s.btnDanger} onClick={() => remove(p)}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
