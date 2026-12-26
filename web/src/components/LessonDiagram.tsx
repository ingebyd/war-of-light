import { center, parse, trace, type Champion } from '../landing/champions'

export const spin = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 }
// Glyphs face north before they are turned.
export const glyphs: Record<string, React.ReactNode> = {
  g: <path d="M-5 5 0-6 5 5z" fill="#e4eef7" />,
  s: <path d="M-7-6.5h14v4h-14z" fill="#f0d9a8" />,
  c: <path d="m0-6 5 6-5 6-5-6z" fill="#fff0c4" />,
  m: (
    <>
      <path d="M-8-1.5H8v3H-8z" fill="#eef6ff" />
      <path d="M-6 1.5H6v2.5H-6z" fill="#5b6675" />
    </>
  ),
  p: (
    <>
      <path d="M-8-2.5H8v5H-8z" fill="#9ff0ff" />
      <path d="M-8-.6H8v1.2H-8z" fill="#27323f" />
    </>
  ),
}

export function LessonDiagram({ champion, board }: { champion: Champion; board: string }) {
  const foe = ['orc', 'dwarf', 'beast'].includes(champion.race) ? '#42b8ff' : '#ff8a3c'
  const pieces = parse(board)
  const shots = pieces
    .filter((piece) => piece.fires)
    .map((source) => ({ ...trace(pieces, source), color: source.own ? champion.color : foe }))
  return (
    <svg viewBox="0 0 92 92" aria-hidden="true">
      {Array.from({ length: 25 }, (_, i) => (
        <rect
          key={i}
          x={1 + (i % 5) * 18}
          y={1 + Math.floor(i / 5) * 18}
          width="17"
          height="17"
          fill="#27323f"
        />
      ))}
      {pieces.map(({ own, kind, x, y, face }) => (
        <g key={x + ',' + y} transform={`translate(${center(x)} ${center(y)})`}>
          <rect
            x="-8"
            y="-8"
            width="16"
            height="16"
            rx="1.5"
            fill={own ? champion.color : foe}
            opacity=".42"
          />
          <g transform={`rotate(${face ? spin[face] : 0})`}>{glyphs[kind]}</g>
        </g>
      ))}
      {shots.map(({ path, color }) => (
        <path key={path} className="beam" style={{ stroke: color }} pathLength="130" d={path} />
      ))}
      {shots.map(({ end, piece, path }) => {
        if (!piece) return null
        const at = `translate(${center(piece.x)} ${center(piece.y)})`
        return end === 'hit' ? (
          <path
            key={path}
            className="mark"
            transform={at}
            d="m0-11 3 7 8-3-5 6 5 7-8-2-3 7-3-7-8 2 5-7-5-6 8 3z"
            fill="#ffb13b"
          />
        ) : (
          <circle
            key={path}
            className="mark"
            transform={at}
            r="10"
            fill="none"
            style={{ stroke: '#f4f6fa', strokeWidth: 1.6 }}
          />
        )
      })}
    </svg>
  )
}
