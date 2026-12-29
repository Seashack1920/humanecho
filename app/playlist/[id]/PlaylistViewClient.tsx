'use client'

// Public viewer for a shared personal playlist (/playlist/[id]).
// Anyone with the link can play the playlist's songs; the rest of the site and
// the full catalog stay behind the launch gate. RLS only exposes the row when
// is_public = true, and the /api/stream route authorizes each song via ?pl=<id>
// (the track is on this public playlist) so protected songs play here only.

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { usePlayer } from '@/context/PlayerContext'
import OriginMark from '@/components/OriginMark'

type Track = {
  id: string
  title: string | null
  duration: string | number | null
  cloudinary_url: string | null
  track_image_url: string | null
  content_origin: string | null
  artist_id: string | null
  artist_name?: string
}
type Playlist = {
  id: string
  title: string | null
  description: string | null
  cover_url: string | null
  hero_url: string | null
  is_public: boolean | null
}

function fmt(d: string | number | null): string {
  if (d == null) return ''
  if (typeof d === 'number') {
    if (!d) return ''
    const m = Math.floor(d / 60), s = Math.floor(d % 60)
    return `${m}:${String(s).padStart(2, '0')}`
  }
  return String(d)
}
function totalSeconds(tracks: Track[]): number {
  return tracks.reduce((acc, t) => {
    const d = t.duration
    if (d == null) return acc
    if (typeof d === 'number') return acc + d
    const parts = String(d).split(':').map(n => parseInt(n, 10))
    if (parts.some(isNaN)) return acc
    return acc + parts.reduce((a, n) => a * 60 + n, 0)
  }, 0)
}
function runtime(total: number): string {
  if (!total) return ''
  const h = Math.floor(total / 3600), m = Math.round((total % 3600) / 60)
  return h > 0 ? `${h} hr ${m} min` : `${m} min`
}

