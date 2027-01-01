// The board view and the battle log keep the place the viewer gave them in every later round and battle.
export type JournalMode = 'floating' | 'sidebar' | 'hidden'
export interface JournalLayout {
  mode: JournalMode
  // Where the log opens after it was hidden.
  docked: boolean
  pos: { x: number; y: number }
}
const journalKey = 'lux-journal'
const viewKey = 'lux-view'
const percent = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 100

export function parseJournal(saved: string | null): JournalLayout | undefined {
  try {
    const { mode, docked, pos } = JSON.parse(saved ?? 'null') ?? {}
    if (!['floating', 'sidebar', 'hidden'].includes(mode) || !percent(pos?.x) || !percent(pos?.y)) return
    return { mode, docked: docked === true, pos: { x: pos.x, y: pos.y } }
  } catch {
    return
  }
}
// Storage may be blocked or full. The layout then lasts until the page is left.
function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {}
}
export const loadJournal = () => parseJournal(read(journalKey))
export const saveJournal = (layout: JournalLayout) => write(journalKey, JSON.stringify(layout))
export const loadTop = () => read(viewKey) === 'top'
export const saveTop = (top: boolean) => write(viewKey, top ? 'top' : 'free')

// The floating battle log in page coordinates: its window, or the button it folds into.
export interface LogPlace {
  left: number
  top: number
  right: number
  bottom: number
  open: boolean
}
type Box = { left: number; top: number; width: number; height: number }
export interface PlatePlace {
  inset: number
  bottom?: number
  top?: number
  // How tall the log may grow under a panel that stands above it.
  room?: number
}
// The casualty panel stands in the bottom corner of its side and keeps clear of the log there.
// Over the folded log it stands just above the button. An open log grows with every move, so
// the panel moves beside it, or takes the top of the view and leaves the log the rest.
export function clearOfLog(
  area: Box,
  panel: { width: number; height: number },
  side: 'human' | 'orc',
  // The place at the top of this side, clear of the medallion and the help button.
  top: { inset: number; top: number },
  log?: LogPlace,
): PlatePlace {
  const edge = 16
  const gap = 12
  const home = { inset: edge, bottom: edge }
  if (!log) return home
  // Distances from the panel's own edge of the board view.
  const near = side === 'human' ? log.left - area.left : area.left + area.width - log.right
  const far = side === 'human' ? log.right - area.left : area.left + area.width - log.left
  if (near >= edge + panel.width + gap || far <= edge || log.top >= area.top + area.height) return home
  // An open log counts as standing at the bottom however short it still is. One that the viewer
  // dragged away leaves the corner free.
  const below = area.top + area.height - log.bottom
  if (below >= edge + panel.height + gap) return home
  if (log.open) {
    const beside = far + gap
    // At the home camera the board spans about 0.94 of the view's height.
    if (beside + panel.width <= area.width / 2 - area.height * 0.47) return { inset: beside, bottom: edge }
    const room = area.height - top.top - panel.height - gap - edge
    return below < 2 * edge && room >= 180 ? { ...top, room } : home
  }
  const above = area.top + area.height - log.top + gap
  return above + panel.height <= area.height - edge ? { inset: edge, bottom: above } : home
}
