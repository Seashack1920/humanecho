'use client'

// Public viewer for a shared specialty album / DJ show (/radio/[slug]).
// Access modes (from radio_playlists.access_mode):
//   open    → the whole show plays publicly; a dismissible signup invite.
//   gated   → 'preview' songs play for all; the rest unlock after the visitor
//             gives their email (soft cookie he_radio_<slug>), which also grows
//             the mailing list (/api/email-signup, attributed to signup_config.source).
//   members → subscribers only; outsiders see a subscribe prompt.
// Protected songs stream here only via the /api/stream ?radio=<slug> grant, which
// re-checks preview / unlock-cookie server-side.

import { useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { usePlayer } from '@/context/PlayerContext'
import OriginMark from '@/components/OriginMark'

type Track = {
  id: string; title: string | null; duration: string | number | null
  cloudinary_url: string | null; track_image_url: string | null
  content_origin: string | null; artist_id: string | null; artist_name?: string
}
type Drop = { id: string; media_type: string; audio_url: string | null; video_url: string | null; mood: string | null; transcript: string | null }
type Dj = { id: string; name: string | null; show_name: string | null; avatar_url: string | null }
type Show = {
  id: string; title: string | null; description: string | null; cover_url: string | null
  status: string; access_mode: 'gated' | 'open' | 'members'; dj_id: string | null
  signup_config: { headline?: string; body?: string; source?: string; button_label?: string } | null
  expires_at: string | null
}
type Item = { kind: 'track' | 'drop'; is_preview: boolean; track?: Track; drop?: Drop }

function fmt(d: string | number | null): string {
  if (d == null) return ''
  if (typeof d === 'number') { if (!d) return ''; const m = Math.floor(d / 60), s = Math.floor(d % 60); return `${m}:${String(s).padStart(2, '0')}` }
  return String(d)
}

export default function RadioShowClient({ slug }: { slug: string }) {
  const { playTrack, currentTrack, isPlaying } = usePlayer()
  const [loading, setLoading] = useState(true)
  const [show, setShow] = useState<Show | null>(null)
  const [dj, setDj] = useState<Dj | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [unlocked, setUnlocked] = useState(false)
  const [isSubscriber, setIsSubscriber] = useState(false)
  const [email, setEmail] = useState('')
  const [gateState, setGateState] = useState<'idle' | 'saving' | 'done' | 'error'>('idle')
  const [gateErr, setGateErr] = useState('')
  const [dismissInvite, setDismissInvite] = useState(false)

  useEffect(() => {
    let off = false
    ;(async () => {
      setLoading(true)
      // Soft unlock cookie set after a previous email submit.
      if (typeof document !== 'undefined' && new RegExp(`(?:^|;\\s*)he_radio_${slug}=1(?:;|$)`).test(document.cookie)) {
        setUnlocked(true)
      }
      const { data: s } = await supabase
        .from('radio_playlists')
        .select('id, title, description, cover_url, status, access_mode, dj_id, signup_config, expires_at')
        .eq('slug', slug)
        .maybeSingle()
      if (off) return
      if (!s || s.status !== 'published') { setShow(null); setLoading(false); return }
      setShow(s as Show)

      // Members mode: allow only a logged-in subscriber (the stream route then
      // authorizes via normal member auth, not the radio grant).
      if ((s as Show).access_mode === 'members') {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          const { data: prof } = await supabase.from('profiles').select('is_subscriber, role').eq('id', user.id).maybeSingle()
          if (!off && (prof?.is_subscriber || prof?.role === 'admin')) setIsSubscriber(true)
        }
      }

      if (s.dj_id) {
        const { data: d } = await supabase.from('avatar_djs').select('id, name, show_name, avatar_url').eq('id', s.dj_id).maybeSingle()
        if (!off && d) setDj(d as Dj)
      }

      const { data: rows } = await supabase
        .from('radio_playlist_items')
        .select('item_type, track_id, drop_id, is_preview, position')
        .eq('playlist_id', s.id)
        .order('position', { ascending: true })
      if (off) return
      const trackIds = (rows || []).filter((r: any) => r.item_type === 'track' && r.track_id).map((r: any) => r.track_id)
      const dropIds = (rows || []).filter((r: any) => r.item_type === 'drop' && r.drop_id).map((r: any) => r.drop_id)

      let tById: Record<string, Track> = {}, dById: Record<string, Drop> = {}
      if (trackIds.length) {
        const { data: trk } = await supabase.from('tracks')
          .select('id, title, duration, cloudinary_url, track_image_url, content_origin, artist_id').in('id', trackIds)
        const ids = [...new Set((trk || []).map((t: any) => t.artist_id).filter(Boolean))]
        let nameById: Record<string, string> = {}
        if (ids.length) {
          const { data: arts } = await supabase.from('artists').select('id, name').in('id', ids as string[])
          nameById = Object.fromEntries((arts || []).map((a: any) => [a.id, a.name]))
        }
        tById = Object.fromEntries((trk || []).map((t: any) => [t.id, { ...t, artist_name: (t.artist_id && nameById[t.artist_id]) || 'Human Echo' }]))
      }
      if (dropIds.length) {
        const { data: dr } = await supabase.from('dj_drops').select('id, media_type, audio_url, video_url, mood, transcript').in('id', dropIds)
        dById = Object.fromEntries((dr || []).map((d: any) => [d.id, d]))
      }
      if (off) return
      const built: Item[] = (rows || []).map((r: any) => r.item_type === 'track'
        ? { kind: 'track' as const, is_preview: !!r.is_preview, track: tById[r.track_id] }
        : { kind: 'drop' as const, is_preview: !!r.is_preview, drop: dById[r.drop_id] })
        .filter((it: Item) => it.track || it.drop)
      setItems(built)
      setLoading(false)
    })()
    return () => { off = true }
  }, [slug])

  const mode = show?.access_mode
  const fullyOpen = mode === 'open' || (mode === 'gated' && unlocked) || (mode === 'members' && isSubscriber)
  const canPlayTrack = (it: Item) => it.kind === 'track' && !!it.track && (fullyOpen || (mode === 'gated' && it.is_preview))

  // The player queue = the tracks currently playable, in order.
  const playFrom = useCallback((trackId: string) => {
    const queue = items
      .filter(it => canPlayTrack(it))
      .map(it => ({ ...(it.track as Track), streamGrant: `radio=${slug}` }))
    const idx = queue.findIndex(t => t.id === trackId)
    if (idx >= 0) playTrack(queue[idx], queue, idx)
  }, [items, fullyOpen, mode, slug, playTrack])

  const submitEmail = async () => {
    const e = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { setGateErr('Please enter a valid email address.'); setGateState('error'); return }
    setGateState('saving'); setGateErr('')
    try {
      const res = await fetch('/api/email-signup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: e, source: show?.signup_config?.source || slug }),
      })
      if (!res.ok) { const j = await res.json().catch(() => null); throw new Error(j?.error || 'Something went wrong.') }
      // Soft unlock token (matches the site's soft-gate cookie philosophy).
      document.cookie = `he_radio_${slug}=1; path=/; max-age=${60 * 60 * 24 * 90}; samesite=lax`
      setUnlocked(true); setGateState('done')
    } catch (err) { setGateErr((err as Error).message); setGateState('error') }
  }

  if (loading) return <div style={wrap}><div style={{ color: 'var(--text-muted)', textAlign: 'center', paddingTop: '30vh' }}>Loading…</div></div>

  if (!show) return (
    <div style={wrap}>
      <div style={{ textAlign: 'center', padding: '26vh 24px 0' }}>
        <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '26px', color: 'var(--text-primary)', marginBottom: '10px' }}>This show isn&rsquo;t available</div>
        <div style={{ color: 'var(--text-muted)', fontSize: '15px', marginBottom: '20px' }}>It may be unpublished or no longer shared.</div>
        <a href="/" style={brandCta}>Go to Human Echo →</a>
      </div>
    </div>
  )

  const cover = show.cover_url || ''
  const sc = show.signup_config || {}
  const gateHeadline = sc.headline || 'Hear the whole show'
  const gateBody = sc.body || `Enter your email to unlock every track${dj?.name ? ` from ${dj.name}` : ''}.`
  const gateButton = sc.button_label || 'Unlock the show'
  const showGate = mode === 'gated' && !unlocked
  const membersLocked = mode === 'members' && !isSubscriber

  return (
    <div style={wrap}>
      <a href="/" style={{ position: 'absolute', top: '20px', left: '24px', fontFamily: 'Playfair Display, serif', fontSize: '18px', fontWeight: 700, color: 'white', textDecoration: 'none', zIndex: 20, textShadow: '0 1px 8px rgba(0,0,0,0.6)' }}>Human Echo</a>

      {/* ── HERO ── */}
      <div style={{ position: 'relative', overflow: 'hidden', padding: '92px 24px 40px' }}>
        {cover && <div aria-hidden style={{ position: 'absolute', inset: 0, backgroundImage: `url(${cover})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(60px) brightness(0.4)', transform: 'scale(1.2)' }} />}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(10,10,11,0.55), rgba(10,10,11,0.9))' }} />
        <div style={{ position: 'relative', zIndex: 1, maxWidth: '860px', margin: '0 auto', display: 'flex', gap: '28px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {cover
            ? <img src={cover} alt={show.title || ''} style={{ width: '200px', height: '200px', borderRadius: '14px', objectFit: 'cover', boxShadow: '0 24px 64px rgba(0,0,0,0.6)', flexShrink: 0 }} />
            : <div style={{ width: '200px', height: '200px', borderRadius: '14px', background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '56px', flexShrink: 0 }}>🎙</div>}
          <div style={{ flex: 1, minWidth: '240px' }}>
            <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--accent-primary)', marginBottom: '10px', fontWeight: 600 }}>Specialty Album</div>
            <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: 'clamp(28px, 5vw, 48px)', fontWeight: 700, color: 'white', lineHeight: 1.1, marginBottom: '12px', textShadow: '0 2px 16px rgba(0,0,0,0.6)' }}>{show.title || 'Untitled show'}</h1>
            {dj && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                {dj.avatar_url && <img src={dj.avatar_url} alt={dj.name || ''} style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover' }} />}
                <span style={{ fontSize: '14px', color: 'rgba(255,255,255,0.85)' }}>Hosted by <strong>{dj.name}</strong>{dj.show_name ? ` · ${dj.show_name}` : ''}</span>
              </div>
            )}
            {show.description && <p style={{ fontSize: '15px', color: 'rgba(255,255,255,0.78)', lineHeight: 1.6, maxWidth: '520px' }}>{show.description}</p>}
          </div>
        </div>
      </div>

      {/* ── BODY ── */}
      <div style={{ maxWidth: '860px', margin: '0 auto', padding: '8px 24px 40px' }}>
        {membersLocked ? (
          <div style={{ textAlign: 'center', padding: '28px', borderRadius: '18px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '30px', marginBottom: '8px' }}>⭐</div>
            <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>This show is for members</div>
            <div style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '18px' }}>Become a member to listen to {show.title}.</div>
            <a href="/subscribe" style={brandCta}>Become a member →</a>
          </div>
        ) : (
          <>
            {items.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '40px 0' }}>This show has no tracks yet.</div>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {items.map((it, i) => {
                  if (it.kind === 'drop' && it.drop) {
                    const d = it.drop
                    return (
                      <li key={`drop-${d.id}-${i}`} style={{ display: 'flex', gap: '12px', alignItems: 'center', padding: '10px', borderRadius: '10px', background: 'rgba(196,162,101,0.08)', margin: '4px 0' }}>
                        <span style={{ fontSize: '18px', flexShrink: 0 }}>🎙</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '13px', color: 'var(--accent-primary)', fontWeight: 600 }}>{dj?.name || 'DJ'}{d.mood ? ` — ${d.mood}` : ''}</div>
                          {d.transcript && <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic' }}>“{d.transcript}”</div>}
                          {d.media_type === 'video' && d.video_url
                            ? <video src={d.video_url} controls style={{ marginTop: '6px', maxWidth: '100%', maxHeight: '180px', borderRadius: '8px' }} />
                            : d.audio_url ? <audio src={d.audio_url} controls style={{ marginTop: '6px', width: '100%', maxWidth: '360px' }} /> : null}
                        </div>
                      </li>
                    )
                  }
                  const t = it.track!
                  const playable = canPlayTrack(it)
                  const active = currentTrack?.id === t.id
                  return (
                    <li key={`trk-${t.id}-${i}`}>
                      <button onClick={() => playable ? playFrom(t.id) : document.getElementById('he-gate')?.scrollIntoView({ behavior: 'smooth' })}
                        style={{ display: 'flex', alignItems: 'center', gap: '14px', width: '100%', textAlign: 'left', background: active ? 'var(--bg-secondary)' : 'none', border: 'none', borderRadius: '10px', padding: '9px 10px', cursor: 'pointer', opacity: playable ? 1 : 0.55 }}>
                        <span style={{ width: '22px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', flexShrink: 0 }}>{playable ? (active && isPlaying ? '▶' : i + 1) : '🔒'}</span>
                        {t.track_image_url ? <img src={t.track_image_url} alt="" style={{ width: '44px', height: '44px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }} /> : <div style={{ width: '44px', height: '44px', borderRadius: '8px', background: 'var(--bg-secondary)', flexShrink: 0 }} />}
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                            <span style={{ fontSize: '15px', fontWeight: 500, color: active ? 'var(--accent-primary)' : 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title || 'Untitled'}</span>
                            <OriginMark origin={t.content_origin} size={15} />
                            {mode === 'gated' && it.is_preview && !fullyOpen && <span style={{ fontSize: '10px', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--accent-primary)', border: '1px solid var(--border)', borderRadius: '10px', padding: '1px 7px' }}>preview</span>}
                          </span>
                          <span style={{ display: 'block', fontSize: '13px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.artist_name}</span>
                        </span>
                        <span style={{ fontSize: '13px', color: 'var(--text-muted)', flexShrink: 0 }}>{fmt(t.duration)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}

            {/* ── EMAIL GATE (gated, not yet unlocked) ── */}
            {showGate && (
              <div id="he-gate" style={{ marginTop: '28px', padding: '28px', borderRadius: '18px', background: 'var(--bg-secondary)', border: '1px solid var(--accent-primary)', textAlign: 'center' }}>
                <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>{gateHeadline}</div>
                <div style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '18px', maxWidth: '440px', marginLeft: 'auto', marginRight: 'auto' }}>{gateBody}</div>
                <div style={{ display: 'flex', gap: '8px', maxWidth: '420px', margin: '0 auto', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@email.com"
                    onKeyDown={e => { if (e.key === 'Enter') submitEmail() }}
                    style={{ flex: 1, minWidth: '200px', padding: '12px 16px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '15px' }} />
                  <button onClick={submitEmail} disabled={gateState === 'saving'} style={{ ...brandCta, border: 'none', cursor: 'pointer', opacity: gateState === 'saving' ? 0.7 : 1 }}>
                    {gateState === 'saving' ? 'Unlocking…' : gateButton}
                  </button>
                </div>
                {gateErr && <div style={{ fontSize: '13px', color: '#dc3c3c', marginTop: '10px' }}>{gateErr}</div>}
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '12px' }}>No spam. Unsubscribe anytime.</div>
              </div>
            )}

            {/* just unlocked */}
            {mode === 'gated' && unlocked && gateState === 'done' && (
              <div style={{ marginTop: '20px', padding: '14px', borderRadius: '12px', background: 'rgba(43,180,100,0.1)', border: '1px solid rgba(43,180,100,0.3)', color: '#2bb464', textAlign: 'center', fontSize: '14px' }}>✓ Unlocked — the full show is yours. Enjoy!</div>
            )}

            {/* open mode: soft, dismissible signup invite */}
            {mode === 'open' && !dismissInvite && (
              <div style={{ marginTop: '24px', padding: '18px 20px', borderRadius: '14px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{gateHeadline}</div>
                  <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{gateBody}</div>
                </div>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@email.com"
                  onKeyDown={e => { if (e.key === 'Enter') submitEmail() }}
                  style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '14px', minWidth: '180px' }} />
                <button onClick={submitEmail} disabled={gateState === 'saving'} style={{ padding: '10px 20px', borderRadius: '50px', background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '14px', fontWeight: 600 }}>{gateState === 'done' ? '✓ Thanks' : 'Join'}</button>
                <button onClick={() => setDismissInvite(true)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '18px', lineHeight: 1 }}>×</button>
              </div>
            )}

            {/* ── JOIN CTA ── */}
            <div style={{ marginTop: '36px', padding: '28px', borderRadius: '18px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', textAlign: 'center' }}>
              <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '20px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>More where this came from</div>
              <div style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '18px', maxWidth: '440px', marginLeft: 'auto', marginRight: 'auto' }}>Human Echo is music, film, books and stories from independent artists. Join to explore the full catalog.</div>
              <a href="/welcome" style={brandCta}>Explore Human Echo →</a>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

const wrap: React.CSSProperties = { minHeight: '100vh', background: 'var(--bg-primary)', fontFamily: 'DM Sans, sans-serif', position: 'relative' }
const brandCta: React.CSSProperties = { display: 'inline-block', padding: '12px 28px', borderRadius: '50px', background: 'var(--accent-primary)', color: 'white', textDecoration: 'none', fontSize: '15px', fontWeight: 600 }
