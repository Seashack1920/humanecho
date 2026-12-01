'use client'

/**
 * Specialty Album / DJ Show builder.
 *
 * Activates the dormant radio engine (avatar_djs + dj_drops + radio_playlists +
 * radio_playlist_items) as the "specialty album" system:
 *   - a show is a DJ-hosted, ordered compilation of EXISTING tracks (no re-upload)
 *     interleaved with DJ "drops" (audio or video segments).
 *   - access_mode decides who sees it:
 *       gated   = public landing, free preview above an email gate (promo / list-building)
 *       open    = public, plays with a dismissible signup overlay
 *       members = subscriber-only, behind the subscription wall
 *   - signup_config holds the per-album email-window copy + the source tag that
 *     attributes every capture (email_captures.source) to this album.
 *
 * Auth: protected by app/admin/layout.tsx (admin-only). Writes go through the
 * browser supabase client under the p_admin_write / is_admin() RLS policy.
 */

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'

// ─── Styles (mirrors app/admin/escapes) ─────────────────────────────────────────

const s: Record<string, any> = {
  page:         { maxWidth: '920px', margin: '0 auto', padding: '40px 24px', fontFamily: 'DM Sans, sans-serif' },
  h1:           { fontFamily: 'Playfair Display, serif', fontSize: '32px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '8px' },
  subtitle:     { fontSize: '14px', color: 'var(--text-muted)', marginBottom: '32px' },
  topRow:       { display: 'flex', gap: '8px', marginBottom: '28px', flexWrap: 'wrap' as const, alignItems: 'center' },
  card:         { background: 'var(--bg-secondary)', borderRadius: '16px', padding: '28px', marginBottom: '24px', border: '1px solid var(--border)' },
  label:        { display: 'block', fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)', marginBottom: '6px' },
  input:        { width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '14px', outline: 'none', boxSizing: 'border-box' as const },
  select:       { width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '14px', outline: 'none', boxSizing: 'border-box' as const },
  textarea:     { width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '14px', outline: 'none', boxSizing: 'border-box' as const, minHeight: '70px', resize: 'vertical' as const },
  row:          { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' },
  field:        { marginBottom: '16px' },
  btn:          { padding: '12px 28px', borderRadius: '8px', background: 'var(--accent-primary)', color: 'white', fontSize: '15px', fontWeight: '500', border: 'none', cursor: 'pointer' },
  btnSecondary: { padding: '12px 28px', borderRadius: '8px', background: 'none', color: 'var(--text-secondary)', fontSize: '15px', border: '1px solid var(--border)', cursor: 'pointer' },
  btnSmall:     { padding: '6px 14px', borderRadius: '6px', background: 'var(--accent-primary)', color: 'white', fontSize: '13px', border: 'none', cursor: 'pointer' },
  btnEdit:      { padding: '8px 16px', borderRadius: '6px', background: 'var(--bg-card)', color: 'var(--text-secondary)', fontSize: '13px', border: '1px solid var(--border)', cursor: 'pointer', marginRight: '8px' },
  btnCancel:    { padding: '8px 16px', borderRadius: '6px', background: 'none', color: 'var(--text-muted)', fontSize: '13px', border: '1px solid var(--border)', cursor: 'pointer' },
  btnDanger:    { padding: '8px 16px', borderRadius: '6px', background: 'rgba(220,60,60,0.1)', color: '#dc3c3c', fontSize: '13px', border: '1px solid rgba(220,60,60,0.3)', cursor: 'pointer' },
  btnGhost:     { padding: '6px 12px', borderRadius: '6px', background: 'none', color: 'var(--text-muted)', fontSize: '13px', border: '1px solid var(--border)', cursor: 'pointer' },
  sectionTitle: { fontFamily: 'Playfair Display, serif', fontSize: '18px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '16px' },
  divider:      { height: '1px', background: 'var(--border)', margin: '20px 0' },
  manageRow:    { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderRadius: '10px', background: 'var(--bg-card)', border: '1px solid var(--border)', marginBottom: '8px' },
  manageLabel:  { fontSize: '14px', fontWeight: '500', color: 'var(--text-primary)' },
  manageMeta:   { fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' },
  badge:        (color: string) => ({ display: 'inline-block', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: '500', marginLeft: '8px', background: color === 'green' ? 'rgba(43,180,100,0.15)' : color === 'blue' ? 'rgba(43,122,143,0.15)' : color === 'amber' ? 'rgba(212,130,58,0.15)' : 'rgba(150,150,150,0.15)', color: color === 'green' ? '#2bb464' : color === 'blue' ? 'var(--accent-primary)' : color === 'amber' ? '#d4823a' : 'var(--text-muted)' }),
}

// ─── Types ───────────────────────────────────────────────────────────────────

type Dj      = { id: string; name: string; show_name: string | null; avatar_url: string | null; dj_type: string | null }
type Artist  = { id: string; name: string }
type TrackLite = { id: string; title: string | null; artist_id: string | null; track_image_url: string | null; status: string | null }
type Drop    = { id: string; dj_id: string; media_type: string; audio_url: string | null; video_url: string | null; transcript: string | null; mood: string }

type Item = {
  key: string            // stable client key for list rendering
  item_type: 'track' | 'drop'
  track_id: string | null
  drop_id: string | null
  is_preview: boolean
}

type SignupConfig = { headline?: string; body?: string; source?: string; button_label?: string }

type Show = {
  id: string | null
  dj_id: string
  title: string
  slug: string
  description: string
  cover_url: string
  status: string
  scheduled_at: string   // datetime-local value (local), '' = none
  expires_at: string
  is_featured: boolean
  access_mode: 'gated' | 'open' | 'members'
  signup_config: SignupConfig
}

const ACCESS_MODES = [
  { value: 'gated',   label: '🔒 Email gate',       desc: 'Public landing + free preview; email unlocks the full show. Grows the mailing list.' },
  { value: 'open',    label: '🌐 Open (soft ask)',  desc: 'Whole show plays publicly; a dismissible signup window overlays it.' },
  { value: 'members', label: '⭐ Subscribers only',  desc: 'Behind the subscription wall — never public. For member-exclusive DJ shows.' },
]

const emptyShow = (): Show => ({
  id: null, dj_id: '', title: '', slug: '', description: '', cover_url: '',
  status: 'draft', scheduled_at: '', expires_at: '', is_featured: false,
  access_mode: 'gated', signup_config: {},
})

// ─── Helpers ──────────────────────────────────────────────────────────────────

function slugify(text: string): string {
  return (text || '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
}

// ISO (UTC) → value for <input type="datetime-local"> (local wall time)
function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}
// datetime-local value → ISO (UTC), or null
function fromLocalInput(val: string): string | null {
  if (!val) return null
  const d = new Date(val)
  return isNaN(d.getTime()) ? null : d.toISOString()
}

function newKey() { return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }

// ─── Inline media uploader (cover image, or a drop's audio/video) ───────────────

function MediaUploader({ accept, resource, folder, value, onChange, hint }: {
  accept: string
  resource: 'image' | 'video'
  folder: string
  value: string
  onChange: (url: string) => void
  hint?: string
}) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  const handleFile = async (file: File) => {
    setError(''); setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('upload_preset', 'humanecho_upload')
      fd.append('folder', folder)
      const res = await fetch(`https://api.cloudinary.com/v1_1/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/${resource}/upload`, { method: 'POST', body: fd })
      const data = await res.json()
      if (data.error) throw new Error(data.error.message)
      onChange(data.secure_url)
    } catch (err) { setError((err as Error).message) }
    setUploading(false)
  }

  return (
    <div>
      {value && (
        <div style={{ marginBottom: '10px' }}>
          {resource === 'image'
            ? <img src={value} alt="" style={{ maxWidth: '100%', maxHeight: '150px', borderRadius: '8px', objectFit: 'cover', border: '1px solid var(--border)' }} />
            : <video src={value} controls style={{ maxWidth: '100%', maxHeight: '160px', borderRadius: '8px', border: '1px solid var(--border)' }} />}
          <div><button onClick={() => onChange('')} style={{ ...s.btnDanger, marginTop: '6px', fontSize: '12px', padding: '4px 10px' }}>Remove</button></div>
        </div>
      )}
      <label style={{ display: 'flex', flexDirection: 'column' as const, alignItems: 'center', justifyContent: 'center', padding: '16px', borderRadius: '8px', border: '2px dashed var(--border)', background: 'var(--bg-card)', cursor: uploading ? 'not-allowed' : 'pointer', gap: '4px' }}>
        <input type="file" accept={accept} style={{ display: 'none' }} disabled={uploading} onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }} />
        <div style={{ fontSize: '20px' }}>{uploading ? '⏳' : resource === 'image' ? '📷' : '🎬'}</div>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{uploading ? 'Uploading…' : value ? 'Click to replace' : 'Click to upload'}</div>
        {hint && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{hint}</div>}
      </label>
      {error && <div style={{ fontSize: '12px', color: '#dc3c3c', marginTop: '6px' }}>{error}</div>}
    </div>
  )
}

