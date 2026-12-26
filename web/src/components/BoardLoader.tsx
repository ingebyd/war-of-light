'use client'
import { useTranslations } from 'next-intl'
import styles from './BoardLoader.module.css'

// Order in which the 100 squares light up: both armies work in from their edges,
// blue from the left and orange from the right, and meet in the middle.
const cells = Array.from({ length: 100 }, (_, i) => {
  const x = i % 10,
    y = Math.floor(i / 10)
  const left = x < 5
  const depth = left ? x : 9 - x
  // A fixed scatter keeps the order irregular but the same on every visit.
  const jitter = ((i * 37) % 23) / 23
  return { x, y, left, order: depth * 10 + jitter * 6 + ((y * 7) % 10) * 0.35 }
})
const rank = new Map(
  [...cells]
    .sort((a, b) => a.order - b.order)
    .map((cell, i) => [cell.x + cell.y * 10, i] as const),
)

// Shown over the board while the 3D scene and the armies load.
export function BoardLoader({ progress, done }: { progress: number; done: boolean }) {
  const t = useTranslations('Arena')
  const lit = Math.round(Math.min(1, Math.max(0, progress)) * 100)
  const percent = Math.round(progress * 100)
  return (
    <div className={styles.loader} data-done={done || undefined} role="status" aria-live="polite">
      <div className={styles.scene}>
        <img src="/loader/forge.webp" alt="" fetchPriority="high" decoding="async" />
        <div className={styles.grid} aria-hidden="true">
          {cells.map(({ x, y, left }) => (
            <span
              key={x + y * 10}
              data-side={left ? 'human' : 'orc'}
              data-lit={rank.get(x + y * 10)! < lit || undefined}
            />
          ))}
          <i className={styles.beam} />
        </div>
      </div>
      <div className={styles.caption}>
        <p>{t('preparing')}</p>
        <div
          className={styles.bar}
          role="progressbar"
          aria-label={t('loading')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <span style={{ width: percent + '%' }} />
        </div>
        <small>{percent}%</small>
      </div>
    </div>
  )
}
