'use client'
import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
const PlayerContext = createContext(null)

// Resolve a playable audio URL through the signed-delivery route.
//  • public tracks  → the route returns the plain URL (porch/promo/$0 albums).
//  • protected      → the route returns a signed URL for a subscriber/owner/admin,
//                     else 401/403. We FAIL CLOSED on 401/403 (return null → no play).
//  • network/5xx    → fall back to the stored URL so a transient hiccup still plays
//                     (harmless once migrated: the old URL is dead, so it just won't).
async function resolvePlayableSrc(track) {
  if (!track?.id) return track?.cloudinary_url || null
  try {
    const { data: { session } } = await supabase.auth.getSession()
    // A track played from a shared playlist / specialty-album page carries a
    // `streamGrant` query string (e.g. "pl=<id>" or "radio=<slug>") that lets the
    // stream route authorize this specific track for an anonymous visitor.
    const grant = typeof track.streamGrant === 'string' && track.streamGrant ? `?${track.streamGrant}` : ''
    const res = await fetch(`/api/stream/${track.id}${grant}`, {
      headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
    })
    if (res.ok) {
      const j = await res.json().catch(() => null)
      if (j?.url) return j.url
    } else if (res.status === 401 || res.status === 403) {
      return null // not allowed — do not play
    }
  } catch { /* network error — fall through to resilience fallback */ }
  return track.cloudinary_url || null
}