export default function PlaylistViewClient({ id }: { id: string }) {
  const { playTrack, currentTrack, isPlaying } = usePlayer()
  const [loading, setLoading] = useState(true)
  const [playlist, setPlaylist] = useState<Playlist | null>(null)
  const [tracks, setTracks] = useState<Track[]>([])

  useEffect(() => {
    let off = false
    ;(async () => {
      setLoading(true)
      const { data: pl } = await supabase
        .from('playlists')
        .select('id, title, description, cover_url, hero_url, is_public')
        .eq('id', id)
        .maybeSingle()
      if (off) return
      if (!pl || !pl.is_public) { setPlaylist(null); setLoading(false); return }
      setPlaylist(pl as Playlist)

      // Two-step (no FK-join embed — matches the app's safe pattern):
      // ordered track ids from playlist_tracks, then the tracks themselves.
      const { data: rows } = await supabase
        .from('playlist_tracks')
        .select('track_id, position')
        .eq('playlist_id', id)
        .order('position', { ascending: true })
      if (off) return
      const orderedIds = (rows || []).map((r: any) => r.track_id).filter(Boolean)
      let base: Track[] = []
      if (orderedIds.length) {
        const { data: trk } = await supabase
          .from('tracks')
          .select('id, title, duration, cloudinary_url, track_image_url, content_origin, artist_id')
          .in('id', orderedIds)
        const byId = Object.fromEntries((trk || []).map((t: any) => [t.id, t]))
        base = orderedIds.map((tid: string) => byId[tid]).filter(Boolean)
      }
      if (off) return
      // Attach artist names (per-id, no FK join — matches the rest of the app).
      const ids = [...new Set(base.map(t => t.artist_id).filter(Boolean))]
      let nameById: Record<string, string> = {}
      if (ids.length) {
        const { data: arts } = await supabase.from('artists').select('id, name').in('id', ids as string[])
        nameById = Object.fromEntries((arts || []).map((a: any) => [a.id, a.name]))
      }
      if (off) return
      setTracks(base.map(t => ({ ...t, artist_name: (t.artist_id && nameById[t.artist_id]) || 'Human Echo' })))
      setLoading(false)
    })()
    return () => { off = true }
  }, [id])

  const playFrom = (index: number) => {
    const queue = tracks.map(t => ({ ...t, streamGrant: `pl=${id}` }))
    playTrack(queue[index], queue, index)
  }

  if (loading) {
    return (
      <div style={wrap}>
        <div style={{ color: 'var(--text-muted)', textAlign: 'center', paddingTop: '30vh' }}>Loading…</div>
      </div>
    )
  }

  if (!playlist) {
    return (
      <div style={wrap}>
        <div style={{ textAlign: 'center', paddingTop: '26vh', padding: '26vh 24px 0' }}>
          <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '26px', color: 'var(--text-primary)', marginBottom: '10px' }}>This playlist isn&rsquo;t available</div>
          <div style={{ color: 'var(--text-muted)', fontSize: '15px', marginBottom: '20px' }}>It may be private or no longer shared.</div>
          <a href="/" style={brandCta}>Go to Human Echo →</a>
        </div>
      </div>
    )
  }

  const cover = playlist.cover_url || playlist.hero_url || ''
  const secs = totalSeconds(tracks)

  return (
    <div style={wrap}>
      {/* small brand mark, top-left */}
      <a href="/" style={{ position: 'absolute', top: '20px', left: '24px', fontFamily: 'Playfair Display, serif', fontSize: '18px', fontWeight: 700, color: 'white', textDecoration: 'none', zIndex: 20, textShadow: '0 1px 8px rgba(0,0,0,0.6)' }}>Human Echo</a>

      {/* ── HERO ── blurred cover wash behind cover + title */}
      <div style={{ position: 'relative', overflow: 'hidden', padding: '92px 24px 40px' }}>
        {cover && (
          <div aria-hidden style={{ position: 'absolute', inset: 0, backgroundImage: `url(${cover})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(60px) brightness(0.4)', transform: 'scale(1.2)' }} />
        )}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(10,10,11,0.55), rgba(10,10,11,0.9))' }} />
        <div style={{ position: 'relative', zIndex: 1, maxWidth: '860px', margin: '0 auto', display: 'flex', gap: '28px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {cover
            ? <img src={cover} alt={playlist.title || ''} style={{ width: '200px', height: '200px', borderRadius: '14px', objectFit: 'cover', boxShadow: '0 24px 64px rgba(0,0,0,0.6)', flexShrink: 0 }} />
            : <div style={{ width: '200px', height: '200px', borderRadius: '14px', background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '56px', flexShrink: 0 }}>♫</div>}
          <div style={{ flex: 1, minWidth: '240px' }}>
            <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--accent-primary)', marginBottom: '10px', fontWeight: 600 }}>Playlist</div>
            <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: 'clamp(28px, 5vw, 48px)', fontWeight: 700, color: 'white', lineHeight: 1.1, marginBottom: '12px', textShadow: '0 2px 16px rgba(0,0,0,0.6)' }}>{playlist.title || 'Untitled playlist'}</h1>
            {playlist.description && (
              <p style={{ fontSize: '15px', color: 'rgba(255,255,255,0.78)', lineHeight: 1.6, marginBottom: '12px', maxWidth: '520px' }}>{playlist.description}</p>
            )}
            <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.65)' }}>
              {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}{secs ? ` · ${runtime(secs)}` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* ── TRACK LIST ── */}
      <div style={{ maxWidth: '860px', margin: '0 auto', padding: '8px 24px 40px' }}>
        {tracks.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '40px 0' }}>This playlist has no songs yet.</div>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {tracks.map((t, i) => {
              const active = currentTrack?.id === t.id
              return (
                <li key={`${t.id}-${i}`}>
                  <button onClick={() => playFrom(i)}
                    style={{ display: 'flex', alignItems: 'center', gap: '14px', width: '100%', textAlign: 'left', background: active ? 'var(--bg-secondary)' : 'none', border: 'none', borderRadius: '10px', padding: '9px 10px', cursor: 'pointer' }}>
                    <span style={{ width: '22px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', flexShrink: 0 }}>
                      {active && isPlaying ? '▶' : i + 1}
                    </span>
                    {t.track_image_url
                      ? <img src={t.track_image_url} alt="" style={{ width: '44px', height: '44px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }} />
                      : <div style={{ width: '44px', height: '44px', borderRadius: '8px', background: 'var(--bg-secondary)', flexShrink: 0 }} />}
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                        <span style={{ fontSize: '15px', fontWeight: 500, color: active ? 'var(--accent-primary)' : 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title || 'Untitled'}</span>
                        <OriginMark origin={t.content_origin} size={15} />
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

        {/* ── JOIN CTA ── everything beyond these songs is gated */}
        <div style={{ marginTop: '36px', padding: '28px', borderRadius: '18px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', textAlign: 'center' }}>
          <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '20px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>There&rsquo;s a whole world beyond this playlist</div>
          <div style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '18px', maxWidth: '440px', marginLeft: 'auto', marginRight: 'auto' }}>Human Echo is music, film, books and stories from independent artists. Join to explore the full catalog.</div>
          <a href="/welcome" style={brandCta}>Explore Human Echo →</a>
        </div>
      </div>
    </div>
  )
}

const wrap: React.CSSProperties = { minHeight: '100vh', background: 'var(--bg-primary)', fontFamily: 'DM Sans, sans-serif', position: 'relative' }
const brandCta: React.CSSProperties = { display: 'inline-block', padding: '12px 28px', borderRadius: '50px', background: 'var(--accent-primary)', color: 'white', textDecoration: 'none', fontSize: '15px', fontWeight: 600 }
