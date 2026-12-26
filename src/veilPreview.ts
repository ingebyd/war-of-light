import type { army } from './army'
import type { Match } from './match'
import type { strikes } from './strike'

export function veilPreview(
  models: Awaited<ReturnType<typeof army>>,
  pulse: ReturnType<typeof strikes>,
  match: Match,
) {
  const source = models.source('human')
  let pause = 2
  return (dt: number) => {
    const active = pulse.update(dt)
    if (active || !match.last || (pause -= dt) > 0) return active
    pulse.start(match.last.shot, source, 'veil')
    pause = 5.5
    return true
  }
}