export function PlayerProvider({ children }) {
  const [currentTrack, setCurrentTrack] = useState(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(0.8)
  const [isExpanded, setIsExpanded] = useState(false)
  const [queue, setQueueState] = useState([])
  const [queueIndex, setQueueIndex] = useState(-1)
  const audioRef = useRef(null)

  // Refs for stale-closure-safe queue access
  const queueRef      = useRef([])
  const queueIndexRef = useRef(-1)
  const playNextRef   = useRef(null)

  const playTrack = useCallback((track, trackQueue = null, startIndex = null) => {
    if (!audioRef.current) return
    const safeTrack = typeof track === 'string' ? JSON.parse(track) : track
    const safeQueue = trackQueue ? trackQueue.map(t => typeof t === 'string' ? JSON.parse(t) : t) : null
    track = safeTrack
    trackQueue = safeQueue
    const audio = audioRef.current

    // If same track — toggle play/pause
    if (currentTrack?.id === track.id && !trackQueue) {
      if (isPlaying) { audio.pause(); setIsPlaying(false) }
      else { audio.play(); setIsPlaying(true) }
      return
    }

    // Set queue if provided
    if (trackQueue) {
      setQueueState(trackQueue)
      const idx = startIndex !== null ? startIndex : trackQueue.findIndex(t => t.id === track.id)
      const resolvedIdx = idx >= 0 ? idx : 0
      setQueueIndex(resolvedIdx)
      queueRef.current = trackQueue
      queueIndexRef.current = resolvedIdx
    } else if (queue.length > 0) {
      const idx = queue.findIndex(t => t.id === track.id)
      if (idx >= 0) {
        setQueueIndex(idx)
        queueIndexRef.current = idx
      }
    }

    // If track is part of an album and no queue provided, fetch album tracklist.
    // Access gate backstop: never auto-build an album queue for a gated anonymous
    // visitor (subscribers mode, no he_member/he_beta cookie). They only reach the
    // player via a single porch-pick or promo song; an album queue would let the
    // ⏭ button — and auto-advance when the song ends — stream the album's other
    // (paid) tracks for free. Members/beta, and gate-off, get the normal queue.
    const gatedAnon =
      process.env.NEXT_PUBLIC_LAUNCH_MODE === 'subscribers' &&
      !(typeof document !== 'undefined' && /(?:^|;\s*)he_(member|beta)=1(?:;|$)/.test(document.cookie))
    if (track.album_id && !trackQueue && !gatedAnon) {
      supabase.from('tracks')
        .select('id, title, duration, cloudinary_url, track_image_url, content_origin, track_type, album_id, artist_id')
        .eq('album_id', track.album_id)
        .eq('status', 'published')
        .order('track_number')
        .then(({ data }) => {
          if (data && data.length > 1) {
            const idx = data.findIndex(t => t.id === track.id)
            const resolvedIdx = idx >= 0 ? idx : 0
            setQueueState(data)
            setQueueIndex(resolvedIdx)
            queueRef.current = data
            queueIndexRef.current = resolvedIdx
          }
        })
    }

    // Play the track — fetch artist name if missing
    const trackToPlay = typeof track === 'string' ? JSON.parse(track) : { ...track }
    if (trackToPlay.artist_id && !trackToPlay.artist_name) {
      const capturedTrack = { ...trackToPlay }
      supabase.from('artists').select('name').eq('id', capturedTrack.artist_id).single()
        .then(({ data }) => {
          if (data) setCurrentTrack(prev => prev?.id === capturedTrack.id ? { ...capturedTrack, artist_name: data.name } : prev)
        })
    }
    setCurrentTrack(trackToPlay)
    resolvePlayableSrc(track).then(url => {
      if (!url) { setIsPlaying(false); return }
      audio.src = url
      audio.play().catch(() => {})
      setIsPlaying(true)
    })
    setIsPlaying(true)
    setIsExpanded(true)
  }, [currentTrack, isPlaying, queue])

  // Set the full queue (called from album page)
  const setQueue = useCallback((tracks, startIndex = 0) => {
    setQueueState(tracks)
    setQueueIndex(startIndex)
    queueRef.current = tracks
    queueIndexRef.current = startIndex
  }, [])

  // Play next track in queue — uses refs to avoid stale closure
  const playNext = useCallback(() => {
    const currentQueue = queueRef.current
    const currentIndex = queueIndexRef.current
    if (currentQueue.length === 0) return
    const nextIndex = currentIndex + 1
    if (nextIndex < currentQueue.length) {
      const nextTrack = currentQueue[nextIndex]
      queueIndexRef.current = nextIndex
      setQueueIndex(nextIndex)
      setCurrentTrack(nextTrack)
      if (audioRef.current) {
        const audio = audioRef.current
        resolvePlayableSrc(nextTrack).then(url => {
          if (!url) { setIsPlaying(false); return }
          audio.src = url
          audio.play().catch(() => {})
          setIsPlaying(true)
        })
      }
    } else {
      setIsPlaying(false)
    }
  }, [])

  // Play previous track in queue
  const playPrev = useCallback(() => {
    const currentQueue = queueRef.current
    const currentIndex = queueIndexRef.current
    if (currentQueue.length === 0) return
    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0
      return
    }
    const prevIndex = currentIndex - 1
    if (prevIndex >= 0) {
      const prevTrack = currentQueue[prevIndex]
      queueIndexRef.current = prevIndex
      setQueueIndex(prevIndex)
      setCurrentTrack(prevTrack)
      if (audioRef.current) {
        const audio = audioRef.current
        resolvePlayableSrc(prevTrack).then(url => {
          if (!url) { setIsPlaying(false); return }
          audio.src = url
          audio.play().catch(() => {})
          setIsPlaying(true)
        })
      }
    }
  }, [])

  const togglePlay = useCallback(() => {
    const audio = audioRef.current
    if (!audio || !currentTrack) return
    if (isPlaying) { audio.pause(); setIsPlaying(false) }
    else { audio.play().catch(() => {}); setIsPlaying(true) }
  }, [currentTrack, isPlaying])

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
    }
    setIsPlaying(false)
    setCurrentTrack(null)
    setIsExpanded(false)
    setQueueState([])
    setQueueIndex(-1)
    queueRef.current = []
    queueIndexRef.current = -1
  }, [])

  const seek = useCallback((time) => {
    if (audioRef.current) {
      audioRef.current.currentTime = time
      setProgress(time)
    }
  }, [])

  const changeVolume = useCallback((vol) => {
    setVolume(vol)
    if (audioRef.current) audioRef.current.volume = vol
  }, [])

  const formatTime = (secs) => {
    if (!secs || isNaN(secs)) return '0:00'
    const m = Math.floor(secs / 60)
    const s = Math.floor(secs % 60)
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  // Keep playNextRef current
  playNextRef.current = playNext

  // Set up audio element and event listeners
  useEffect(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio()
      audioRef.current.volume = volume
    }
    const audio = audioRef.current
    const updateProgress = () => {
      setProgress(audio.currentTime)
      setDuration(audio.duration || 0)
    }
    const handleEnded = () => {
      if (playNextRef.current) playNextRef.current()
    }
    audio.addEventListener('timeupdate', updateProgress)
    audio.addEventListener('ended', handleEnded)
    audio.addEventListener('loadedmetadata', updateProgress)
    return () => {
      audio.removeEventListener('timeupdate', updateProgress)
      audio.removeEventListener('ended', handleEnded)
      audio.removeEventListener('loadedmetadata', updateProgress)
    }
  }, []) // Empty deps — runs once, uses refs for fresh values

  const hasNext = queueRef.current.length > 0 && queueIndexRef.current < queueRef.current.length - 1
  const hasPrev = queueRef.current.length > 0 && queueIndexRef.current > 0

  return (
    <PlayerContext.Provider value={{
      currentTrack,
      isPlaying,
      progress,
      duration,
      volume,
      isExpanded,
      queue,
      queueIndex,
      hasNext,
      hasPrev,
      setIsExpanded,
      playTrack,
      setQueue,
      playNext,
      playPrev,
      togglePlay,
      seek,
      changeVolume,
      formatTime,
      stop,
    }}>
      {children}
    </PlayerContext.Provider>
  )
}

export function usePlayer() {
  const context = useContext(PlayerContext)
  if (!context) throw new Error('usePlayer must be used within PlayerProvider')
  return context
}
