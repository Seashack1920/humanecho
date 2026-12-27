import { supabase } from '@/lib/supabase'

// Ask the server to reconcile a track's Cloudinary delivery type to its access
// level (protected => authenticated, free => public). Call after uploading or
// saving a track's audio. Best-effort: returns a result but never throws, so a
// reconcile hiccup can't break the save. Check `ok` to warn the user.
export async function syncTrackAccess(trackId: string): Promise<{
  ok: boolean; access?: 'public' | 'protected'; action?: string; error?: string
}> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) return { ok: false, error: 'not signed in' }
    const res = await fetch('/api/tracks/sync-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ trackId }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: body?.error || `HTTP ${res.status}` }
    return { ok: true, access: body.access, action: body.action }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}
