'use client'

// Small per-item AI-disclosure badge. Maps a track/album/story/artist's
// content_origin to Les's gold mark artwork (public/disclosure/badges/*.png).
// Renders nothing for an unknown/empty origin.

type OriginMarkProps = {
  origin?: string | null
  size?: number
  className?: string
  style?: React.CSSProperties
}

const MARKS: Record<string, { src: string; label: string }> = {
  '100% human': { src: '/disclosure/badges/human.png', label: 'Human' },
  'human+ai': { src: '/disclosure/badges/ai-assisted.png', label: 'AI-Assisted' },
  'ai generated': { src: '/disclosure/badges/ai-generated.png', label: 'AI-Generated' },
}

// Friendly display label for a raw content_origin value, e.g. 'human+ai' -> 'AI-Assisted'.
export function originLabel(origin?: string | null): string {
  return (origin && MARKS[origin]?.label) || ''
}

export default function OriginMark({ origin, size = 20, className, style }: OriginMarkProps) {
  const mark = origin ? MARKS[origin] : null
  if (!mark) return null
  return (
    <img
      src={mark.src}
      alt={mark.label}
      title={mark.label}
      width={size}
      height={size}
      className={className}
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        objectFit: 'contain',
        verticalAlign: 'middle',
        flexShrink: 0,
        ...style,
      }}
    />
  )
}
