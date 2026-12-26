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