// ─── New-drop form ──────────────────────────────────────────────────────────────

function NewDropForm({ djId, onCreated, onCancel }: {
  djId: string
  onCreated: (drop: Drop) => void
  onCancel: () => void
}) {
  const [mediaType, setMediaType] = useState<'audio' | 'video'>('audio')
  const [url, setUrl] = useState('')
  const [mood, setMood] = useState('')
  const [transcript, setTranscript] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const save = async () => {
    if (!url) { setErr('Upload the audio or video first.'); return }
    if (!mood.trim()) { setErr('Give the drop a mood/label (e.g. “warm intro”).'); return }
    setSaving(true); setErr('')
    const payload: any = {
      dj_id: djId,
      media_type: mediaType,
      mood: mood.trim(),
      transcript: transcript.trim() || null,
      audio_url: mediaType === 'audio' ? url : null,
      video_url: mediaType === 'video' ? url : null,
    }
    const { data, error } = await supabase.from('dj_drops').insert(payload).select('*').single()
    setSaving(false)
    if (error) { setErr(error.message); return }
    onCreated(data as Drop)
  }

  return (
    <div style={{ padding: '16px', borderRadius: '10px', background: 'var(--bg-card)', border: '1px solid var(--accent-primary)', marginTop: '10px' }}>
      <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '12px' }}>＋ New DJ drop</div>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
        {(['audio', 'video'] as const).map(m => (
          <button key={m} onClick={() => { setMediaType(m); setUrl('') }} style={{ padding: '6px 16px', borderRadius: '20px', fontSize: '13px', border: '1px solid var(--border)', cursor: 'pointer', background: mediaType === m ? 'var(--accent-primary)' : 'none', color: mediaType === m ? 'white' : 'var(--text-muted)' }}>
            {m === 'audio' ? '🎵 Audio' : '🎬 Video'}
          </button>
        ))}
      </div>
      <div style={s.field}>
        <MediaUploader
          accept={mediaType === 'audio' ? 'audio/*' : 'video/*'}
          resource={mediaType === 'audio' ? 'video' : 'video'}  /* audio stored under video resource type on Cloudinary */
          folder={`radio/drops/${mediaType}`}
          value={url}
          onChange={setUrl}
          hint={mediaType === 'audio' ? 'MP3, WAV, M4A' : 'MP4, MOV, WebM'}
        />
      </div>
      <div style={s.row}>
        <div>
          <label style={s.label}>Mood / label *</label>
          <input style={s.input} value={mood} onChange={e => setMood(e.target.value)} placeholder="warm intro, going to break, sign-off…" />
        </div>
        <div>
          <label style={s.label}>Transcript (optional)</label>
          <input style={s.input} value={transcript} onChange={e => setTranscript(e.target.value)} placeholder="What the DJ says" />
        </div>
      </div>
      {err && <div style={{ fontSize: '12px', color: '#dc3c3c', marginBottom: '8px' }}>{err}</div>}
      <div>
        <button onClick={save} disabled={saving} style={s.btnSmall}>{saving ? 'Saving…' : 'Save drop'}</button>
        <button onClick={onCancel} style={{ ...s.btnCancel, marginLeft: '8px' }}>Cancel</button>
      </div>
    </div>
  )
}

