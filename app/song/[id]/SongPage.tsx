'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { usePlayer } from '@/context/PlayerContext'
import LikeButton from '@/components/LikeButton'
import BuyButton from '@/components/BuyButton'
import TipButton from '@/components/TipButton'
import HeroMedia from '@/components/HeroMedia'
import OriginMark, { originLabel } from '@/components/OriginMark'
import VideoEmbed from '@/components/VideoEmbed'
import { useDefaultTrackImage } from '@/lib/siteSettings'
import { uploadToCloudinary } from '@/lib/cloudinaryUpload'

type Track = {
  id: string
  title: string
  track_number: number | null
  duration: string | null
  cloudinary_url: string | null
  track_image_url: string | null
  track_hero_image_url: string | null
  track_canvas_url: string | null
  content_origin: string | null
  track_type: string | null
  text_content: string | null
  text_content_type: string | null
  tagline: string | null
  price: number | null
  album_id: string | null
  artist_id: string
  music_video_url: string | null
  music_video_thumb_url: string | null
  song_notes: string | null
  song_notes_images: string[] | null
  artist_message_url: string | null
  artist_message_text: string | null
}

// A video tied to this song (subscriber/contest submission from the `videos`
// table). The artist's own official video lives on the track (music_video_url).
type SongVideo = {
  id: string
  title: string | null
  cloudinary_url: string | null
  thumbnail_url: string | null
  video_image_url: string | null
  video_type: string | null
  filmmaker_name: string | null
  content_origin: string | null
}

type Artist = {
  id: string
  name: string
  photo_url: string | null
  creator_label: string | null
  stripe_onboarded: boolean | null
  platform_owned: boolean | null
}

type Album = { id: string; title: string; cover_url: string | null; hero_image_url: string | null }

type OtherTrack = {
  id: string
  title: string
  track_image_url: string | null
  content_origin: string | null
  duration: string | null
}

type NavSection = { key: string; label: string }

const ORIGIN_EMOJI: Record<string, string> = {
  '100% human': '🧑',
  'human+ai': '🧑🤖',
  'ai generated': '🤖',
}

const VIDEO_TYPE_LABEL: Record<string, string> = {
  music_video: 'Music Video',
  lyric: 'Lyric Video',
  live: 'Live',
  cover: 'Cover',
}

// A row of non-playable "locked" cards (dimmed cover + lock badge). Any click
// goes to /subscribe — these exist to show the depth of the catalog, not to play.
function LockedTeaserRow({ heading, items, defaultImg, onUnlock }: {
  heading: React.ReactNode
  items: OtherTrack[]
  defaultImg: string
  onUnlock: () => void
}) {
  if (!items.length) return null
  return (
    <div>
      <h2 style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '18px' }}>
        {heading}
      </h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '20px' }}>
        {items.map(o => (
          <button key={o.id} onClick={onUnlock} aria-label={`Unlock ${o.title} — members only`}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}>
            <div style={{ position: 'relative', aspectRatio: '1', borderRadius: '12px', overflow: 'hidden', marginBottom: '10px', background: 'var(--bg-secondary)' }}>
              <img src={o.track_image_url || defaultImg || ''} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.5)' }} />
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px' }}>🔒</div>
              </div>
            </div>
            <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.title}</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>Members only</div>
          </button>
        ))}
      </div>
    </div>
  )
}

