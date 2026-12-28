'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { usePlayer } from '@/context/PlayerContext'
import { useDefaultTrackImage } from '@/lib/siteSettings'
import OriginMark, { originLabel } from '@/components/OriginMark'

type Promo = {
  slug: string
  track_id: string
  headline: string | null
  blurb: string | null
  cover_url: string | null
  cta_label: string
  cta_url: string
  collect_email: boolean
  signup_headline: string
  signup_body: string | null
  signup_button_label: string
}

type Track = {
  id: string
  title: string
  cloudinary_url: string | null
  track_image_url: string | null
  album_id: string | null
  artist_id: string
  content_origin: string | null
  track_type: string | null
  duration: string | null
}

type Artist = { id: string; name: string; photo_url: string | null }


export default function PromoPage({ slug }: { slug: string }) {
  const { playTrack, togglePlay, currentTrack, isPlaying } = usePlayer()
  const defaultImg = useDefaultTrackImage()

  const [promo, setPromo]   = useState<Promo | null>(null)
  const [track, setTrack]   = useState<Track | null>(null)
  const [artist, setArtist] = useState<Artist | null>(null)
  const [loading, setLoading]   = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [isDraftPreview, setIsDraftPreview] = useState(false)
  const [copied, setCopied]     = useState(false)

  // Email capture (optional, per-promo)
  const [leadName, setLeadName]       = useState('')
  const [leadEmail, setLeadEmail]     = useState('')
  const [leadLoading, setLeadLoading] = useState(false)
  const [leadDone, setLeadDone]       = useState(false)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      const COLS = 'slug, track_id, headline, blurb, cover_url, cta_label, cta_url, collect_email, signup_headline, signup_body, signup_button_label'
      let { data: p } = await supabase
        .from('promos').select(COLS).eq('slug', slug).eq('status', 'published').maybeSingle()

      // Draft preview: with no published promo at this slug, an admin can still
      // see the draft (promos RLS returns it only to is_admin()); ordinary
      // visitors get nothing and fall through to the not-available screen.
      let draftPreview = false
      if (!p) {
        const { data: draft } = await supabase.from('promos').select(COLS).eq('slug', slug).maybeSingle()
        if (draft) { p = draft; draftPreview = true }
      }

      if (!p) { setNotFound(true); setLoading(false); return }
      setPromo(p)
      setIsDraftPreview(draftPreview)

      const { data: t } = await supabase
        .from('tracks')
        .select('id, title, cloudinary_url, track_image_url, album_id, artist_id, content_origin, track_type, duration')
        .eq('id', p.track_id)
        .maybeSingle()

      if (!t) { setNotFound(true); setLoading(false); return }
      setTrack(t)

      const { data: a } = await supabase.from('artists').select('id, name, photo_url').eq('id', t.artist_id).maybeSingle()
      if (a) setArtist(a)
      setLoading(false)

      // Count the view (security-definer RPC; no table write access needed).
      supabase.rpc('promo_viewed', { p_slug: slug }).then(() => {}, () => {})
    }
    load()
  }, [slug])

  // Hide the signup module if they've already joined (on any promo/porch song).
  useEffect(() => {
    if (typeof document !== 'undefined' && /(?:^|;\s*)he_lead=1(?:;|$)/.test(document.cookie)) {
      setLeadDone(true)
    }
  }, [])

  const isCurrent = currentTrack?.id === track?.id

  const play = () => {
    if (!track) return
    if (isCurrent) { togglePlay(); return }
    const t = {
      id: track.id,
      title: track.title,
      cloudinary_url: track.cloudinary_url,
      track_image_url: cover,
      album_id: track.album_id,
      artist_id: track.artist_id,
      artist_name: artist?.name,
      content_origin: track.content_origin,
      track_type: track.track_type,
      duration: track.duration,
    }
    // A promo is a single-song funnel — play ONLY this track. The explicit single-
    // item queue stops the player from auto-loading the album, which would let ⏭ /
    // auto-advance stream the album's other (paid) tracks for free.
    playTrack(t as any, [t as any], 0)
  }

  const shareUrl = () => (typeof window !== 'undefined' ? window.location.href : `https://humanechomusic.com/promo/${slug}`)
  const shareText = () => `${promo?.headline || track?.title || 'A song'}${artist ? ' — ' + artist.name : ''} on Human Echo`

  const nativeShare = async () => {
    const url = shareUrl()
    if (typeof navigator !== 'undefined' && (navigator as any).share) {
      try { await (navigator as any).share({ title: track?.title || 'Song', text: shareText(), url }) } catch { /* dismissed */ }
    } else { copyLink() }
  }
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl())
      setCopied(true); setTimeout(() => setCopied(false), 2000)
    } catch { /* clipboard blocked */ }
  }

  const submitLead = async (e: React.FormEvent) => {
    e.preventDefault()
    const email = leadEmail.trim()
    if (!email || leadLoading) return
    setLeadLoading(true)
    try {
      const res = await fetch('/api/email-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: leadName.trim(), email, source: `promo:${slug}` }),
      })
      if (!res.ok) throw new Error('signup failed')
      document.cookie = `he_lead=1; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
      setLeadDone(true)
    } catch {
      alert('Something went wrong — please try again.')
    }
    setLeadLoading(false)
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: 'var(--text-muted)', fontSize: '14px', letterSpacing: '0.1em', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>Loading</div>
    </div>
  )

  if (notFound || !promo || !track) return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'DM Sans, sans-serif' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '48px', marginBottom: '16px' }}>🎵</div>
        <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '24px', color: 'var(--text-primary)', marginBottom: '8px' }}>This link isn&rsquo;t available</div>
        <a href="/" style={{ display: 'inline-block', padding: '10px 24px', borderRadius: '8px', background: 'var(--accent-primary)', color: 'white', textDecoration: 'none', fontSize: '14px', marginTop: '16px' }}>Go to Human Echo →</a>
      </div>
    </div>
  )

  const cover = promo.cover_url || track.track_image_url || defaultImg || ''
  const title = promo.headline || track.title

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', fontFamily: 'DM Sans, sans-serif', display: 'flex', flexDirection: 'column' }}>

      {/* Draft-preview ribbon — admins only; a visitor never reaches this page while it's a draft. */}
      {isDraftPreview && (
        <div style={{ background: '#d4823a', color: '#fff', textAlign: 'center', fontSize: '13px', fontWeight: 600, padding: '8px 16px', letterSpacing: '0.02em' }}>
          DRAFT PREVIEW — only you can see this. Set it to Published to make the link live.
        </div>
      )}

      {/* ── HERO ── blurred cover wash behind a centered card */}
      <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '80px 24px', overflow: 'hidden' }}>
        {cover && (
          <div aria-hidden style={{ position: 'absolute', inset: 0, backgroundImage: `url(${cover})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(60px) brightness(0.4)', transform: 'scale(1.2)' }} />
        )}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(10,10,11,0.5), rgba(10,10,11,0.85))' }} />

        <div style={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: '440px', textAlign: 'center' }}>
          <img src={cover} alt={title} style={{ width: '240px', height: '240px', borderRadius: '16px', objectFit: 'cover', boxShadow: '0 30px 80px rgba(0,0,0,0.6)', margin: '0 auto 28px' }} />

          <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: 'clamp(26px, 6vw, 40px)', fontWeight: 700, color: 'white', lineHeight: 1.1, marginBottom: '10px', textShadow: '0 2px 16px rgba(0,0,0,0.6)' }}>
            {title}
          </h1>

          {artist && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '9px', marginBottom: '14px' }}>
              {artist.photo_url && <img src={artist.photo_url} alt={artist.name} style={{ width: '26px', height: '26px', borderRadius: '50%', objectFit: 'cover' }} />}
              <span style={{ fontSize: '15px', color: 'rgba(255,255,255,0.9)', fontWeight: 500 }}>{artist.name}</span>
              {track.content_origin && originLabel(track.content_origin) && (
                <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  · <OriginMark origin={track.content_origin} size={14} /> {originLabel(track.content_origin)}
                </span>
              )}
            </div>
          )}

          {promo.blurb && (
            <p style={{ fontSize: '15px', color: 'rgba(255,255,255,0.78)', lineHeight: 1.6, maxWidth: '380px', margin: '0 auto 26px', whiteSpace: 'pre-wrap' }}>{promo.blurb}</p>
          )}

          {/* Play — free */}
          <button onClick={play}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '11px', padding: '15px 44px', borderRadius: '50px', background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '17px', fontWeight: 600, fontFamily: 'DM Sans, sans-serif', boxShadow: '0 10px 30px rgba(0,0,0,0.35)' }}>
            {isCurrent && isPlaying ? '⏸  Pause' : '▶  Play free'}
          </button>

          {/* Share */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', marginTop: '22px' }}>
            <button onClick={nativeShare}
              style={{ display: 'flex', alignItems: 'center', gap: '7px', padding: '8px 16px', borderRadius: '20px', background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.9)', border: '1px solid rgba(255,255,255,0.15)', cursor: 'pointer', fontSize: '13px', fontWeight: 500, fontFamily: 'DM Sans, sans-serif' }}>
              ↗ Share
            </button>
            <button onClick={copyLink}
              style={{ display: 'flex', alignItems: 'center', gap: '7px', padding: '8px 16px', borderRadius: '20px', background: 'transparent', color: copied ? 'var(--accent-primary)' : 'rgba(255,255,255,0.75)', border: '1px solid rgba(255,255,255,0.15)', cursor: 'pointer', fontSize: '13px', fontWeight: 500, fontFamily: 'DM Sans, sans-serif' }}>
              {copied ? '✓ Copied' : '🔗 Copy link'}
            </button>
          </div>
        </div>
      </div>

      {/* ── FOOTER BAND ── optional email capture + front-porch CTA */}
      <div style={{ background: 'var(--bg-secondary)', borderTop: '1px solid var(--border)', padding: '40px 24px' }}>
        <div style={{ maxWidth: '440px', margin: '0 auto', textAlign: 'center' }}>

          {promo.collect_email && !leadDone && (
            <form onSubmit={submitLead} style={{ marginBottom: '28px' }}>
              <h2 style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
                {promo.signup_headline}
              </h2>
              {promo.signup_body && (
                <p style={{ fontSize: '14px', color: 'var(--text-muted)', lineHeight: 1.55, margin: '0 auto 18px', maxWidth: '360px' }}>{promo.signup_body}</p>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '340px', margin: '0 auto' }}>
                <input type="text" value={leadName} onChange={e => setLeadName(e.target.value)} placeholder="Your name (optional)"
                  style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '14px', fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box' }} />
                <input type="email" required value={leadEmail} onChange={e => setLeadEmail(e.target.value)} placeholder="you@email.com"
                  style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '14px', fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box' }} />
                <button type="submit" disabled={leadLoading}
                  style={{ background: 'var(--accent-primary)', color: '#fff', border: 'none', borderRadius: '999px', padding: '12px 24px', fontSize: '14px', fontWeight: 600, cursor: leadLoading ? 'default' : 'pointer', opacity: leadLoading ? 0.6 : 1, fontFamily: 'DM Sans, sans-serif' }}>
                  {leadLoading ? 'Joining…' : promo.signup_button_label}
                </button>
              </div>
            </form>
          )}

          {promo.collect_email && leadDone && (
            <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '28px' }}>✓ You&rsquo;re on the list — thanks for joining us.</p>
          )}

          {/* Front-porch CTA */}
          <a href={promo.cta_url}
            style={{ display: 'inline-block', padding: '13px 32px', borderRadius: '999px', background: 'none', color: 'var(--text-primary)', border: '1px solid var(--border)', textDecoration: 'none', fontSize: '15px', fontWeight: 600, fontFamily: 'DM Sans, sans-serif' }}>
            {promo.cta_label} →
          </a>

          <div style={{ marginTop: '30px', fontSize: '12px', color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
            <a href="/" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>HUMAN ECHO</a>
          </div>
        </div>
      </div>
    </div>
  )
}