// ─── Main ────────────────────────────────────────────────────────────────────

export default function AdminRadio() {
  const [loading, setLoading] = useState(true)
  const [shows, setShows] = useState<any[]>([])
  const [djs, setDjs] = useState<Dj[]>([])
  const [artists, setArtists] = useState<Artist[]>([])
  const [tracks, setTracks] = useState<TrackLite[]>([])
  const [drops, setDrops] = useState<Drop[]>([])

  const [editing, setEditing] = useState<Show | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [showNewDrop, setShowNewDrop] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)

  const artistName = useCallback((id: string | null) => artists.find(a => a.id === id)?.name || 'Unknown artist', [artists])

  const load = useCallback(async () => {
    setLoading(true)
    const [sh, dj, ar, tr, dr] = await Promise.all([
      supabase.from('radio_playlists').select('*').order('created_at', { ascending: false }),
      supabase.from('avatar_djs').select('id, name, show_name, avatar_url, dj_type').order('display_order', { nullsFirst: false }).order('name'),
      supabase.from('artists').select('id, name').order('name'),
      supabase.from('tracks').select('id, title, artist_id, track_image_url, status').is('deleted_at', null).order('title'),
      supabase.from('dj_drops').select('*').order('created_at', { ascending: false }),
    ])
    setShows(sh.data || [])
    setDjs((dj.data as Dj[]) || [])
    setArtists((ar.data as Artist[]) || [])
    setTracks((tr.data as TrackLite[]) || [])
    setDrops((dr.data as Drop[]) || [])
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const startNew = () => {
    setEditing(emptyShow()); setItems([]); setSlugEdited(false); setShowNewDrop(false); setSaveMsg('')
  }

  const startEdit = async (row: any) => {
    setEditing({
      id: row.id,
      dj_id: row.dj_id || '',
      title: row.title || '',
      slug: row.slug || '',
      description: row.description || '',
      cover_url: row.cover_url || '',
      status: row.status || 'draft',
      scheduled_at: toLocalInput(row.scheduled_at),
      expires_at: toLocalInput(row.expires_at),
      is_featured: !!row.is_featured,
      access_mode: (row.access_mode || 'gated'),
      signup_config: row.signup_config || {},
    })
    setSlugEdited(true); setShowNewDrop(false); setSaveMsg('')
    const { data } = await supabase.from('radio_playlist_items').select('*').eq('playlist_id', row.id).order('position')
    setItems((data || []).map((it: any) => ({
      key: newKey(),
      item_type: it.item_type,
      track_id: it.track_id,
      drop_id: it.drop_id,
      is_preview: !!it.is_preview,
    })))
  }

  const setField = (patch: Partial<Show>) => setEditing(e => e ? { ...e, ...patch } : e)
  const setSignup = (patch: Partial<SignupConfig>) => setEditing(e => e ? { ...e, signup_config: { ...e.signup_config, ...patch } } : e)

  const onTitle = (title: string) => setField({ title, slug: slugEdited ? editing?.slug : slugify(title) })

  const addTrack = (track_id: string) => {
    if (!track_id) return
    setItems(prev => [...prev, { key: newKey(), item_type: 'track', track_id, drop_id: null, is_preview: false }])
  }
  const addDrop = (drop_id: string) => {
    if (!drop_id) return
    setItems(prev => [...prev, { key: newKey(), item_type: 'drop', track_id: null, drop_id, is_preview: false }])
  }
  const move = (idx: number, dir: -1 | 1) => {
    setItems(prev => {
      const next = [...prev]
      const j = idx + dir
      if (j < 0 || j >= next.length) return prev
      ;[next[idx], next[j]] = [next[j], next[idx]]
      return next
    })
  }
  const removeItem = (key: string) => setItems(prev => prev.filter(i => i.key !== key))
  const togglePreview = (key: string) => setItems(prev => prev.map(i => i.key === key ? { ...i, is_preview: !i.is_preview } : i))

  const itemLabel = (it: Item): { title: string; meta: string } => {
    if (it.item_type === 'track') {
      const t = tracks.find(x => x.id === it.track_id)
      return { title: t?.title || '(missing track)', meta: `🎵 Track · ${artistName(t?.artist_id || null)}` }
    }
    const d = drops.find(x => x.id === it.drop_id)
    return { title: d?.mood || '(missing drop)', meta: `🎙 Drop · ${d?.media_type || '?'}${d?.transcript ? ' · “' + d.transcript.slice(0, 40) + '”' : ''}` }
  }

  const djDrops = editing ? drops.filter(d => d.dj_id === editing.dj_id) : []

  const save = async () => {
    if (!editing) return
    if (!editing.dj_id) { setSaveMsg('Pick a DJ.'); return }
    if (!editing.title.trim()) { setSaveMsg('Give the album a title.'); return }
    const slug = slugify(editing.slug || editing.title)
    if (!slug) { setSaveMsg('A URL slug is required.'); return }

    // Heads-up: publishing a PUBLIC album (gated/open) that references
    // unpublished songs will make those songs playable on the album page.
    if (editing.status === 'published' && editing.access_mode !== 'members') {
      const risky = items
        .filter(it => it.item_type === 'track')
        .map(it => tracks.find(t => t.id === it.track_id))
        .filter((t): t is TrackLite => !!t && !!t.status && t.status !== 'published')
      // de-dupe by id
      const seen = new Set<string>()
      const uniq = risky.filter(t => (seen.has(t.id) ? false : (seen.add(t.id), true)))
      if (uniq.length) {
        const ok = window.confirm(
          `This album is public, but it includes ${uniq.length} song(s) that aren't published:\n\n` +
          uniq.map(t => `• ${t.title || '(untitled)'} — ${t.status}`).join('\n') +
          `\n\nPublishing will make them playable on the album page. Continue?`
        )
        if (!ok) return
      }
    }

    setSaving(true); setSaveMsg('')

    const payload: any = {
      dj_id: editing.dj_id,
      title: editing.title.trim(),
      slug,
      description: editing.description.trim() || null,
      cover_url: editing.cover_url || null,
      status: editing.status,
      scheduled_at: fromLocalInput(editing.scheduled_at),
      expires_at: fromLocalInput(editing.expires_at),
      is_featured: editing.is_featured,
      access_mode: editing.access_mode,
      signup_config: editing.access_mode === 'members' ? {} : {
        headline: editing.signup_config.headline?.trim() || '',
        body: editing.signup_config.body?.trim() || '',
        source: (editing.signup_config.source?.trim() || slug),
        button_label: editing.signup_config.button_label?.trim() || '',
      },
      updated_at: new Date().toISOString(),
    }

    let showId = editing.id
    if (showId) {
      const { error } = await supabase.from('radio_playlists').update(payload).eq('id', showId)
      if (error) { setSaving(false); setSaveMsg('Save failed: ' + error.message); return }
    } else {
      const { data, error } = await supabase.from('radio_playlists').insert(payload).select('id').single()
      if (error || !data) { setSaving(false); setSaveMsg('Save failed: ' + (error?.message || 'no id')); return }
      showId = data.id
    }

    // Replace the running order wholesale (simple + reliable for admin use).
    await supabase.from('radio_playlist_items').delete().eq('playlist_id', showId)
    if (items.length) {
      const rows = items.map((it, i) => ({
        playlist_id: showId,
        position: i,
        item_type: it.item_type,
        track_id: it.item_type === 'track' ? it.track_id : null,
        drop_id: it.item_type === 'drop' ? it.drop_id : null,
        is_preview: it.is_preview,
      }))
      const { error } = await supabase.from('radio_playlist_items').insert(rows)
      if (error) { setSaving(false); setSaveMsg('Saved the album, but the track list failed: ' + error.message); return }
    }

    setSaving(false)
    setSaveMsg('Saved ✓')
    await load()
    setEditing(e => e ? { ...e, id: showId } : e)
  }

  // ─── Render: list ────────────────────────────────────────────────────────────
  if (!editing) {
    return (
      <div style={s.page}>
        <h1 style={s.h1}>🎙 Specialty Albums & DJ Shows</h1>
        <p style={s.subtitle}>DJ-hosted compilations of existing songs — email-gated promos or subscriber-only shows.</p>
        <div style={s.topRow}>
          <button onClick={startNew} style={s.btn}>＋ New Specialty Album</button>
          <a href="/admin/content" style={s.btnSecondary}>← Admin hub</a>
        </div>

        {loading ? (
          <div style={{ color: 'var(--text-muted)' }}>Loading…</div>
        ) : shows.length === 0 ? (
          <div style={{ ...s.card, textAlign: 'center', color: 'var(--text-muted)' }}>
            No specialty albums yet. Create your first one — a Christmas album is a great start.
          </div>
        ) : (
          shows.map(row => {
            const dj = djs.find(d => d.id === row.dj_id)
            const mode = ACCESS_MODES.find(m => m.value === row.access_mode)
            return (
              <div key={row.id} style={s.manageRow}>
                <div>
                  <div style={s.manageLabel}>
                    {row.title}
                    <span style={s.badge(row.status === 'published' ? 'green' : 'grey')}>{row.status}</span>
                    <span style={s.badge(row.access_mode === 'members' ? 'amber' : 'blue')}>{mode?.label || row.access_mode}</span>
                    {row.is_featured && <span style={s.badge('green')}>★ featured</span>}
                  </div>
                  <div style={s.manageMeta}>
                    Hosted by {dj?.name || '—'}{dj?.show_name ? ` · ${dj.show_name}` : ''} · /album/{row.slug || '—'}
                  </div>
                </div>
                <div>
                  {row.slug && <a href={`/album/${row.slug}`} target="_blank" rel="noreferrer" style={s.btnGhost}>View ↗</a>}
                  <button onClick={() => startEdit(row)} style={{ ...s.btnEdit, marginLeft: '8px' }}>Edit</button>
                </div>
              </div>
            )
          })
        )}
      </div>
    )
  }

  // ─── Render: editor ──────────────────────────────────────────────────────────
  const dj = djs.find(d => d.id === editing.dj_id)
  return (
    <div style={s.page}>
      <div style={s.topRow}>
        <button onClick={() => { setEditing(null); load() }} style={s.btnSecondary}>← All albums</button>
        {editing.slug && editing.id && <a href={`/album/${editing.slug}`} target="_blank" rel="noreferrer" style={s.btnGhost}>View ↗</a>}
      </div>
      <h1 style={s.h1}>{editing.id ? 'Edit album' : 'New specialty album'}</h1>
      <p style={s.subtitle}>Hosted, ordered compilation of existing songs + DJ drops.</p>

      {/* Details */}
      <div style={s.card}>
        <div style={s.sectionTitle}>Album details</div>
        <div style={s.field}>
          <label style={s.label}>Host DJ *</label>
          <select style={s.select} value={editing.dj_id} onChange={e => setField({ dj_id: e.target.value })}>
            <option value="">— choose a DJ —</option>
            {djs.map(d => <option key={d.id} value={d.id}>{d.name}{d.show_name ? ` — ${d.show_name}` : ''}</option>)}
          </select>
        </div>
        <div style={s.row}>
          <div>
            <label style={s.label}>Title *</label>
            <input style={s.input} value={editing.title} onChange={e => onTitle(e.target.value)} placeholder="Human Echo Christmas" />
          </div>
          <div>
            <label style={s.label}>URL slug *</label>
            <input style={s.input} value={editing.slug} onChange={e => { setSlugEdited(true); setField({ slug: slugify(e.target.value) }) }} placeholder="human-echo-christmas" />
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>/album/{editing.slug || 'your-slug'}</div>
          </div>
        </div>
        <div style={s.field}>
          <label style={s.label}>Description</label>
          <textarea style={s.textarea} value={editing.description} onChange={e => setField({ description: e.target.value })} placeholder="What this album is — the text that greets listeners on the page." />
        </div>
        <div style={s.field}>
          <label style={s.label}>Cover image</label>
          <MediaUploader accept="image/*" resource="image" folder="radio/covers" value={editing.cover_url} onChange={url => setField({ cover_url: url })} hint="Wide cover, 1600×900 recommended" />
        </div>
        <div style={s.row}>
          <div>
            <label style={s.label}>Goes live (optional)</label>
            <input type="datetime-local" style={s.input} value={editing.scheduled_at} onChange={e => setField({ scheduled_at: e.target.value })} />
          </div>
          <div>
            <label style={s.label}>Retires (optional)</label>
            <input type="datetime-local" style={s.input} value={editing.expires_at} onChange={e => setField({ expires_at: e.target.value })} />
          </div>
        </div>
        <div style={s.row}>
          <div>
            <label style={s.label}>Status</label>
            <select style={s.select} value={editing.status} onChange={e => setField({ status: e.target.value })}>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: '10px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={editing.is_featured} onChange={e => setField({ is_featured: e.target.checked })} />
              ★ Feature this album
            </label>
          </div>
        </div>
      </div>

      {/* Access */}
      <div style={s.card}>
        <div style={s.sectionTitle}>Who can see it</div>
        <div style={{ display: 'grid', gap: '10px' }}>
          {ACCESS_MODES.map(m => {
            const active = editing.access_mode === m.value
            return (
              <label key={m.value} style={{ display: 'flex', gap: '12px', padding: '14px', borderRadius: '10px', border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border)'}`, background: active ? 'rgba(43,122,143,0.08)' : 'var(--bg-card)', cursor: 'pointer' }}>
                <input type="radio" name="access_mode" checked={active} onChange={() => setField({ access_mode: m.value as any })} style={{ marginTop: '3px' }} />
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{m.label}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{m.desc}</div>
                </div>
              </label>
            )
          })}
        </div>
      </div>

      {/* Email window */}
      {editing.access_mode !== 'members' && (
        <div style={s.card}>
          <div style={s.sectionTitle}>Email window</div>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '-8px', marginBottom: '16px' }}>
            {editing.access_mode === 'gated'
              ? 'Shown above the gate. The full album unlocks after a visitor enters their email.'
              : 'Shown as a dismissible overlay while the album plays.'}
          </p>
          <div style={s.field}>
            <label style={s.label}>Headline</label>
            <input style={s.input} value={editing.signup_config.headline || ''} onChange={e => setSignup({ headline: e.target.value })} placeholder="Unlock the Human Echo Christmas album" />
          </div>
          <div style={s.field}>
            <label style={s.label}>Body</label>
            <textarea style={s.textarea} value={editing.signup_config.body || ''} onChange={e => setSignup({ body: e.target.value })} placeholder="Drop your email and the whole DJ-hosted album is yours for the season." />
          </div>
          <div style={s.row}>
            <div>
              <label style={s.label}>Button label</label>
              <input style={s.input} value={editing.signup_config.button_label || ''} onChange={e => setSignup({ button_label: e.target.value })} placeholder="Unlock the album" />
            </div>
            <div>
              <label style={s.label}>Source tag</label>
              <input style={s.input} value={editing.signup_config.source || ''} onChange={e => setSignup({ source: slugify(e.target.value) })} placeholder={editing.slug || 'christmas-2026'} />
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Tags each signup so you know this album brought them in. Defaults to the slug.</div>
            </div>
          </div>
        </div>
      )}

      {/* Running order */}
      <div style={s.card}>
        <div style={s.sectionTitle}>Running order</div>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '-8px', marginBottom: '16px' }}>
          Add existing songs and DJ drops in play order. Songs are referenced, never re-uploaded.
          {editing.access_mode === 'gated' && ' Mark the DJ intro (or a taster track) as the ⭐ free preview — that’s what plays above the email gate.'}
        </p>

        {items.length === 0 && <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '14px' }}>Nothing added yet.</div>}

        {items.map((it, idx) => {
          const { title, meta } = itemLabel(it)
          return (
            <div key={it.key} style={{ ...s.manageRow, border: it.is_preview ? '1px solid var(--accent-primary)' : '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)', width: '20px' }}>{idx + 1}</span>
                <div>
                  <div style={s.manageLabel}>{title}{it.is_preview && <span style={s.badge('blue')}>⭐ free preview</span>}</div>
                  <div style={s.manageMeta}>{meta}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {editing.access_mode === 'gated' && (
                  <button onClick={() => togglePreview(it.key)} title="Toggle free preview" style={s.btnGhost}>{it.is_preview ? '★' : '☆'}</button>
                )}
                <button onClick={() => move(idx, -1)} disabled={idx === 0} style={s.btnGhost}>↑</button>
                <button onClick={() => move(idx, 1)} disabled={idx === items.length - 1} style={s.btnGhost}>↓</button>
                <button onClick={() => removeItem(it.key)} style={s.btnDanger}>Remove</button>
              </div>
            </div>
          )
        })}

        <div style={s.divider} />

        <div style={s.row}>
          <div>
            <label style={s.label}>Add a song</label>
            <select style={s.select} value="" onChange={e => addTrack(e.target.value)}>
              <option value="">— pick a track —</option>
              {tracks.map(t => {
                const st = t.status || 'unknown'
                const tag = st === 'published' ? 'published' : `⚠ ${st}`
                return <option key={t.id} value={t.id}>{t.title || '(untitled)'} — {artistName(t.artist_id)} · {tag}</option>
              })}
            </select>
          </div>
          <div>
            <label style={s.label}>Add a DJ drop{dj ? ` (${dj.name})` : ''}</label>
            <select style={s.select} value="" onChange={e => addDrop(e.target.value)} disabled={!editing.dj_id}>
              <option value="">{editing.dj_id ? '— pick a drop —' : 'choose a DJ first'}</option>
              {djDrops.map(d => <option key={d.id} value={d.id}>{d.mood} · {d.media_type}{d.transcript ? ` — ${d.transcript.slice(0, 30)}` : ''}</option>)}
            </select>
            {editing.dj_id && (
              <button onClick={() => setShowNewDrop(v => !v)} style={{ ...s.btnGhost, marginTop: '8px' }}>
                {showNewDrop ? 'Close' : '＋ New drop for this DJ'}
              </button>
            )}
          </div>
        </div>

        {showNewDrop && editing.dj_id && (
          <NewDropForm
            djId={editing.dj_id}
            onCreated={(drop) => { setDrops(prev => [drop, ...prev]); addDrop(drop.id); setShowNewDrop(false) }}
            onCancel={() => setShowNewDrop(false)}
          />
        )}
      </div>

      {/* Save */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '60px' }}>
        <button onClick={save} disabled={saving} style={s.btn}>{saving ? 'Saving…' : editing.id ? 'Save changes' : 'Create album'}</button>
        <button onClick={() => { setEditing(null); load() }} style={s.btnCancel}>Cancel</button>
        {saveMsg && <span style={{ fontSize: '13px', color: saveMsg.startsWith('Saved') ? '#2bb464' : '#dc3c3c' }}>{saveMsg}</span>}
      </div>
    </div>
  )
}
