type Props = {
  count: number
  /** What the number counts, read out by screen readers. */
  label: string
  tone: 'chat' | 'waiting' | 'hand'
  className?: string
}

export default function RoomCountBadge({ count, label, tone, className = '' }: Props) {
  if (count <= 0) return null
  return (
    <span className={`room-count-badge is-${tone} ${className}`.trim()}>
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="room-sr-only"> {label}: {count}</span>
    </span>
  )
}
