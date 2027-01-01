import '@fontsource/cormorant-sc/cyrillic-700.css'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ArmyRaces } from '../../../src/armyRaces'
import type { Losses } from '../../../src/fallen'
import type { Side } from '../../../src/match'
import { clearOfLog, type LogPlace, type PlatePlace } from '../layout'
import styles from './Casualties.module.css'

// A narrow plate at each player's edge of the board with the pieces that side has lost.
// It appears with the first loss and grows upwards. A narrow view has no room for it:
// the scoreboard counts the losses there.
export function Casualties({
  losses,
  races,
  medals,
  seat,
  log,
}: {
  losses: Losses
  races: ArmyRaces
  // Ability medallions hold the top corners.
  medals: boolean
  // The viewer's own side. The help button hangs at its top.
  seat?: Side
  log?: LogPlace
}) {
  return (
    <div className={styles.area + ' toss-palette'} data-left-race={races.human} data-right-race={races.orc}>
      {(['human', 'orc'] as const).map(
        (side) =>
          losses[side].length > 0 && (
            <Plate key={side} side={side} lost={losses[side]} medals={medals} own={seat === side} log={log} />
          ),
      )}
    </div>
  )
}

function Plate({
  side,
  lost,
  medals,
  own,
  log,
}: {
  side: Side
  lost: Losses[Side]
  medals: boolean
  own: boolean
  log?: LogPlace
}) {
  const t = useTranslations()
  const plate = useRef<HTMLElement>(null)
  const [place, setPlace] = useState<PlatePlace>({ inset: 16, bottom: 16 })
  useLayoutEffect(() => {
    const box = plate.current!
    const area = box.parentElement!
    function settle() {
      const next = clearOfLog(
        area.getBoundingClientRect(),
        { width: box.offsetWidth, height: box.offsetHeight },
        side,
        { inset: medals ? 88 : 16, top: own ? 64 : 24 },
        log,
      )
      const same = (now: PlatePlace) =>
        now.inset === next.inset && now.bottom === next.bottom && now.top === next.top && now.room === next.room
      setPlace((now) => (same(now) ? now : next))
    }
    settle()
    const observer = new ResizeObserver(settle)
    observer.observe(area)
    observer.observe(box)
    return () => observer.disconnect()
  }, [side, medals, own, log])
  // The log grows only as far as the panel above it.
  const { room } = place
  useLayoutEffect(() => {
    if (!room) return
    const page = document.documentElement.style
    page.setProperty('--log-room', room + 'px')
    return () => void page.removeProperty('--log-room')
  }, [room])
  return (
    <section
      ref={plate}
      aria-label={t(`Casualties.${side}`)}
      className={styles.plate + ' ' + styles[side]}
      style={{ [side === 'human' ? 'left' : 'right']: place.inset, bottom: place.bottom, top: place.top }}
    >
      <div className={styles.face}>
        <h3>{t('Casualties.title')}</h3>
        <ul>
          {lost.map(({ role, count, image }) => (
            <li key={role} aria-label={t(`Piece.${role}`) + ', ' + count}>
              {image && <img src={image} alt="" />}
              <b key={count} aria-hidden="true">
                ×{count}
              </b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
