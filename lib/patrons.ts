// Shared helpers for The Patron's Circle (reward-based patronage).
// Money is stored in integer minor units (cents); never do float math on dollars.

export const PATRON_GOLD = '#c19a4b'
export const PATRON_GOLD_SOFT = 'rgba(193,154,75,0.14)'

export function usd(cents?: number | null): string {
  if (cents == null || Number.isNaN(cents)) return ''
  const dollars = cents / 100
  return dollars.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

export function kindLabel(kind?: string | null): string {
  return kind === 'musical' ? 'Original stage musical'
    : kind === 'film' ? 'AI-assisted cinema'
    : 'Original work'
}

export function progressPct(raised?: number | null, goal?: number | null): number {
  if (!goal || goal <= 0) return 0
  return Math.min(100, Math.round(((raised || 0) / goal) * 100))
}

export const MILESTONE_STATE: Record<string, { label: string; dot: string }> = {
  completed: { label: 'Completed', dot: 'var(--accent-primary)' },
  active:    { label: 'In progress', dot: PATRON_GOLD },
  funded:    { label: 'Funded', dot: 'var(--accent-primary)' },
  upcoming:  { label: 'Upcoming', dot: 'var(--text-muted)' },
  cancelled: { label: 'On hold', dot: 'var(--text-muted)' },
}
