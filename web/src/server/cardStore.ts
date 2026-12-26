import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { dataDir } from './accounts.ts'
import { watchToken } from '../battleCode.ts'

// Slack and link previews fetch a battle card long after the battle has left memory
// (it is kept for hours, and a restart drops it at once). Every card drawn is stored
// on disk, so the picture in an old message keeps loading.

const keepDays = 30
const version = /^(start|end-\d{1,3}-\d{1,3})$/

function cardFile(token: string, v: string) {
  const t = watchToken(token)
  if (!t || !version.test(v)) return
  return join(dataDir(), 'cards', `${t}-${v}.png`)
}

export async function savedCard(token: string, v: string) {
  const file = cardFile(token, v)
  return file ? readFile(file).catch(() => undefined) : undefined
}

// A result card never changes. A start card follows the battle until it ends.
export async function saveCard(token: string, v: string, bytes: Uint8Array, finished: boolean) {
  const file = cardFile(token, v)
  if (!file) return
  if (finished && v === 'start' && (await stat(file).catch(() => undefined))) return
  const dir = join(dataDir(), 'cards')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const temp = file + '.' + process.pid + '.tmp'
  await writeFile(temp, bytes, { mode: 0o600 })
  await rename(temp, file)
  await prune(dir)
}

let pruned = 0
async function prune(dir: string) {
  if (Date.now() - pruned < 3600000) return
  pruned = Date.now()
  const old = Date.now() - keepDays * 86400000
  for (const name of await readdir(dir)) {
    const path = join(dir, name)
    const info = await stat(path).catch(() => undefined)
    if (info && info.mtimeMs < old) await unlink(path).catch(() => {})
  }
}
