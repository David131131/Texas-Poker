interface PlayingCardProps {
  label?: string
  hidden?: boolean
  size?: 'sm' | 'md' | 'lg'
  index?: number
  dim?: boolean
}

export function PlayingCard({ label, hidden, size = 'md', index = 0 }: PlayingCardProps) {
  const delay = `${index * 70}ms`

  if (hidden || !label) {
    return <div className={`pcard back ${size}`} style={{ animationDelay: delay }} />
  }

  const suit = label.slice(-1)
  const rank = label.slice(0, -1)
  const red = suit === '♥' || suit === '♦'

  return (
    <div className={`pcard ${size} ${red ? 'red' : 'black'}`} style={{ animationDelay: delay }}>
      <span className="pcard-rank">{rank}</span>
      <span className="pcard-suit">{suit}</span>
      <span className="pcard-rank mirrored">{rank}</span>
    </div>
  )
}
