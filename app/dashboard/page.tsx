'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { uploadToCloudinary } from '@/lib/cloudinaryUpload'
import { syncTrackAccess } from '@/lib/trackAccess'
import { useRouter } from 'next/navigation'
import { usePlayer } from '@/context/PlayerContext'
import { StoriesTab } from './StoriesTab'

// Synthetic album id used to group standalone singles (tracks with no album).
const SINGLES_ID = '__singles__'

// ─── Types ───────────────────────────────────────────────────────────────────

type Profile = { id: string; role: string; full_name: string | null; artist_id: string | null }
type Artist  = { id: string; name: string; bio: string | null; photo_url: string | null; stripe_account_id?: string | null; stripe_onboarded?: boolean | null }
type Track = {
  id: string; title: string; duration: string | null; status: string | null
  track_type: string | null; content_origin: string | null; track_number: number | null
  cloudinary_url: string | null; track_image_url: string | null; album_id: string | null
  price: number | null; text_content: string | null; cover_welcome: boolean | null
  music_video_welcome: boolean | null; explicit: boolean | null; tagline: string | null; track_canvas_url: string | null
  mood_tags: string[] | null; coach_categories: string[] | null
}
type Album = {
  id: string; title: string; status: string | null; album_type: string | null
  cover_url: string | null; hero_image_url: string | null; hero_video_url: string | null; price: number | null; description: string | null
  tracks?: Track[]
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const s = {
  page:         { minHeight: '100vh', background: 'var(--bg-primary)', fontFamily: 'DM Sans, sans-serif' },
  header:       { borderBottom: '1px solid var(--border)', padding: '0 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '64px', background: 'var(--bg-secondary)' },
  logoText:     { fontFamily: 'Playfair Display, serif', fontSize: '20px', fontWeight: '700', color: 'var(--text-primary)' },
  headerRight:  { display: 'flex', alignItems: 'center', gap: '16px' },
  userName:     { fontSize: '13px', color: 'var(--text-muted)' },
  signOutBtn:   { padding: '7px 16px', borderRadius: '8px', background: 'none', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer' },
  main:         { maxWidth: '960px', margin: '0 auto', padding: '40px 24px' },
  greeting:     { fontFamily: 'Playfair Display, serif', fontSize: '28px', fontWeight: '700', color: 'var(--text-primary)', marginBottom: '6px' },
  subGreeting:  { fontSize: '14px', color: 'var(--text-muted)', marginBottom: '32px' },
  statsRow:     { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '40px' },
  statCard:     { background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '14px', padding: '20px 24px' },
  statNum:      { fontFamily: 'Playfair Display, serif', fontSize: '32px', fontWeight: '700', color: 'var(--accent-primary)', marginBottom: '4px' },
  statLabel:    { fontSize: '12px', color: 'var(--text-muted)', textTransform: 'uppercase' as const, letterSpacing: '0.06em' },
  section:      { marginBottom: '40px' },
  sectionHead:  { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' },
  sectionTitle: { fontFamily: 'Playfair Display, serif', fontSize: '20px', fontWeight: '600', color: 'var(--text-primary)' },
  btn:          { padding: '9px 20px', borderRadius: '8px', background: 'var(--accent-primary)', color: 'white', fontSize: '13px', fontWeight: '600', border: 'none', cursor: 'pointer' },
  btnSm:        { padding: '6px 14px', borderRadius: '6px', background: 'var(--accent-primary)', color: 'white', fontSize: '12px', fontWeight: '600', border: 'none', cursor: 'pointer' },
  btnSmSecondary: { padding: '6px 14px', borderRadius: '6px', background: 'var(--bg-card)', color: 'var(--text-secondary)', fontSize: '12px', fontWeight: '500', border: '1px solid var(--border)', cursor: 'pointer' },
  btnSmDanger:  { padding: '6px 14px', borderRadius: '6px', background: 'rgba(220,60,60,0.1)', color: '#dc3c3c', fontSize: '12px', fontWeight: '500', border: '1px solid rgba(220,60,60,0.3)', cursor: 'pointer' },
  btnSecondary: { padding: '9px 20px', borderRadius: '8px', background: 'none', border: '1px solid var(--border)', color: 'var(--text-secondary)', fontSize: '13px', fontWeight: '500', cursor: 'pointer' },
  albumCard:    (status: string) => ({ background: 'var(--bg-secondary)', border: `1px solid ${status === 'published' ? 'rgba(43,122,143,0.4)' : status === 'private' ? 'rgba(150,100,200,0.3)' : 'var(--border)'}`, borderLeft: `4px solid ${status === 'published' ? 'var(--accent-primary)' : status === 'private' ? '#9664c8' : 'var(--border)'}`, borderRadius: '14px', padding: '20px', marginBottom: '12px' }),
  albumHeader:  { display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' },
  albumCover:   { width: '56px', height: '56px', borderRadius: '8px', objectFit: 'cover' as const, background: 'var(--bg-card)', flexShrink: 0 },
  albumTitle:   { fontFamily: 'Playfair Display, serif', fontSize: '16px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '4px' },
  albumMeta:    { fontSize: '12px', color: 'var(--text-muted)' },
  albumActions: { display: 'flex', gap: '8px', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--border)', flexWrap: 'wrap' as const },
  trackRow:     { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid var(--border)', gap: '8px' },
  trackLeft:    { display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 },
  trackThumb:   { width: '36px', height: '36px', borderRadius: '4px', objectFit: 'cover' as const, flexShrink: 0, background: 'var(--bg-card)' },
  trackTitle:   { fontSize: '14px', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const },
  trackMeta:    { fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' },
  trackActions: { display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 },
  statusBadge:  (status: string) => ({ display: 'inline-block', padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '500', background: status === 'published' ? 'rgba(43,122,143,0.12)' : status === 'private' ? 'rgba(150,100,200,0.12)' : 'rgba(150,150,150,0.12)', color: status === 'published' ? 'var(--accent-primary)' : status === 'private' ? '#9664c8' : 'var(--text-muted)', cursor: 'pointer' }),
  playBtn:      (active: boolean) => ({ width: '30px', height: '30px', borderRadius: '50%', background: active ? 'var(--accent-primary)' : 'var(--bg-card)', color: active ? 'white' : 'var(--text-muted)', border: '1px solid var(--border)', cursor: 'pointer', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }),
  adminBanner:  { background: 'rgba(224,122,95,0.08)', border: '1px solid rgba(224,122,95,0.2)', borderRadius: '10px', padding: '12px 16px', marginBottom: '24px', fontSize: '13px', color: 'var(--accent-secondary)' },
  artistSelector: { background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 14px', fontSize: '14px', color: 'var(--text-primary)', outline: 'none', marginLeft: '12px' },
  emptyState:   { padding: '40px', textAlign: 'center' as const, color: 'var(--text-muted)', fontSize: '14px', background: 'var(--bg-secondary)', borderRadius: '14px', border: '1px solid var(--border)' },
  confirmBox:   { background: 'rgba(220,60,60,0.08)', border: '1px solid rgba(220,60,60,0.3)', borderRadius: '8px', padding: '12px 16px', marginTop: '8px', fontSize: '13px', color: '#dc3c3c' },
  editCard:     { background: 'var(--bg-card)', border: '1px solid var(--accent-primary)', borderRadius: '10px', padding: '16px', marginTop: '8px' },
  input:        { width: '100%', padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', outline: 'none', boxSizing: 'border-box' as const },
  select:       { width: '100%', padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', outline: 'none', boxSizing: 'border-box' as const },
  textarea:     { width: '100%', padding: '8px 12px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', outline: 'none', boxSizing: 'border-box' as const, minHeight: '80px' },
  fileInput:    { width: '100%', padding: '8px 12px', borderRadius: '7px', border: '1px dashed var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box' as const },
  label:        { display: 'block', fontSize: '11px', fontWeight: '600', color: 'var(--text-secondary)', marginBottom: '4px', marginTop: '10px', textTransform: 'uppercase' as const, letterSpacing: '0.06em' },
  fieldRow:     { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' },
  contentTab:   (active: boolean) => ({ padding: '8px 20px', borderRadius: '20px', fontSize: '13px', fontWeight: '500', border: 'none', cursor: 'pointer', background: active ? 'var(--accent-primary)' : 'var(--bg-secondary)', color: active ? 'white' : 'var(--text-muted)' }),
  comingSoon:   { padding: '32px', textAlign: 'center' as const, color: 'var(--text-muted)', fontSize: '14px', background: 'var(--bg-secondary)', borderRadius: '14px', border: '1px dashed var(--border)' },
}

const originEmoji = (o?: string | null) => o === '100% human' ? '🧑' : o === 'human+ai' ? '🧑🤖' : o === 'ai generated' ? '🤖' : ''
const statusCycle = (s: string) => s === 'draft' ? 'private' : s === 'private' ? 'published' : 'draft'
const statusNext  = (s: string) => s === 'draft' ? 'Make Private' : s === 'private' ? 'Publish' : 'Unpublish'

async function uploadImage(file: File, folder: string): Promise<string> {
  return (await uploadToCloudinary(file, folder, 'image')).url
}

async function uploadVideo(file: File, folder: string): Promise<string> {
  return (await uploadToCloudinary(file, folder, 'video')).url
}

export default function Dashboard() {
  const router = useRouter()
  const { playTrack, togglePlay, currentTrack, isPlaying } = usePlayer()

  const [profile, setProfile]         = useState<Profile | null>(null)
  const [artist, setArtist]           = useState<Artist | null>(null)
  const [allArtists, setAllArtists]   = useState<Artist[]>([])
  const [albums, setAlbums]           = useState<Album[]>([])
  const [loading, setLoading]         = useState(true)
  const [saving, setSaving]           = useState(false)
  const [adminViewArtistId, setAdminViewArtistId] = useState<string>('')
  const [contentTab, setContentTab]   = useState<'music' | 'books' | 'films' | 'stories'>('music')

  const [editingTrackId, setEditingTrackId] = useState<string | null>(null)
  const [editTrack, setEditTrack]           = useState<Partial<Track>>({})
  const [editingAlbumId, setEditingAlbumId] = useState<string | null>(null)
  const [editAlbum, setEditAlbum]           = useState<Partial<Album>>({})
  const [confirmDelete, setConfirmDelete]   = useState<{ type: string; id: string; name: string; albumId?: string } | null>(null)
  const [copiedId, setCopiedId]             = useState<string | null>(null)
  const [message, setMessage]               = useState<{ type: string; text: string } | null>(null)

  const [trackImageFile, setTrackImageFile]         = useState<File | null>(null)
  const [trackVideoFile, setTrackVideoFile]         = useState<File | null>(null)
  const [trackCanvasFile, setTrackCanvasFile]       = useState<File | null>(null)
  const [trackSongStoryFile, setTrackSongStoryFile] = useState<File | null>(null)
  const [albumCoverFile, setAlbumCoverFile]         = useState<File | null>(null)
  const [albumHeroFile, setAlbumHeroFile]           = useState<File | null>(null)
  const [albumHeroVideoFile, setAlbumHeroVideoFile] = useState<File | null>(null)

  const realAlbums      = albums.filter(a => a.id !== SINGLES_ID)
  const realAlbumCount  = realAlbums.length
  const totalTracks     = albums.reduce((sum, a) => sum + (a.tracks?.length || 0), 0)
  const publishedTracks = albums.reduce((sum, a) => sum + (a.tracks?.filter(t => t.status === 'published').length || 0), 0)
  const draftTracks     = albums.reduce((sum, a) => sum + (a.tracks?.filter(t => t.status === 'draft').length || 0), 0)

useEffect(() => {
    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/login'); return }
      const { data: profileData } = await supabase.from('profiles').select('*').eq('id', user.id).single()
      if (!profileData) { router.push('/login'); return }
      // Guard: only artists and admins belong on the dashboard
      if (profileData.role !== 'admin' && !profileData.artist_id) {
        router.push('/profile')
        return
      }
      setProfile(profileData)
      if (profileData.role === 'admin') {
        const { data: artistsData } = await supabase.from('artists').select('id, name, bio, photo_url').order('name')
        if (artistsData) setAllArtists(artistsData)
      }
      if (profileData.artist_id) await loadArtistData(profileData.artist_id)
      else setLoading(false)
    }
    init()
  }, [])

  const loadArtistData = async (artistId: string) => {
    setLoading(true)
    const { data: artistData } = await supabase.from('artists').select('id, name, bio, photo_url, stripe_account_id, stripe_onboarded').eq('id', artistId).single()
    if (artistData) setArtist(artistData)
    const TRACK_FIELDS = 'id, title, duration, status, track_type, content_origin, track_number, cloudinary_url, track_image_url, track_canvas_url, album_id, price, text_content, cover_welcome, music_video_welcome, explicit, tagline, mood_tags, coach_categories'
    const { data: albumsData } = await supabase.from('albums').select('id, title, status, album_type, cover_url, hero_image_url, hero_video_url, price, description').eq('artist_id', artistId).order('title')
    const built: any[] = []
    if (albumsData) {
      const albumsWithTracks = await Promise.all(
        albumsData.map(async (album) => {
          const { data: tracks } = await supabase.from('tracks')
            .select(TRACK_FIELDS)
            .eq('album_id', album.id).order('track_number', { nullsFirst: false })
          return { ...album, tracks: tracks || [] }
        })
      )
      built.push(...albumsWithTracks)
    }
    // Standalone singles (tracks not attached to any album) — grouped into a
    // synthetic "Singles" card so they're visible and editable here too.
    const { data: singles } = await supabase.from('tracks')
      .select(TRACK_FIELDS)
      .eq('artist_id', artistId).is('album_id', null)
      .order('track_number', { nullsFirst: false }).order('created_at', { ascending: false })
    if (singles && singles.length) {
      built.push({ id: SINGLES_ID, title: 'Singles', album_type: 'single', status: null, cover_url: null, hero_image_url: null, hero_video_url: null, price: null, description: null, tracks: singles })
    }
    setAlbums(built)
    setLoading(false)
  }

  const handleSignOut = async () => { await supabase.auth.signOut(); router.push('/login') }

  const handleAdminArtistChange = (artistId: string) => {
    setAdminViewArtistId(artistId)
    if (artistId) loadArtistData(artistId)
    else { setArtist(null); setAlbums([]) }
  }

  const handleConnectStripe = async () => {
    if (!artist) return
    setSaving(true)
    setMessage({ type: 'success', text: 'Opening Stripe…' })
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const res = await fetch('/api/stripe/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artistId: artist.id, userId: user?.id, email: user?.email }),
      })
      const data = await res.json()
      if (data.url) {
        window.location.href = data.url
      } else {
        setMessage({ type: 'error', text: data.error || 'Could not start Stripe onboarding.' })
        setSaving(false)
      }
    } catch (err) {
      setMessage({ type: 'error', text: (err as Error).message })
      setSaving(false)
    }
  }

  const toggleTrackStatus = async (track: Track) => {
    const newStatus = statusCycle(track.status || 'draft')
    const { error } = await supabase.from('tracks').update({ status: newStatus }).eq('id', track.id)
    if (!error) setAlbums(prev => prev.map(a => ({ ...a, tracks: a.tracks?.map(t => t.id === track.id ? { ...t, status: newStatus } : t) })))
  }

  // Add a standalone single into an existing album — moves it out of the
  // Singles group and into that album's track list.
  const addToAlbum = async (track: Track, albumId: string) => {
    if (!albumId) return
    const albumTitle = albums.find(a => a.id === albumId)?.title || 'the album'
    const { error } = await supabase.from('tracks').update({ album_id: albumId }).eq('id', track.id)
    if (error) { setMessage({ type: 'error', text: error.message }); return }
    setAlbums(prev => {
      const moved = { ...track, album_id: albumId }
      let next = prev.map(a => a.id === SINGLES_ID ? { ...a, tracks: a.tracks?.filter(t => t.id !== track.id) } : a)
      next = next.map(a => a.id === albumId ? { ...a, tracks: [...(a.tracks || []), moved] } : a)
      next = next.filter(a => a.id !== SINGLES_ID || (a.tracks && a.tracks.length > 0))
      return next
    })
    setMessage({ type: 'success', text: `"${track.title}" added to ${albumTitle}.` })
  }

  // Pull a track out of its album — it becomes a standalone single (album_id null)
  // and moves into the synthetic "Singles" group.
  const removeFromAlbum = async (track: Track) => {
    const { error } = await supabase.from('tracks').update({ album_id: null }).eq('id', track.id)
    if (error) { setMessage({ type: 'error', text: error.message }); return }
    setAlbums(prev => {
      const moved = { ...track, album_id: null }
      let next = prev.map(a => a.id === SINGLES_ID ? a : { ...a, tracks: a.tracks?.filter(t => t.id !== track.id) })
      if (next.some(a => a.id === SINGLES_ID)) {
        next = next.map(a => a.id === SINGLES_ID ? { ...a, tracks: [...(a.tracks || []), moved] } : a)
      } else {
        next = [...next, { id: SINGLES_ID, title: 'Singles', album_type: 'single', status: null, cover_url: null, hero_image_url: null, hero_video_url: null, price: null, description: null, tracks: [moved] } as any]
      }
      return next
    })
    setMessage({ type: 'success', text: `"${track.title}" is now a standalone single.` })
  }

  const toggleAlbumStatus = async (album: Album) => {
    const newStatus = statusCycle(album.status || 'draft')
    const { error } = await supabase.from('albums').update({ status: newStatus }).eq('id', album.id)
    if (!error) setAlbums(prev => prev.map(a => a.id === album.id ? { ...a, status: newStatus } : a))
  }

  const resetTrackFiles = () => {
    setTrackImageFile(null); setTrackVideoFile(null); setTrackSongStoryFile(null); setTrackCanvasFile(null)
  }

  const handleSaveTrack = async (trackId: string) => {
    setSaving(true)
    const updates: any = { ...editTrack }
    if (updates.price !== undefined) updates.price = updates.price ? parseFloat(updates.price) : null
    if (updates.track_number !== undefined) updates.track_number = updates.track_number ? parseInt(updates.track_number) : null
    if (updates.mood_tags !== undefined) updates.mood_tags = updates.mood_tags?.length > 0 ? updates.mood_tags : null
    if (updates.coach_categories !== undefined) updates.coach_categories = updates.coach_categories?.length > 0 ? updates.coach_categories : null
    try {
      if (trackImageFile) {
        setMessage({ type: 'success', text: 'Uploading track image...' })
        updates.track_image_url = await uploadImage(trackImageFile, `tracks/${trackId}`)
      }
      if (trackVideoFile) {
        setMessage({ type: 'success', text: 'Uploading music video...' })
        updates.music_video_url = await uploadVideo(trackVideoFile, `tracks/${trackId}/video`)
      }
      if (trackSongStoryFile) {
        setMessage({ type: 'success', text: 'Uploading Song Story...' })
        updates.artist_message_url = await uploadVideo(trackSongStoryFile, `tracks/${trackId}/song-story`)
      }
      if (trackCanvasFile) {
        setMessage({ type: 'success', text: 'Uploading Canvas...' })
        updates.track_canvas_url = await uploadVideo(trackCanvasFile, `tracks/${trackId}/canvas`)
      }
      const { error } = await supabase.from('tracks').update(updates).eq('id', trackId)
      if (!error) {
        setAlbums(prev => prev.map(a => ({ ...a, tracks: a.tracks?.map(t => t.id === trackId ? { ...t, ...updates } : t) })))
        setEditingTrackId(null); setEditTrack({}); resetTrackFiles()
        setMessage({ type: 'success', text: 'Track updated.' })
      } else { setMessage({ type: 'error', text: error.message }) }
    } catch (err) { setMessage({ type: 'error', text: (err as Error).message }) }
    setSaving(false)
  }

  const handleSaveAlbum = async (albumId: string) => {
    setSaving(true)
    const updates: any = { ...editAlbum }
    if (updates.price !== undefined) updates.price = updates.price ? parseFloat(updates.price) : null
    try {
      if (albumCoverFile) {
        setMessage({ type: 'success', text: 'Uploading album cover...' })
        updates.cover_url = await uploadImage(albumCoverFile, `albums/${albumId}`)
      }
      if (albumHeroFile) {
        setMessage({ type: 'success', text: 'Uploading hero image...' })
        updates.hero_image_url = await uploadImage(albumHeroFile, `albums/${albumId}/hero`)
      }
      if (albumHeroVideoFile) {
        setMessage({ type: 'success', text: 'Uploading hero video...' })
        updates.hero_video_url = await uploadVideo(albumHeroVideoFile, `albums/${albumId}/hero`)
      }
      const { error } = await supabase.from('albums').update(updates).eq('id', albumId)
      if (!error) {
        // A price change (to/from $0) flips every track on the album free<->protected.
        if (updates.price !== undefined) {
          const { data: albumTracks } = await supabase.from('tracks').select('id').eq('album_id', albumId)
          await Promise.all((albumTracks || []).map(t => syncTrackAccess(t.id)))
        }
        setAlbums(prev => prev.map(a => a.id === albumId ? { ...a, ...updates } : a))
        setEditingAlbumId(null); setEditAlbum({}); setAlbumCoverFile(null); setAlbumHeroFile(null); setAlbumHeroVideoFile(null)
        setMessage({ type: 'success', text: 'Album updated.' })
      } else { setMessage({ type: 'error', text: error.message }) }
    } catch (err) { setMessage({ type: 'error', text: (err as Error).message }) }
    setSaving(false)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    const table = confirmDelete.type === 'album' ? 'albums' : 'tracks'
    const { error } = await supabase.from(table).delete().eq('id', confirmDelete.id)
    if (!error) {
      if (confirmDelete.type === 'album') setAlbums(prev => prev.filter(a => a.id !== confirmDelete.id))
      else setAlbums(prev => prev.map(a => ({ ...a, tracks: a.tracks?.filter(t => t.id !== confirmDelete.id) })))
      setMessage({ type: 'success', text: `${confirmDelete.type === 'album' ? 'Album' : 'Track'} deleted.` })
    } else { setMessage({ type: 'error', text: error.message }) }
    setConfirmDelete(null)
  }

  const copyPrivateLink = async (trackId: string) => {
    await navigator.clipboard.writeText(`${window.location.origin}/track/${trackId}?preview=true`)
    setCopiedId(trackId)
    setTimeout(() => setCopiedId(null), 2000)
  }

  if (loading) return (
    <div style={{ ...s.page, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Loading...</div>
    </div>
  )

  const isAdmin = profile?.role === 'admin'
  const greetingName = isAdmin ? (profile?.full_name?.split(' ')[0] || 'Les') : (artist?.name || 'Artist')
  const uploadPath = '/dashboard/upload'

  const msg = message && (
    <div style={{ padding: '12px 16px', borderRadius: '8px', marginBottom: '20px', background: message.type === 'success' ? 'rgba(43,122,143,0.1)' : 'rgba(220,60,60,0.1)', border: `1px solid ${message.type === 'success' ? 'var(--accent-primary)' : '#dc3c3c'}`, color: message.type === 'success' ? 'var(--accent-primary)' : '#dc3c3c', fontSize: '14px' }}>
      {message.text}
    </div>
  )

  const renderTagSection = (
    sectionLabel: string, tags: string[], current: string[],
    max: number, accentColor: string, onToggle: (tag: string) => void
  ) => (
    <div style={{ marginTop: '12px', marginBottom: '8px' }}>
      <div style={{ fontSize: '11px', fontWeight: '600', color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>
        {sectionLabel} <span style={{ fontWeight: '400', textTransform: 'none' as const, letterSpacing: 0, color: 'var(--text-muted)' }}>— optional · up to {max}</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap' as const, gap: '5px' }}>
        {tags.map(tag => {
          const active = current.includes(tag)
          const atMax = current.length >= max && !active
          return (
            <button key={tag} type="button" onClick={() => !atMax && onToggle(tag)}
              style={{ padding: '3px 10px', borderRadius: '20px', fontSize: '11px', border: `1px solid ${active ? accentColor : 'var(--border)'}`, background: active ? accentColor : 'none', color: active ? 'white' : 'var(--text-muted)', cursor: atMax ? 'not-allowed' : 'pointer', opacity: atMax ? 0.4 : 1 }}>
              {tag}
            </button>
          )
        })}
      </div>
    </div>
  )

  return (
    <div style={s.page}>
      <div style={s.header}>
        <div style={s.logoText}>Human Echo</div>
        <div style={s.headerRight}>
          <span style={s.userName}>{isAdmin ? '⚙ Admin' : artist?.name || 'Artist'}</span>
          <button style={s.signOutBtn} onClick={handleSignOut}>Sign out</button>
        </div>
      </div>

      <div style={s.main}>
        <div style={s.greeting}>Welcome back, {greetingName}.</div>
        <div style={s.subGreeting}>{isAdmin ? 'Full admin access.' : 'Your Human Echo artist dashboard.'}</div>

        {msg}

        {isAdmin && (
          <div style={s.adminBanner}>
            ⚙ Admin — viewing any artist's content.
            <select style={s.artistSelector} value={adminViewArtistId} onChange={e => handleAdminArtistChange(e.target.value)}>
              <option value="">— select an artist —</option>
              {allArtists.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        )}

        {!artist && !isAdmin && <div style={s.emptyState}>Your artist profile hasn't been linked yet. Contact the Human Echo team.</div>}
        {!artist && isAdmin && !adminViewArtistId && <div style={s.emptyState}>Select an artist above to view their content.</div>}

        {artist && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '32px', padding: '20px', background: 'var(--bg-secondary)', borderRadius: '14px', border: '1px solid var(--border)' }}>
              {artist.photo_url && <img src={artist.photo_url} alt={artist.name} style={{ width: '64px', height: '64px', borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--border)', flexShrink: 0 }} />}
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '18px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '4px' }}>{artist.name}</div>
                {artist.bio && <div style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.5' }}>{artist.bio.substring(0, 120)}{artist.bio.length > 120 ? '…' : ''}</div>}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexShrink: 0, flexWrap: 'wrap' as const }}>
                <button style={s.btn} onClick={() => router.push(`${uploadPath}?mode=album&artist=${artist?.id || adminViewArtistId}`)}>+ New Album</button>
                <button style={s.btn} onClick={() => router.push(`${uploadPath}?mode=track&artist=${artist?.id || adminViewArtistId}`)}>+ Add Track</button>
                <button style={s.btn} onClick={() => router.push(`${uploadPath}?mode=single&artist=${artist?.id || adminViewArtistId}`)}>+ New Single</button>
                <button style={s.btnSecondary} onClick={() => router.push(`/artist/${artist?.id || adminViewArtistId}`)}>View Artist Page →</button>
                
                {isAdmin && <button style={s.btnSecondary} onClick={() => router.push('/admin/upload')}>Admin Portal</button>}
              </div>
            </div>

            {/* ── Payouts / Stripe Connect ─────────────────────────────────── */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', marginBottom: '32px', padding: '18px 20px', background: 'var(--bg-secondary)', borderRadius: '14px', border: '1px solid var(--border)', flexWrap: 'wrap' as const }}>
              <div style={{ flex: 1, minWidth: '220px' }}>
                <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '15px', fontWeight: '600', color: 'var(--text-primary)', marginBottom: '4px' }}>
                  💳 Payouts
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                  {artist.stripe_onboarded
                    ? 'Your bank is connected. You’ll receive 85% of every sale automatically.'
                    : artist.stripe_account_id
                      ? 'You started connecting your bank but haven’t finished. Complete setup to get paid.'
                      : 'Connect your bank to receive 85% of every sale. Human Echo keeps 15%.'}
                </div>
              </div>
              <div style={{ flexShrink: 0 }}>
                {artist.stripe_onboarded ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 18px', borderRadius: '8px', background: 'rgba(43,122,143,0.12)', color: 'var(--accent-primary)', fontSize: '13px', fontWeight: '600', border: '1px solid rgba(43,122,143,0.4)' }}>
                    ✓ Payouts active
                  </span>
                ) : (
                  <button style={s.btn} onClick={handleConnectStripe} disabled={saving}>
                    {saving ? 'Opening…' : artist.stripe_account_id ? 'Finish setup' : 'Connect bank to get paid'}
                  </button>
                )}
              </div>
            </div>

            <div style={s.statsRow}>
              {[{ num: realAlbumCount, label: 'Albums' }, { num: totalTracks, label: 'Tracks' }, { num: publishedTracks, label: 'Published' }, { num: draftTracks, label: 'Drafts' }].map(stat => (
                <div key={stat.label} style={s.statCard}>
                  <div style={s.statNum}>{stat.num}</div>
                  <div style={s.statLabel}>{stat.label}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '28px', flexWrap: 'wrap' as const }}>
              {(['music', 'books', 'films', 'stories'] as const).map(tab => (
                <button key={tab} style={s.contentTab(contentTab === tab)} onClick={() => setContentTab(tab)}>
                  {tab === 'music' ? '🎵 Music' : tab === 'books' ? '📚 Books' : tab === 'films' ? '🎬 Films' : '📖 Stories'}
                </button>
              ))}
            </div>

            {contentTab === 'music' && (
              <div style={s.section}>
                <div style={s.sectionHead}>
                  <div style={s.sectionTitle}>Albums & Tracks</div>
                  <button style={s.btn} onClick={() => router.push(`${uploadPath}?artist=${artist?.id || adminViewArtistId}`)}>+ Add Music</button>
                </div>

                {confirmDelete && (
                  <div style={s.confirmBox}>
                    <div style={{ marginBottom: '10px' }}>⚠️ Delete <strong>"{confirmDelete.name}"</strong>? This cannot be undone.</div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button style={s.btnSmDanger} onClick={handleDelete}>Yes, delete</button>
                      <button style={s.btnSmSecondary} onClick={() => setConfirmDelete(null)}>Cancel</button>
                    </div>
                  </div>
                )}

                {albums.length === 0 ? (
                  <div style={s.emptyState}>
                    No albums yet.
                    <div style={{ marginTop: '12px' }}>
                      <button style={s.btn} onClick={() => router.push(`${uploadPath}?mode=track&artist=${artist?.id || adminViewArtistId}`)}>Upload your first track →</button>
                    </div>
                  </div>
                ) : (
                  albums.map(album => (
                    <div key={album.id} style={s.albumCard(album.status || 'draft')}>
                      <div style={s.albumHeader}>
                        {album.cover_url
                          ? <img src={album.cover_url} alt={album.title} style={s.albumCover} />
                          : <div style={{ ...s.albumCover, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px' }}>🎵</div>
                        }
                        <div style={{ flex: 1 }}>
                          {editingAlbumId === album.id ? (
                            <div style={s.editCard}>
                              <div style={{ fontSize: '11px', fontWeight: '600', color: 'var(--accent-primary)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Editing Album</div>
                              <label style={s.label}>Title</label>
                              <input style={s.input} value={editAlbum.title ?? album.title} onChange={e => setEditAlbum(p => ({ ...p, title: e.target.value }))} />
                              <label style={s.label}>Description</label>
                              <textarea style={s.textarea} value={editAlbum.description ?? album.description ?? ''} onChange={e => setEditAlbum(p => ({ ...p, description: e.target.value }))} />
                              <div style={{ height: '1px', background: 'var(--border)', margin: '14px 0 4px' }} />
                              <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '8px' }}>Settings</div>
                              <div style={s.fieldRow}>
                                <div>
                                  <label style={s.label}>Price ($)</label>
                                  <input style={s.input} type="number" step="0.01" value={editAlbum.price ?? album.price ?? ''} onChange={e => setEditAlbum(p => ({ ...p, price: e.target.value as any }))} />
                                </div>
                                <div>
                                  <label style={s.label}>Status</label>
                                  <select style={s.select} value={editAlbum.status ?? album.status ?? 'draft'} onChange={e => setEditAlbum(p => ({ ...p, status: e.target.value }))}>
                                    <option value="draft">Draft</option>
                                    <option value="private">Private</option>
                                    {isAdmin && <option value="published">Published</option>}
                                  </select>
                                </div>
                              </div>
<div style={{ height: '1px', background: 'var(--border)', margin: '14px 0 4px' }} />
                              <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '8px' }}>Artwork</div>
                              {/* Album Cover */}
                              <label style={s.label}>Album Cover <span style={{ fontWeight: '400', textTransform: 'none', letterSpacing: 0, color: 'var(--text-muted)' }}>— square, min 400×400px</span></label>
                              <input type="file" accept="image/*" style={s.fileInput} onChange={e => setAlbumCoverFile(e.target.files?.[0] || null)} />
                              {albumCoverFile && <div style={{ fontSize: '11px', color: 'var(--accent-primary)', marginTop: '4px' }}>✓ {albumCoverFile.name} — will upload on save</div>}
                              {album.cover_url && !albumCoverFile && <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Current cover set · <a href={album.cover_url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-primary)' }}>view</a></div>}

                              {/* Album Hero Image */}
                              <label style={s.label}>Hero Image <span style={{ fontWeight: '400', textTransform: 'none', letterSpacing: 0, color: 'var(--text-muted)' }}>— wide landscape, shown as album page background</span></label>
                              <input type="file" accept="image/*" style={s.fileInput} onChange={e => setAlbumHeroFile(e.target.files?.[0] || null)} />
                              {albumHeroFile && <div style={{ fontSize: '11px', color: 'var(--accent-primary)', marginTop: '4px' }}>✓ {albumHeroFile.name} — will upload on save</div>}
                              {album.hero_image_url && !albumHeroFile && editAlbum.hero_image_url !== null && <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Current hero set · <a href={album.hero_image_url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-primary)' }}>view</a> · <button onClick={() => setEditAlbum(p => ({ ...p, hero_image_url: null }))} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '11px', color: '#dc3c3c', padding: 0 }}>remove</button></div>}
                              {editAlbum.hero_image_url === null && !albumHeroFile && <div style={{ fontSize: '11px', color: '#dc3c3c', marginTop: '4px', fontStyle: 'italic' }}>Hero image will be removed on save</div>}
                              {!album.hero_image_url && !albumHeroFile && editAlbum.hero_image_url === undefined && <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', fontStyle: 'italic' }}>None set — album cover will be used as background</div>}

                              {/* Album Hero Video (optional — loops silently behind the album hero; overrides the hero image) */}
                              <label style={s.label}>Hero Video <span style={{ fontWeight: '400', textTransform: 'none', letterSpacing: 0, color: 'var(--text-muted)' }}>— optional, 16:9; loops silently behind the hero and overrides the image</span></label>
                              <input type="file" accept="video/*" style={s.fileInput} onChange={e => setAlbumHeroVideoFile(e.target.files?.[0] || null)} />
                              {albumHeroVideoFile && <div style={{ fontSize: '11px', color: 'var(--accent-primary)', marginTop: '4px' }}>✓ {albumHeroVideoFile.name} — will upload on save</div>}
                              {album.hero_video_url && !albumHeroVideoFile && editAlbum.hero_video_url !== null && <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Current video set · <a href={album.hero_video_url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-primary)' }}>view</a> · <button onClick={() => setEditAlbum(p => ({ ...p, hero_video_url: null }))} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '11px', color: '#dc3c3c', padding: 0 }}>remove</button></div>}
                              {editAlbum.hero_video_url === null && !albumHeroVideoFile && <div style={{ fontSize: '11px', color: '#dc3c3c', marginTop: '4px', fontStyle: 'italic' }}>Hero video will be removed on save</div>}

                              <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                                <button style={s.btnSm} onClick={() => handleSaveAlbum(album.id)} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
                                <button style={s.btnSmSecondary} onClick={() => { setEditingAlbumId(null); setEditAlbum({}); setAlbumCoverFile(null); setAlbumHeroFile(null); setAlbumHeroVideoFile(null) }}>Cancel</button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={s.albumTitle}>{album.id === SINGLES_ID ? '🎵 Singles' : album.title}</div>
                                {album.id !== SINGLES_ID && <a href={`/album/${album.id}`} target="_blank" rel="noreferrer" style={{ fontSize: '11px', color: 'var(--accent-primary)', textDecoration: 'none' }}>view →</a>}
                              </div>
                              {album.id === SINGLES_ID ? (
                                <div style={s.albumMeta}>{album.tracks?.length || 0} standalone {album.tracks?.length === 1 ? 'single' : 'singles'} · not part of an album</div>
                              ) : (
                                <div style={s.albumMeta}>
                                  {album.album_type} · {album.tracks?.length || 0} tracks · {album.price ? `$${album.price}` : 'no price'}
                                  &nbsp;&nbsp;
                                  <span style={s.statusBadge(album.status || 'draft')} title="Click to cycle status" onClick={() => toggleAlbumStatus(album)}>
                                    {album.status || 'draft'}
                                  </span>
                                  {album.hero_image_url && <span style={{ marginLeft: '8px', fontSize: '11px', color: 'var(--accent-primary)' }}>🖼 hero</span>}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {editingAlbumId !== album.id && album.id !== SINGLES_ID && (
                        <div style={s.albumActions}>
                          <button style={s.btnSmSecondary} onClick={() => { setEditingAlbumId(album.id); setEditAlbum({}) }}>Edit album</button>
                          <button style={s.btnSm} onClick={() => toggleAlbumStatus(album)}>{statusNext(album.status || 'draft')}</button>
                          <button style={s.btnSmSecondary} onClick={() => router.push(`${uploadPath}?mode=track&artist=${artist?.id || adminViewArtistId}`)}>+ Add track</button>
                          <button style={s.btnSmDanger} onClick={() => setConfirmDelete({ type: 'album', id: album.id, name: album.title })}>Delete album</button>
                        </div>
                      )}

                      {album.tracks && album.tracks.length > 0 && (
                        <div style={{ marginTop: '12px' }}>
                          {album.tracks.map(track => (
                            <div key={track.id}>
                              {editingTrackId === track.id ? (
                                <div style={{ ...s.editCard, marginTop: '4px' }}>
                                  <div style={{ fontSize: '11px', fontWeight: '600', color: 'var(--accent-primary)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Editing: {track.title}</div>
                                  <div style={s.fieldRow}>
                                    <div>
                                      <label style={s.label}>Title</label>
                                      <input style={s.input} value={editTrack.title ?? track.title} onChange={e => setEditTrack(p => ({ ...p, title: e.target.value }))} />
                                    </div>
                                    <div>
                                      <label style={s.label}>Track #</label>
                                      <input style={s.input} type="number" value={editTrack.track_number ?? track.track_number ?? ''} onChange={e => setEditTrack(p => ({ ...p, track_number: e.target.value as any }))} />
                                    </div>
                                  </div>
                                  <div style={s.fieldRow}>
                                    <div>
                                      <label style={s.label}>Status</label>
                                      <select style={s.select} value={editTrack.status ?? track.status ?? 'draft'} onChange={e => setEditTrack(p => ({ ...p, status: e.target.value }))}>
                                        <option value="draft">Draft</option>
                                        <option value="private">Private</option>
                                        {isAdmin && <option value="published">Published</option>}
                                      </select>
                                    </div>
                                    <div>
                                      <label style={s.label}>Price ($)</label>
                                      <input style={s.input} type="number" step="0.01" value={editTrack.price ?? track.price ?? ''} onChange={e => setEditTrack(p => ({ ...p, price: e.target.value as any }))} />
                                    </div>
                                  </div>
                                  <div style={{ height: '1px', background: 'var(--border)', margin: '14px 0 4px' }} />
                                  <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '8px' }}>Content</div>
                                  {(() => { const tv = (editTrack.tagline ?? track.tagline ?? '') as string; return (
                                    <>
                                      <label style={s.label}>Tagline <span style={{ fontWeight: '400', textTransform: 'none', letterSpacing: 0, color: tv.length > 120 ? '#dc3c3c' : 'var(--text-muted)' }}>— one line shown in listings & the player, optional · {tv.length}/120</span></label>
                                      <input style={s.input} maxLength={120} value={tv} placeholder="e.g. Written the night my daughter was born" onChange={e => setEditTrack(p => ({ ...p, tagline: e.target.value.slice(0, 120) }))} />
                                    </>
                                  ) })()}
                                  <label style={{ ...s.label, marginTop: '12px' }}>Lyrics / Description</label>
                                  <textarea style={s.textarea} value={editTrack.text_content ?? track.text_content ?? ''} onChange={e => setEditTrack(p => ({ ...p, text_content: e.target.value }))} />

                                  <div style={{ display: 'flex', gap: '16px', marginTop: '10px', flexWrap: 'wrap' as const }}>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                      <input type="checkbox" checked={!!(editTrack.cover_welcome ?? track.cover_welcome)} onChange={e => setEditTrack(p => ({ ...p, cover_welcome: e.target.checked }))} />
                                      🎤 Covers welcome
                                    </label>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                      <input type="checkbox" checked={!!(editTrack.music_video_welcome ?? track.music_video_welcome)} onChange={e => setEditTrack(p => ({ ...p, music_video_welcome: e.target.checked }))} />
                                      🎬 Videos welcome
                                    </label>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                      <input type="checkbox" checked={!!(editTrack.explicit ?? track.explicit)} onChange={e => setEditTrack(p => ({ ...p, explicit: e.target.checked }))} />
                                      🅴 Explicit
                                    </label>
                                  </div>
<div style={{ height: '1px', background: 'var(--border)', margin: '14px 0 4px' }} />
                                  <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '8px' }}>Media</div>
                                  <label style={s.label}>Track Image <span style={{ fontWeight: '400', textTransform: 'none', letterSpacing: 0, color: 'var(--text-muted)' }}>— square, min 400×400px</span></label>
                                  <input type="file" accept="image/*" style={s.fileInput} onChange={e => setTrackImageFile(e.target.files?.[0] || null)} />
                                  {trackImageFile && <div style={{ fontSize: '11px', color: 'var(--accent-primary)', marginTop: '4px' }}>✓ {trackImageFile.name} — will upload on save</div>}
                                  {track.track_image_url && !trackImageFile && <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Current image set · <a href={track.track_image_url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-primary)' }}>view</a></div>}

                                  <label style={s.label}>Canvas <span style={{ fontWeight: '400', textTransform: 'none', letterSpacing: 0, color: 'var(--text-muted)' }}>— optional: a short square clip (4–8s) that loops silently behind the artwork. Keep it calm & seamless — slow motion, no text, no flashing.</span></label>
                                  <input type="file" accept="video/*,image/gif" style={s.fileInput} onChange={e => setTrackCanvasFile(e.target.files?.[0] || null)} />
                                  {trackCanvasFile && <div style={{ fontSize: '11px', color: 'var(--accent-primary)', marginTop: '4px' }}>✓ {trackCanvasFile.name} — will upload on save</div>}
                                  {track.track_canvas_url && !trackCanvasFile && <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Canvas set · <a href={track.track_canvas_url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-primary)' }}>view</a> · <button onClick={() => setEditTrack(p => ({ ...p, track_canvas_url: null }))} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '11px', color: '#dc3c3c', padding: 0 }}>remove</button></div>}

                                  <label style={s.label}>Song Story <span style={{ fontWeight: '400', textTransform: 'none', letterSpacing: 0, color: 'var(--text-muted)' }}>— tell the story behind this track with a video up to :30, any ratio</span></label>
                                  <input type="file" accept="video/*" style={s.fileInput} onChange={e => setTrackSongStoryFile(e.target.files?.[0] || null)} />
                                  {trackSongStoryFile && <div style={{ fontSize: '11px', color: 'var(--accent-primary)', marginTop: '4px' }}>✓ {trackSongStoryFile.name} — will upload on save</div>}

                                  <label style={s.label}>Music Video <span style={{ fontWeight: '400', textTransform: 'none', letterSpacing: 0, color: 'var(--text-muted)' }}>— official music video</span></label>
                                  <input type="file" accept="video/*" style={s.fileInput} onChange={e => setTrackVideoFile(e.target.files?.[0] || null)} />
                                  {trackVideoFile && <div style={{ fontSize: '11px', color: 'var(--accent-primary)', marginTop: '4px' }}>✓ {trackVideoFile.name} — will upload on save</div>}
<div style={{ height: '1px', background: 'var(--border)', margin: '14px 0 4px' }} />
                                  <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--text-muted)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '8px' }}>Playlist Tags</div>
                                  {renderTagSection(
                                    'Mood Tags',
                                    ['workout','victory','romance','focus','sleep','spiritual','party','chill','motivation','reflection'],
                                    (editTrack.mood_tags ?? track.mood_tags ?? []) as string[],
                                    3, 'var(--accent-primary)',
                                    tag => {
                                      const current = (editTrack.mood_tags ?? track.mood_tags ?? []) as string[]
                                      setEditTrack(p => ({ ...p, mood_tags: current.includes(tag) ? current.filter(t => t !== tag) : [...current, tag] }))
                                    }
                                  )}

                                  {renderTagSection(
                                    'Escape Coach Categories',
                                    ['gym','victory','romance','workplace','sleep','spiritual','party','road','mental-health','housekeeping'],
                                    (editTrack.coach_categories ?? track.coach_categories ?? []) as string[],
                                    2, 'var(--accent-secondary)',
                                    cat => {
                                      const current = (editTrack.coach_categories ?? track.coach_categories ?? []) as string[]
                                      setEditTrack(p => ({ ...p, coach_categories: current.includes(cat) ? current.filter(c => c !== cat) : [...current, cat] }))
                                    }
                                  )}

                                  <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
                                    <button style={s.btnSm} onClick={() => handleSaveTrack(track.id)} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
                                    <button style={s.btnSmSecondary} onClick={() => { setEditingTrackId(null); setEditTrack({}); resetTrackFiles() }}>Cancel</button>
                                  </div>
                                </div>
                              ) : (
                                <div style={s.trackRow}>
                                  <div style={s.trackLeft}>
                                    <button style={s.playBtn(currentTrack?.id === track.id && isPlaying)} onClick={() => {
                                      if (!track.cloudinary_url) return
                                      if (currentTrack?.id === track.id) togglePlay()
                                      else playTrack(track)
                                    }} title={track.cloudinary_url ? 'Play' : 'No audio file'}>
                                      {currentTrack?.id === track.id && isPlaying ? '⏸' : '▶'}
                                    </button>
                                    {track.track_image_url
                                      ? <img src={track.track_image_url} alt={track.title} style={s.trackThumb} />
                                      : <div style={{ ...s.trackThumb, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px' }}>🎵</div>
                                    }
                                    <div style={{ minWidth: 0 }}>
                                      <div style={s.trackTitle}>{track.track_number ? `${track.track_number}. ` : ''}{track.title}</div>
                                      <div style={s.trackMeta}>
                                        {track.track_type} · {track.duration || '—'} · {originEmoji(track.content_origin)}
                                        {track.cover_welcome && ' · 🎤'}
                                        {track.music_video_welcome && ' · 🎬'}
                                        {track.explicit && ' · 🅴'}
                                        {track.mood_tags?.length ? ` · 🏷 ${track.mood_tags.slice(0,2).join(', ')}` : ''}
                                        {track.track_image_url ? ' · 🖼' : ''}
                                      </div>
                                    </div>
                                  </div>
                                  <div style={s.trackActions}>
                                    <span style={s.statusBadge(track.status || 'draft')} title="Click to cycle status" onClick={() => toggleTrackStatus(track)}>
                                      {track.status || 'draft'}
                                    </span>
                                    <button style={s.btnSmSecondary} onClick={() => copyPrivateLink(track.id)} title="Copy private preview link">
                                      {copiedId === track.id ? '✓ Copied' : '🔗'}
                                    </button>
                                    <button style={s.btnSmSecondary} onClick={() => { setEditingTrackId(track.id); setEditTrack({}); resetTrackFiles() }}>Edit</button>
                                    {album.id !== SINGLES_ID && (
                                      <button style={s.btnSmSecondary} title="Remove from this album — keeps it as a standalone single" onClick={() => removeFromAlbum(track)}>↗ Make single</button>
                                    )}
                                    {album.id === SINGLES_ID && realAlbums.length > 0 && (
                                      <select value="" title="Add this single to an album" onChange={e => { if (e.target.value) addToAlbum(track, e.target.value) }}
                                        style={{ ...s.btnSmSecondary, cursor: 'pointer', maxWidth: '150px' }}>
                                        <option value="">+ Add to album…</option>
                                        {realAlbums.map(al => <option key={al.id} value={al.id}>{al.title}</option>)}
                                      </select>
                                    )}
                                    <button style={s.btnSmDanger} onClick={() => setConfirmDelete({ type: 'track', id: track.id, name: track.title, albumId: album.id })}>×</button>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {contentTab === 'books' && (
              <div style={s.comingSoon}>
                <div style={{ fontSize: '32px', marginBottom: '12px' }}>📚</div>
                <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '16px', color: 'var(--text-primary)', marginBottom: '8px' }}>Books coming soon</div>
                <div>Upload books, audiobooks, and written works — PDF, audio, or both.</div>
              </div>
            )}

            {contentTab === 'films' && (
              <div style={s.comingSoon}>
                <div style={{ fontSize: '32px', marginBottom: '12px' }}>🎬</div>
                <div style={{ fontFamily: 'Playfair Display, serif', fontSize: '16px', color: 'var(--text-primary)', marginBottom: '8px' }}>Films coming soon</div>
                <div>Upload films, short films, documentaries, and trailers.</div>
              </div>
            )}

            {contentTab === 'stories' && artist && (
              <StoriesTab artistId={artist.id} isAdmin={isAdmin} />
            )}
          </>
        )}
      </div>
    </div>
  )
}