export default function SongPage({ id }: { id: string }) {
  const router = useRouter()
  const { playTrack, togglePlay, currentTrack, isPlaying } = usePlayer()
  const defaultImg = useDefaultTrackImage()

  const [track, setTrack]   = useState<Track | null>(null)
  const [artist, setArtist] = useState<Artist | null>(null)
  const [album, setAlbum]   = useState<Album | null>(null)
  const [others, setOthers] = useState<OtherTrack[]>([])
  const [artistAlbums, setArtistAlbums]   = useState<{ id: string }[]>([])
  const [artistStories, setArtistStories] = useState<{ id: string }[]>([])
  const [artistFilms, setArtistFilms]     = useState<{ id: string }[]>([])
  const [loading, setLoading]   = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [isOwner, setIsOwner]   = useState(false)
  const [isAdmin, setIsAdmin]   = useState(false)
  const [owned, setOwned]       = useState(false)
  const [copied, setCopied]     = useState(false)
  const [videos, setVideos]     = useState<SongVideo[]>([])
  const [lyricsOpen, setLyricsOpen] = useState(false)
  // Under the subscriber gate, an anonymous visitor may see a porch-pick song
  // but with the catalog turned into locked teasers + a join funnel.
  const [restricted, setRestricted] = useState(false)
  const [genreTeasers, setGenreTeasers] = useState<OtherTrack[]>([])
  const [genreLabel, setGenreLabel]     = useState('')
  // Email capture on the song page (for people who arrived via a shared link).
  const [leadName, setLeadName]     = useState('')
  const [leadEmail, setLeadEmail]   = useState('')
  const [leadLoading, setLeadLoading] = useState(false)
  const [leadDone, setLeadDone]     = useState(false)

  // Song Notes (admin-editable, inline)
  const [editingNotes, setEditingNotes] = useState(false)
  const [notesDraft, setNotesDraft]     = useState('')
  const [imagesDraft, setImagesDraft]   = useState<string[]>([])
  const [uploadingImg, setUploadingImg] = useState(false)
  const [savingNotes, setSavingNotes]   = useState(false)

  // Official music video (admin-editable, inline) — paste a YouTube or video URL
  const [editingVideo, setEditingVideo] = useState(false)
  const [videoUrlDraft, setVideoUrlDraft] = useState('')
  const [savingVideo, setSavingVideo]   = useState(false)

  // "A word from the artist" — a written message (admin-editable, inline)
  const [editingMsg, setEditingMsg] = useState(false)
  const [msgTextDraft, setMsgTextDraft] = useState('')
  const [savingMsg, setSavingMsg]   = useState(false)

  // Lyrics / words (admin-editable, inline)
  const [editingLyrics, setEditingLyrics]     = useState(false)
  const [lyricsDraft, setLyricsDraft]         = useState('')
  const [lyricsTypeDraft, setLyricsTypeDraft] = useState<string>('lyrics')
  const [savingLyrics, setSavingLyrics]       = useState(false)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      const { data: trackData } = await supabase
        .from('tracks')
        .select('id, title, track_number, duration, cloudinary_url, track_image_url, track_hero_image_url, track_canvas_url, content_origin, track_type, text_content, text_content_type, tagline, price, album_id, artist_id, music_video_url, music_video_thumb_url, song_notes, song_notes_images, artist_message_url, artist_message_text')
        .eq('id', id)
        .eq('status', 'published')
        .single()

      if (!trackData) { setNotFound(true); setLoading(false); return }
      setTrack(trackData)

      // ── Access gate (NEXT_PUBLIC_LAUNCH_MODE=subscribers) ──
      // NOTE: this value is inlined into the client bundle at build time, so a
      // change to NEXT_PUBLIC_LAUNCH_MODE requires this file to recompile.
      // Members/beta (he_member/he_beta cookie) see everything. Anonymous
      // visitors may see a porch-pick song (restricted view) or are sent to the
      // porch. When the gate is off, this whole block is skipped.
      let isRestricted = false
      if (process.env.NEXT_PUBLIC_LAUNCH_MODE === 'subscribers') {
        const hasAccess = typeof document !== 'undefined' && /(?:^|;\s*)he_(member|beta)=1(?:;|$)/.test(document.cookie)
        if (!hasAccess) {
          const { data: pp } = await supabase.from('site_settings').select('value').eq('key', 'porch_picks').maybeSingle()
          let picks: string[] = []
          try { picks = pp?.value ? JSON.parse(pp.value) : [] } catch { picks = [] }
          if (!picks.includes(id)) { router.replace('/welcome'); return }
          setRestricted(true)
          isRestricted = true
        }
      }

      const [
        { data: artistData },
        { data: albumData },
        { data: othersData },
        { data: albumsData },
        { data: storiesData },
        { data: filmsData },
        { data: videosData },
      ] = await Promise.all([
        supabase.from('artists').select('id, name, photo_url, creator_label, stripe_onboarded, platform_owned').eq('id', trackData.artist_id).single(),
        trackData.album_id
          ? supabase.from('albums').select('id, title, cover_url, hero_image_url').eq('id', trackData.album_id).single()
          : Promise.resolve({ data: null }),
        supabase.from('tracks').select('id, title, track_image_url, content_origin, duration')
          .eq('artist_id', trackData.artist_id).eq('status', 'published').neq('id', id).order('track_number').limit(12),
        supabase.from('albums').select('id').eq('artist_id', trackData.artist_id).eq('status', 'published'),
        supabase.from('stories').select('id').eq('artist_id', trackData.artist_id).eq('status', 'published'),
        supabase.from('films').select('id').eq('artist_id', trackData.artist_id).eq('status', 'published'),
        // Videos submitted for this song (subscriber/contest); only published ones show.
        supabase.from('videos').select('id, title, cloudinary_url, thumbnail_url, video_image_url, video_type, filmmaker_name, content_origin')
          .eq('track_id', id).eq('status', 'published').order('created_at'),
      ])

      if (artistData) setArtist(artistData)
      if (albumData) setAlbum(albumData as Album)
      setOthers(othersData || [])
      setVideos(videosData || [])
      setArtistAlbums(albumsData || [])
      setArtistStories(storiesData || [])
      setArtistFilms(filmsData || [])
      setLoading(false)

      // For the restricted funnel only: build a "More like this in [genre]" row
      // from OTHER artists sharing a genre with this song. Data-driven (reads the
      // song's own genre tags), so new monthly porch picks need no extra setup.
      if (isRestricted) {
        const { data: myGenres } = await supabase
          .from('content_genres').select('genre_id')
          .eq('content_type', 'track').eq('content_id', id)
        const gids = Array.from(new Set((myGenres || []).map((g: any) => g.genre_id)))
        if (gids.length) {
          const { data: gname } = await supabase
            .from('genres').select('name').eq('id', gids[0]).maybeSingle()
          if (gname?.name) setGenreLabel(gname.name)
          const { data: links } = await supabase
            .from('content_genres').select('content_id')
            .eq('content_type', 'track').in('genre_id', gids).neq('content_id', id).limit(80)
          const tids = Array.from(new Set((links || []).map((l: any) => l.content_id)))
          if (tids.length) {
            const { data: gtracks } = await supabase
              .from('tracks').select('id, title, track_image_url, content_origin, duration')
              .in('id', tids).eq('status', 'published').neq('artist_id', trackData.artist_id).limit(6)
            setGenreTeasers(gtracks || [])
          }
        }
      }

      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('role, artist_id').eq('id', user.id).single()
        if (profile?.role === 'admin') { setIsOwner(true); setIsAdmin(true) }
        else if (profile?.artist_id === trackData.artist_id) setIsOwner(true)

        // An album purchase grants every track on it, so a track counts as owned
        // if the buyer owns either this track or its album.
        const { data: purchases } = await supabase
          .from('purchases')
          .select('item_type, item_id')
          .eq('user_id', user.id)
          .eq('status', 'completed')
        if (purchases) {
          setOwned(purchases.some(p =>
            (p.item_type === 'track' && p.item_id === id) ||
            (p.item_type === 'album' && trackData.album_id && p.item_id === trackData.album_id)
          ))
        }
      }
    }
    load()
  }, [id])

  const navPills: NavSection[] = [
    { key: 'artist', label: artist?.name || 'Artist' },
    ...(artistAlbums.length > 0  ? [{ key: 'albums',  label: 'Albums' }]  : []),
    ...(artistStories.length > 0 ? [{ key: 'stories', label: 'Stories' }] : []),
    ...(artistFilms.length > 0   ? [{ key: 'films',   label: 'Films' }]   : []),
  ]

  const handleNavPill = (key: string) => {
    if (!artist) return
    if (key === 'artist') router.push(`/artist/${artist.id}`)
    else router.push(`/artist/${artist.id}#${key}`)
  }

  const isCurrent = currentTrack?.id === track?.id

  const play = () => {
    if (!track) return
    if (isCurrent) { togglePlay(); return }
    const t = {
      id: track.id,
      title: track.title,
      cloudinary_url: track.cloudinary_url,
      track_image_url: track.track_image_url,
      album_id: track.album_id,
      artist_id: track.artist_id,
      artist_name: artist?.name,
      content_origin: track.content_origin,
      track_type: track.track_type,
      duration: track.duration,
    }
    // Restricted = a gated non-subscriber on a porch-pick song. Play ONLY this
    // track: the explicit single-item queue stops the player from auto-loading the
    // album, which would otherwise let ⏭ / auto-advance stream the album's other
    // (paid) tracks for free. Members/admins (not restricted) get the full album.
    playTrack(t as any, restricted ? [t as any] : null, restricted ? 0 : null)
  }

  const shareUrl = () => (typeof window !== 'undefined' ? window.location.href : `https://humanechomusic.com/song/${id}`)
  const shareText = () => `${track?.title}${artist ? ' — ' + artist.name : ''} on Human Echo`

  const nativeShare = async () => {
    const url = shareUrl()
    if (typeof navigator !== 'undefined' && (navigator as any).share) {
      try { await (navigator as any).share({ title: track?.title || 'Song', text: shareText(), url }) } catch { /* dismissed */ }
    } else {
      copyLink()
    }
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl())
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* clipboard blocked */ }
  }

  // Admin takedown. A submitted video is hidden (status → 'removed', reversible);
  // the artist's own official video is cleared from the track.
  const removeSubmittedVideo = async (videoId: string) => {
    if (!window.confirm('Hide this video from the song page? (Admins can restore it later.)')) return
    const { error } = await supabase.from('videos').update({ status: 'removed' }).eq('id', videoId)
    if (error) { alert('Could not remove: ' + error.message); return }
    setVideos(prev => prev.filter(v => v.id !== videoId))
  }

  const removeOfficialVideo = async () => {
    if (!track) return
    if (!window.confirm('Remove the official music video from this song?')) return
    const { error } = await supabase.from('tracks').update({ music_video_url: null, music_video_thumb_url: null }).eq('id', track.id)
    if (error) { alert('Could not remove: ' + error.message); return }
    setTrack({ ...track, music_video_url: null, music_video_thumb_url: null })
  }

  const startEditVideo = () => { setVideoUrlDraft(track?.music_video_url || ''); setEditingVideo(true) }
  const saveVideo = async () => {
    if (!track) return
    setSavingVideo(true)
    const url = videoUrlDraft.trim() || null
    const { error } = await supabase.from('tracks').update({ music_video_url: url }).eq('id', track.id)
    setSavingVideo(false)
    if (error) { alert('Could not save: ' + error.message); return }
    setTrack({ ...track, music_video_url: url })
    setEditingVideo(false)
  }

  // ── "A word from the artist" — written message (admin, inline) ──
  const startEditMsg = () => { setMsgTextDraft(track?.artist_message_text || ''); setEditingMsg(true) }
  const saveMsg = async () => {
    if (!track) return
    setSavingMsg(true)
    const text = msgTextDraft.trim() || null
    const { error } = await supabase.from('tracks').update({ artist_message_text: text }).eq('id', track.id)
    setSavingMsg(false)
    if (error) { alert('Could not save: ' + error.message); return }
    setTrack({ ...track, artist_message_text: text })
    setEditingMsg(false)
  }
  const removeMsg = async () => {
    if (!track) return
    if (!window.confirm('Remove the artist message from this song?')) return
    const { error } = await supabase.from('tracks').update({ artist_message_text: null }).eq('id', track.id)
    if (error) { alert('Could not remove: ' + error.message); return }
    setTrack({ ...track, artist_message_text: null })
  }

  // ── Lyrics / words (admin, inline) ──
  const startEditLyrics = () => {
    setLyricsDraft(track?.text_content || '')
    // Default the type from any stored value, else infer from the track's nature.
    const t = track?.text_content_type
      || (track?.track_type === 'instrumental' ? 'description'
        : track?.track_type === 'story' ? 'story' : 'lyrics')
    setLyricsTypeDraft(t)
    setEditingLyrics(true)
  }
  const saveLyrics = async () => {
    if (!track) return
    setSavingLyrics(true)
    const text = lyricsDraft.trim() || null
    const type = text ? lyricsTypeDraft : null
    const { error } = await supabase.from('tracks').update({ text_content: text, text_content_type: type }).eq('id', track.id)
    setSavingLyrics(false)
    if (error) { alert('Could not save: ' + error.message); return }
    setTrack({ ...track, text_content: text, text_content_type: type })
    setEditingLyrics(false)
  }
  const removeLyrics = async () => {
    if (!track) return
    if (!window.confirm('Remove the lyrics from this song?')) return
    const { error } = await supabase.from('tracks').update({ text_content: null, text_content_type: null }).eq('id', track.id)
    if (error) { alert('Could not remove: ' + error.message); return }
    setTrack({ ...track, text_content: null, text_content_type: null })
  }

  // ── Email capture on the song page (restricted funnel) ──
  // If they've already joined (on any song), the cookie hides the module so we
  // don't nag them from one porch song to the next.
  useEffect(() => {
    if (typeof document !== 'undefined' && /(?:^|;\s*)he_lead=1(?:;|$)/.test(document.cookie)) {
      setLeadDone(true)
    }
  }, [])
  const submitLead = async (e: React.FormEvent) => {
    e.preventDefault()
    const email = leadEmail.trim()
    if (!email || leadLoading) return
    setLeadLoading(true)
    try {
      const res = await fetch('/api/email-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: leadName.trim(), email, source: `song:${id}` }),
      })
      if (!res.ok) throw new Error('signup failed')
      // 1-year cookie so it doesn't reappear on the next porch song.
      document.cookie = `he_lead=1; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
      setLeadDone(true)
    } catch {
      alert('Something went wrong — please try again.')
    }
    setLeadLoading(false)
  }

  // ── Song Notes editing (admin, inline) ──
  const startEditNotes = () => {
    setNotesDraft(track?.song_notes || '')
    setImagesDraft(track?.song_notes_images || [])
    setEditingNotes(true)
  }
  const addNotesImage = async (file: File | null) => {
    if (!file || !track) return
    setUploadingImg(true)
    try {
      const { url } = await uploadToCloudinary(file, `song-notes/${track.id}`, 'image')
      setImagesDraft(prev => [...prev, url])
    } catch (e) { alert('Upload failed: ' + (e as Error).message) }
    setUploadingImg(false)
  }
  const saveNotes = async () => {
    if (!track) return
    setSavingNotes(true)
    const notes = notesDraft.trim() || null
    const imgs = imagesDraft
    const { error } = await supabase.from('tracks').update({ song_notes: notes, song_notes_images: imgs }).eq('id', track.id)
    setSavingNotes(false)
    if (error) { alert('Could not save: ' + error.message); return }
    setTrack({ ...track, song_notes: notes, song_notes_images: imgs })
    setEditingNotes(false)
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: 'var(--text-muted)', fontSize: '14px', letterSpacing: '0.1em', textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>Loading</div>
    </div>
  )

  if (notFound || !track) return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'DM Sans, sans-serif' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '48px', marginBottom: '16px' }}>🎵</div>
        <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '24px', color: 'var(--text-primary)', marginBottom: '8px' }}>Song not found</div>
        <button onClick={() => router.back()} style={{ padding: '10px 24px', borderRadius: '8px', background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '14px', marginTop: '16px' }}>← Go back</button>
      </div>
    </div>
  )

  const cover = track.track_image_url || album?.cover_url || defaultImg || ''
  const sellable = !!(artist?.platform_owned || artist?.stripe_onboarded)

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', fontFamily: 'DM Sans, sans-serif' }}>

      {/* ── SONG HERO ── */}
      <div style={{ position: 'relative', background: '#0a0a0b', marginTop: '-70px', paddingTop: '70px', minHeight: '560px', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
        {isOwner && (
          <a href={isAdmin ? '/admin/upload' : '/dashboard'} style={{ position: 'absolute', top: '90px', left: '24px', zIndex: 20, padding: '6px 14px', borderRadius: '20px', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.8)', fontSize: '12px', textDecoration: 'none', backdropFilter: 'blur(10px)', fontFamily: 'DM Sans, sans-serif' }}>
            {isAdmin ? '← Admin Portal' : '← Dashboard'}
          </a>
        )}

        {/* Hero media — the song's Canvas (looping visual) or its artwork. Shared
            hero finish: feathers in under the header and out at the bottom. */}
        {(track.track_canvas_url || track.track_hero_image_url || track.track_image_url || album?.hero_image_url || album?.cover_url) ? (
          <HeroMedia
            videoUrl={track.track_canvas_url}
            imageUrl={track.track_hero_image_url || album?.hero_image_url || track.track_image_url || album?.cover_url}
            position="center top"
            style={{
              filter: 'brightness(0.9)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, #000 8%, #000 93%, transparent 100%)',
              maskImage: 'linear-gradient(to bottom, transparent 0%, #000 8%, #000 93%, transparent 100%)',
            }}
          />
        ) : null}

        {/* Legibility gradient — bottom-weighted (shared hero finish) */}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(10,10,11,0.92) 0%, rgba(10,10,11,0.25) 30%, rgba(10,10,11,0) 60%)' }} />

        <div style={{ position: 'relative', zIndex: 10, maxWidth: '860px', margin: '0 auto', width: '100%', padding: '48px 48px 52px', display: 'flex', gap: '40px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <img src={cover} alt={track.title} style={{ width: '200px', height: '200px', borderRadius: '12px', objectFit: 'cover', boxShadow: '0 24px 64px rgba(0,0,0,0.6)', flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: '200px', paddingBottom: '8px' }}>
            <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--accent-primary)', marginBottom: '8px', fontWeight: '600', textShadow: '0 1px 8px rgba(0,0,0,0.7)' }}>
              {track.track_type || 'Song'}
            </div>
            <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: 'clamp(24px, 5vw, 48px)', fontWeight: '700', color: 'white', lineHeight: '1.1', marginBottom: '12px', textShadow: '0 2px 16px rgba(0,0,0,0.75)' }}>
              {track.title}
            </h1>
            {track.tagline && (
              <div style={{ fontSize: '15px', color: 'rgba(255,255,255,0.85)', fontStyle: 'italic', marginBottom: '12px', textShadow: '0 1px 10px rgba(0,0,0,0.7)' }}>{track.tagline}</div>
            )}
            {artist && (
              // Restricted (non-subscriber on a porch song): show the artist as
              // plain text — the link would only bounce them to the porch.
              restricted ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  {artist.photo_url && <img src={artist.photo_url} alt={artist.name} style={{ width: '28px', height: '28px', borderRadius: '50%', objectFit: 'cover' }} />}
                  <span style={{ fontSize: '15px', color: 'rgba(255,255,255,0.9)', fontWeight: '500', textShadow: '0 1px 10px rgba(0,0,0,0.7)' }}>{artist.name}</span>
                </div>
              ) : (
                <button onClick={() => router.push(`/artist/${artist.id}`)}
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'none', border: 'none', cursor: 'pointer', padding: 0, marginBottom: '12px' }}>
                  {artist.photo_url && <img src={artist.photo_url} alt={artist.name} style={{ width: '28px', height: '28px', borderRadius: '50%', objectFit: 'cover' }} />}
                  <span style={{ fontSize: '15px', color: 'rgba(255,255,255,0.9)', fontWeight: '500', textShadow: '0 1px 10px rgba(0,0,0,0.7)' }}>{artist.name}</span>
                </button>
              )
            )}
            <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.7)', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', textShadow: '0 1px 8px rgba(0,0,0,0.7)' }}>
              {album && (
                restricted
                  ? <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '13px' }}>{album.title}</span>
                  : <button onClick={() => router.push(`/album/${album.id}`)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.7)', fontSize: '13px', textDecoration: 'underline', padding: 0, fontFamily: 'DM Sans, sans-serif' }}>
                      {album.title}
                    </button>
              )}
              {track.content_origin && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}><OriginMark origin={track.content_origin} size={20} />{originLabel(track.content_origin)}</span>}
              {track.duration && <span>{track.duration}</span>}
              <LikeButton contentType="track" contentId={track.id} size="sm" />
            </div>
          </div>
        </div>
      </div>

      {/* ── ARTIST NAV PILLS ── */}
      {!restricted && navPills.length > 1 && (
        <div style={{ position: 'sticky', top: '70px', zIndex: 40, background: 'var(--bg-primary)', borderBottom: '1px solid var(--border)', padding: '0 48px' }}>
          <div style={{ maxWidth: '860px', margin: '0 auto', display: 'flex', gap: '4px', padding: '12px 0' }}>
            {navPills.map(pill => (
              <button key={pill.key} onClick={() => handleNavPill(pill.key)}
                style={{ padding: '7px 18px', borderRadius: '20px', fontSize: '13px', fontWeight: '500', border: 'none', cursor: 'pointer', background: 'var(--bg-secondary)', color: 'var(--text-muted)', transition: 'all 0.2s' }}
                onMouseEnter={e => { e.currentTarget.style.background = 'var(--accent-primary)'; e.currentTarget.style.color = 'white' }}
                onMouseLeave={e => { e.currentTarget.style.background = 'var(--bg-secondary)'; e.currentTarget.style.color = 'var(--text-muted)' }}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── BODY ── */}
      <div style={{ maxWidth: '860px', margin: '0 auto', padding: '40px 48px 120px' }}>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '28px' }}>
          <button onClick={play}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 28px', borderRadius: '50px', background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '15px', fontWeight: '600' }}>
            {isCurrent && isPlaying ? '⏸ Pause' : '▶ Play'}
          </button>
          {sellable && (
            <BuyButton itemType="track" itemId={track.id} price={track.price} owned={owned}
              label={track.price ? `$${Number(track.price).toFixed(2)}` : undefined}
              style={{ padding: '12px 28px', fontSize: '15px' }} />
          )}
          {artist?.stripe_onboarded && (
            <TipButton artistId={track.artist_id} artistName={artist.name} itemType="track" itemId={track.id}
              style={{ padding: '12px 24px', fontSize: '15px' }} />
          )}
        </div>

        {/* Share */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '36px' }}>
          <button onClick={nativeShare}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 18px', borderRadius: '20px', background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border)', cursor: 'pointer', fontSize: '13px', fontWeight: '500', fontFamily: 'DM Sans, sans-serif' }}>
            ↗ Share this song
          </button>
          <button onClick={copyLink}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 18px', borderRadius: '20px', background: 'transparent', color: copied ? 'var(--accent-primary)' : 'var(--text-secondary)', border: '1px solid var(--border)', cursor: 'pointer', fontSize: '13px', fontWeight: '500', fontFamily: 'DM Sans, sans-serif' }}>
            {copied ? '✓ Link copied' : '🔗 Copy link'}
          </button>
          {[
            { label: '𝕏', href: `https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl())}&text=${encodeURIComponent(shareText())}` },
            { label: 'f', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl())}` },
            { label: '💬', href: `https://wa.me/?text=${encodeURIComponent(`${shareText()} — ${shareUrl()}`)}` },
          ].map(item => (
            <a key={item.label} href={item.href} target="_blank" rel="noopener noreferrer"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '36px', height: '36px', borderRadius: '50%', border: '1px solid var(--border)', fontSize: '13px', textDecoration: 'none', color: 'var(--text-secondary)', background: 'var(--bg-secondary)' }}>
              {item.label}
            </a>
          ))}
        </div>

        {/* ── VIDEO ── the artist's official music video, plus any published
            submissions (subscriber / contest) tied to this song. */}
        {(track.music_video_url || videos.length > 0 || isAdmin) && (
          <div style={{ marginBottom: '48px' }}>
            <div style={{ fontSize: '11px', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '14px', fontWeight: '600' }}>
              {((track.music_video_url ? 1 : 0) + videos.length) > 1 ? 'Videos' : 'Video'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>

              {/* Official music video (the artist's own) — admins paste a YouTube or video URL inline */}
              {editingVideo ? (
                <div>
                  <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', marginBottom: '6px' }}>Music video link — paste a YouTube link, or a direct video file URL</label>
                  <input value={videoUrlDraft} onChange={e => setVideoUrlDraft(e.target.value)} placeholder="https://www.youtube.com/watch?v=…"
                    style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '14px', fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box' }} />
                  {videoUrlDraft.trim() && (
                    <div style={{ marginTop: '12px' }}><VideoEmbed url={videoUrlDraft.trim()} title={track.title} /></div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '12px' }}>
                    <div style={{ flex: 1 }} />
                    <button onClick={() => setEditingVideo(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '13px', fontFamily: 'DM Sans, sans-serif' }}>Cancel</button>
                    <button onClick={saveVideo} disabled={savingVideo} style={{ padding: '9px 20px', borderRadius: '8px', background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600, fontFamily: 'DM Sans, sans-serif' }}>{savingVideo ? 'Saving…' : 'Save video'}</button>
                  </div>
                </div>
              ) : track.music_video_url ? (
                <div>
                  <VideoEmbed url={track.music_video_url} poster={track.music_video_thumb_url} title={track.title} />
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '8px', gap: '10px' }}>
                    <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Official music video</div>
                    {isAdmin && (
                      <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                        <button onClick={startEditVideo} title="Admin: replace the video link"
                          style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 10px', fontSize: '12px', color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>Replace</button>
                        <button onClick={removeOfficialVideo} title="Admin: remove this video"
                          style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 10px', fontSize: '12px', color: '#dc3c3c', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>Remove</button>
                      </div>
                    )}
                  </div>
                </div>
              ) : isAdmin ? (
                <button onClick={startEditVideo}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', width: '100%', aspectRatio: '16 / 9', borderRadius: '12px', border: '1px dashed var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '14px', fontFamily: 'DM Sans, sans-serif' }}>
                  ＋ Add music video <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>(paste a YouTube link)</span>
                </button>
              ) : null}

              {/* Submitted videos (subscriber / contest) */}
              {videos.map(v => (
                <div key={v.id}>
                  {v.cloudinary_url
                    ? <VideoEmbed url={v.cloudinary_url} poster={v.thumbnail_url || v.video_image_url} title={v.title || 'Music video'} />
                    : <div style={{ width: '100%', aspectRatio: '16 / 9', borderRadius: '12px', background: '#0a0a0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '40px' }}>🎬</div>}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '8px', gap: '10px' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '14px', color: 'var(--text-primary)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.title || 'Music video'}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {VIDEO_TYPE_LABEL[v.video_type || ''] || 'Video'}
                        {v.filmmaker_name ? ` · ${v.filmmaker_name}` : ''}
                        {v.content_origin && <> · <OriginMark origin={v.content_origin} size={16} /></>}
                      </div>
                    </div>
                    {isAdmin && (
                      <button onClick={() => removeSubmittedVideo(v.id)} title="Admin: remove this video"
                        style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 10px', fontSize: '12px', color: '#dc3c3c', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', flexShrink: 0 }}>Remove</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── A WORD FROM THE ARTIST ── a written message from the artist. Shows
            for everyone when present; admins add/edit/remove inline. */}
        {(track.artist_message_text || isAdmin) && (
          <div style={{ marginBottom: '48px', maxWidth: '560px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', gap: '10px' }}>
              <div style={{ fontSize: '11px', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: '600' }}>A word from the artist</div>
              {isAdmin && !editingMsg && track.artist_message_text && (
                <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                  <button onClick={startEditMsg} title="Admin: edit this message"
                    style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 10px', fontSize: '12px', color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>Edit</button>
                  <button onClick={removeMsg} title="Admin: remove this message"
                    style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 10px', fontSize: '12px', color: '#dc3c3c', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>Remove</button>
                </div>
              )}
            </div>

            {editingMsg ? (
              <div>
                <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', marginBottom: '6px' }}>A short written message from the artist about this song</label>
                <textarea value={msgTextDraft} onChange={e => setMsgTextDraft(e.target.value)} rows={5} placeholder="Share a few words about this song…"
                  style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '14px', fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box', resize: 'vertical', lineHeight: 1.6 }} />
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '12px' }}>
                  <div style={{ flex: 1 }} />
                  <button onClick={() => setEditingMsg(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '13px', fontFamily: 'DM Sans, sans-serif' }}>Cancel</button>
                  <button onClick={saveMsg} disabled={savingMsg} style={{ padding: '9px 20px', borderRadius: '8px', background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600, fontFamily: 'DM Sans, sans-serif' }}>{savingMsg ? 'Saving…' : 'Save message'}</button>
                </div>
              </div>
            ) : track.artist_message_text ? (
              <blockquote style={{ margin: 0, padding: '18px 22px', borderLeft: '3px solid var(--accent-primary)', background: 'var(--bg-secondary)', borderRadius: '0 12px 12px 0', fontSize: '15px', lineHeight: 1.7, color: 'var(--text-primary)', fontStyle: 'italic', whiteSpace: 'pre-wrap' }}>
                {track.artist_message_text}
                {artist?.name && (<footer style={{ marginTop: '12px', fontStyle: 'normal', fontSize: '13px', color: 'var(--text-muted)' }}>— {artist.name}</footer>)}
              </blockquote>
            ) : isAdmin ? (
              <button onClick={startEditMsg}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', width: '100%', padding: '18px', borderRadius: '12px', border: '1px dashed var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '14px', fontFamily: 'DM Sans, sans-serif' }}>
                ＋ Add a word from the artist <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>(write a short message)</span>
              </button>
            ) : null}
          </div>
        )}

        {/* ── LYRICS / WORDS ── the song's lyrics or text. Long ones collapse to a
            peek so they don't bury the rest of the page; short ones show in full.
            Shows for everyone when present; admins add/edit/remove inline. */}
        {(track.text_content || isAdmin) && (() => {
          const hasText   = !!(track.text_content && track.text_content.trim())
          const heading   = track.text_content_type === 'lyrics' ? 'Lyrics' : hasText ? 'Words' : 'Lyrics'
          const isLong    = (track.text_content?.length || 0) > 400
          const collapsed = isLong && !lyricsOpen
          return (
            <div style={{ marginBottom: '48px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', gap: '10px' }}>
                <div style={{ fontSize: '11px', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: '600' }}>
                  {heading}
                </div>
                {isAdmin && !editingLyrics && hasText && (
                  <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                    <button onClick={startEditLyrics} title="Admin: edit the lyrics"
                      style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 10px', fontSize: '12px', color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>Edit</button>
                    <button onClick={removeLyrics} title="Admin: remove the lyrics"
                      style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 10px', fontSize: '12px', color: '#dc3c3c', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>Remove</button>
                  </div>
                )}
              </div>

              {editingLyrics ? (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                    <label style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Type</label>
                    <select value={lyricsTypeDraft} onChange={e => setLyricsTypeDraft(e.target.value)}
                      style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', fontFamily: 'DM Sans, sans-serif' }}>
                      <option value="lyrics">Lyrics (a song)</option>
                      <option value="description">Description (instrumental)</option>
                      <option value="story">Story / spoken</option>
                    </select>
                  </div>
                  <textarea value={lyricsDraft} onChange={e => setLyricsDraft(e.target.value)} rows={10}
                    placeholder="Paste the lyrics or words for this song…"
                    style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '15px', lineHeight: '1.8', fontFamily: lyricsTypeDraft === 'lyrics' ? 'Playfair Display, serif' : 'DM Sans, sans-serif', boxSizing: 'border-box', resize: 'vertical' }} />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '12px' }}>
                    <div style={{ flex: 1 }} />
                    <button onClick={() => setEditingLyrics(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '13px', fontFamily: 'DM Sans, sans-serif' }}>Cancel</button>
                    <button onClick={saveLyrics} disabled={savingLyrics} style={{ padding: '9px 20px', borderRadius: '8px', background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600, fontFamily: 'DM Sans, sans-serif' }}>{savingLyrics ? 'Saving…' : 'Save lyrics'}</button>
                  </div>
                </div>
              ) : hasText ? (
                <>
                  <div style={{ position: 'relative' }}>
                    <div style={{ fontSize: '16px', color: 'var(--text-secondary)', lineHeight: '1.9', whiteSpace: 'pre-wrap', fontFamily: track.text_content_type === 'lyrics' ? 'Playfair Display, serif' : 'DM Sans, sans-serif', maxWidth: '620px', maxHeight: collapsed ? '150px' : 'none', overflow: 'hidden' }}>
                      {track.text_content}
                    </div>
                    {collapsed && (
                      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '70px', background: 'linear-gradient(to bottom, transparent, var(--bg-primary))', pointerEvents: 'none' }} />
                    )}
                  </div>
                  {isLong && (
                    <button onClick={() => setLyricsOpen(o => !o)}
                      style={{ marginTop: '12px', background: 'none', border: '1px solid var(--border)', borderRadius: '20px', padding: '7px 16px', fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>
                      {lyricsOpen ? 'Hide lyrics ▴' : 'Show full lyrics ▾'}
                    </button>
                  )}
                </>
              ) : isAdmin ? (
                <button onClick={startEditLyrics}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', width: '100%', padding: '18px', borderRadius: '12px', border: '1px dashed var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '14px', fontFamily: 'DM Sans, sans-serif' }}>
                  ＋ Add lyrics <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>(paste the words for this song)</span>
                </button>
              ) : null}
            </div>
          )
        })()}

        {/* ── SONG NOTES ── expansion text + images. Shows only when populated;
            admins see Edit/Add controls even when empty. */}
        {(() => {
          const notesImages = track.song_notes_images || []
          const hasNotes = !!(track.song_notes && track.song_notes.trim()) || notesImages.length > 0
          if (!hasNotes && !isAdmin) return null
          return (
            <div style={{ marginBottom: '48px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                <div style={{ fontSize: '11px', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: '600' }}>Song Notes</div>
                {isAdmin && !editingNotes && (
                  <button onClick={startEditNotes} style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '8px', padding: '4px 12px', fontSize: '12px', color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>
                    {hasNotes ? 'Edit' : '+ Add song notes'}
                  </button>
                )}
              </div>

              {editingNotes ? (
                <div>
                  <textarea value={notesDraft} onChange={e => setNotesDraft(e.target.value)} rows={6}
                    placeholder="The story behind this song, context, credits — anything that enriches it."
                    style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '15px', lineHeight: '1.7', fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box', resize: 'vertical' }} />
                  {imagesDraft.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '12px' }}>
                      {imagesDraft.map(url => (
                        <div key={url} style={{ position: 'relative', width: '96px', height: '96px', borderRadius: '8px', overflow: 'hidden', background: 'var(--bg-secondary)' }}>
                          <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          <button onClick={() => setImagesDraft(prev => prev.filter(u => u !== url))}
                            style={{ position: 'absolute', top: '4px', right: '4px', width: '22px', height: '22px', borderRadius: '50%', background: 'rgba(0,0,0,0.65)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '12px', lineHeight: 1 }}>✕</button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '14px', flexWrap: 'wrap' }}>
                    <label style={{ fontSize: '13px', color: 'var(--accent-primary)', cursor: uploadingImg ? 'default' : 'pointer', fontWeight: 500 }}>
                      {uploadingImg ? 'Uploading…' : '+ Add image'}
                      <input type="file" accept="image/*" style={{ display: 'none' }} disabled={uploadingImg} onChange={e => { addNotesImage(e.target.files?.[0] || null); e.target.value = '' }} />
                    </label>
                    <div style={{ flex: 1 }} />
                    <button onClick={() => setEditingNotes(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '13px', fontFamily: 'DM Sans, sans-serif' }}>Cancel</button>
                    <button onClick={saveNotes} disabled={savingNotes} style={{ padding: '9px 20px', borderRadius: '8px', background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 600, fontFamily: 'DM Sans, sans-serif' }}>{savingNotes ? 'Saving…' : 'Save notes'}</button>
                  </div>
                </div>
              ) : (
                <>
                  {track.song_notes && track.song_notes.trim() && (
                    <div style={{ fontSize: '16px', color: 'var(--text-secondary)', lineHeight: '1.8', whiteSpace: 'pre-wrap', maxWidth: '620px', marginBottom: notesImages.length ? '20px' : 0 }}>
                      {track.song_notes}
                    </div>
                  )}
                  {notesImages.length > 0 && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '14px' }}>
                      {notesImages.map((url, i) => (
                        <img key={i} src={url} alt="" style={{ width: '100%', borderRadius: '12px', display: 'block' }} />
                      ))}
                    </div>
                  )}
                  {!hasNotes && isAdmin && (
                    <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontStyle: 'italic' }}>No notes yet — add text and/or images to enrich this song's page.</div>
                  )}
                </>
              )}
            </div>
          )
        })()}

        {/* More from this artist — the body of work */}
        {!restricted && others.length > 0 && artist && (
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '18px' }}>
              <h2 style={{ fontFamily: 'Playfair Display, serif', fontSize: '22px', fontWeight: '700', color: 'var(--text-primary)' }}>
                More from {artist.name}
              </h2>
              <button onClick={() => router.push(`/artist/${artist.id}`)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--accent-primary)', fontSize: '13px', fontWeight: '500', fontFamily: 'DM Sans, sans-serif' }}>
                View artist →
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '20px' }}>
              {others.map(o => (
                <button key={o.id} onClick={() => router.push(`/song/${o.id}`)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}>
                  <div style={{ position: 'relative', aspectRatio: '1', borderRadius: '12px', overflow: 'hidden', marginBottom: '10px', background: 'var(--bg-secondary)' }}>
                    <img src={o.track_image_url || defaultImg || ''} alt={o.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: '500', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.title}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    <OriginMark origin={o.content_origin} size={16} /> {o.duration || ''}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Restricted-visitor funnel: locked teasers + join band. Data-driven, so
            every monthly porch pick gets this automatically — no per-song setup. */}
        {restricted && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '44px' }}>
            {artist && (
              <LockedTeaserRow
                heading={<>More from {artist.name}</>}
                items={others}
                defaultImg={defaultImg || ''}
                onUnlock={() => router.push('/subscribe')}
              />
            )}
            <LockedTeaserRow
              heading={genreLabel ? `More like this in ${genreLabel}` : 'More like this'}
              items={genreTeasers}
              defaultImg={defaultImg || ''}
              onUnlock={() => router.push('/subscribe')}
            />

            {/* Join band — become a member, or leave an email */}
            <div style={{ borderRadius: '18px', padding: '34px 28px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color, rgba(128,128,128,0.18))', textAlign: 'center' }}>
              <h2 style={{ fontFamily: 'Playfair Display, serif', fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '10px' }}>
                Hear the whole thing
              </h2>
              <p style={{ fontSize: '15px', color: 'var(--text-muted)', maxWidth: '460px', margin: '0 auto 22px', lineHeight: 1.55 }}>
                This is one song off the front porch. Members get the full catalog — every track, album, story and film. Join us, or leave your email and we&rsquo;ll keep you posted.
              </p>
              <button onClick={() => router.push('/subscribe')}
                style={{ background: 'var(--accent-primary)', color: '#fff', border: 'none', borderRadius: '999px', padding: '13px 32px', fontSize: '15px', fontWeight: 600, cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}>
                Become a member
              </button>

              {!leadDone ? (
                <form onSubmit={submitLead} style={{ marginTop: '24px', display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '360px', margin: '24px auto 0' }}>
                  <input
                    type="text" value={leadName} onChange={e => setLeadName(e.target.value)}
                    placeholder="Your name (optional)"
                    style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', border: '1px solid var(--border-color, rgba(128,128,128,0.3))', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '14px', fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box' }}
                  />
                  <input
                    type="email" required value={leadEmail} onChange={e => setLeadEmail(e.target.value)}
                    placeholder="you@email.com"
                    style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', border: '1px solid var(--border-color, rgba(128,128,128,0.3))', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: '14px', fontFamily: 'DM Sans, sans-serif', boxSizing: 'border-box' }}
                  />
                  <button type="submit" disabled={leadLoading}
                    style={{ background: 'none', border: '1px solid var(--accent-primary)', color: 'var(--accent-primary)', borderRadius: '999px', padding: '11px 24px', fontSize: '14px', fontWeight: 600, cursor: leadLoading ? 'default' : 'pointer', opacity: leadLoading ? 0.6 : 1, fontFamily: 'DM Sans, sans-serif' }}>
                    {leadLoading ? 'Joining…' : 'Join the list'}
                  </button>
                </form>
              ) : (
                <p style={{ marginTop: '22px', fontSize: '14px', color: 'var(--text-muted)' }}>
                  ✓ You&rsquo;re on the list — thanks for joining us.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
