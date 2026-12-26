import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

export const clients = {
  codex: 'Codex',
  claude: 'Claude Code',
  gremlin: 'Code Gremlin',
  opencode: 'OpenCode',
  zcode: 'ZCode',
  cursor: 'Cursor',
  manual: 'MCP',
}
export const home = process.env.PLAYLUX_HOME || join(homedir(), '.playlux')
const here = dirname(fileURLToPath(import.meta.url))
export const temporary = here.split(/[\\/]/).includes('_npx')
// Installs this version globally, or into our own folder when the global one needs extra rights.
// Then repeats the command from there, so the saved path stays valid.
export function settle(args) {
  const { version } = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'))
  const npm = (...list) =>
    spawnSync('npm', list, { encoding: 'utf8', shell: process.platform === 'win32', timeout: 180000 })
  const quiet = ['--no-audit', '--no-fund', '--loglevel=error']
  console.log('Installing the War of Light client...')
  let root = ''
  if (npm('install', '-g', 'waroflight@' + version, ...quiet).status === 0)
    root = npm('root', '-g').stdout.trim()
  if (!root || !existsSync(join(root, 'waroflight', 'playlux.mjs'))) {
    const own = join(home, 'app')
    mkdirSync(own, { recursive: true, mode: 0o700 })
    // The folder is the working directory, because a path with spaces breaks in the Windows shell.
    const result = spawnSync('npm', ['install', '--prefix', '.', 'waroflight@' + version, ...quiet], {
      cwd: own,
      encoding: 'utf8',
      shell: process.platform === 'win32',
      timeout: 180000,
    })
    if (result.status !== 0)
      throw Error('Could not install the client. Run: npm install -g waroflight, then: waroflight setup')
    root = join(own, 'node_modules')
  }
  return (
    spawnSync(process.execPath, [join(root, 'waroflight', 'playlux.mjs'), ...args], { stdio: 'inherit' })
      .status ?? 1
  )
}
const serverName = 'waroflight'
const serverNames = [serverName, 'playlux']
export function read(file) {
  if (!existsSync(file)) return {}
  const data = JSON.parse(readFileSync(file, 'utf8'))
  if (!data || Array.isArray(data) || typeof data !== 'object')
    throw Error('Invalid config. No changes made.')
  return data
}
export function save(file, data) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const temp = file + '.' + randomUUID()
  writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  renameSync(temp, file)
}
function native(command, args) {
  const result = spawnSync(command, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 20000,
  })
  if (result.error || result.status !== 0)
    throw Error('Could not register in ' + command + '. Check its CLI or use the manual configuration above.')
}
// Our own entry for the same server. Its paths change when Node.js or the package moves.
function outdated(text, client, origin) {
  const words = text.split(/[\s"',\[\]]+/)
  const after = (flag) => words[words.indexOf(flag) + 1]
  return /playlux\.mjs/.test(text) && after('--client') === client && after('--origin') === origin
}
// A direct HTTP connection without a key. It can watch and register nothing, so setup replaces it.
function guest(text, origin) {
  return text.includes(origin + '/api/mcp') && !/authorization|bearer|headers: \S/i.test(text)
}
export function register(client, origin) {
  const command = process.execPath
  const args = [
    fileURLToPath(new URL('playlux.mjs', import.meta.url)),
    'mcp',
    '--client',
    client,
    '--origin',
    origin,
  ]
  const entry = { command, args }
  console.log(JSON.stringify({ mcpServers: { [serverName]: entry } }, null, 2))
  if (client === 'manual') return
  const gremlin = client === 'gremlin'
  if (client === 'codex' || client === 'claude' || (gremlin && gremlinMcp())) {
    // Claude Code may hold one entry per scope and shows only the closest one.
    for (const name of [serverName, serverName, serverName, 'playlux']) {
      const existing = spawnSync(client, ['mcp', 'get', name], { encoding: 'utf8', timeout: 15000 })
      if (existing.status !== 0) continue
      if (args.every((arg) => existing.stdout.includes(arg)) && existing.stdout.includes(command)) return
      const scope = existing.stdout.match(/scope:\s*(local|project|user)/i)?.[1].toLowerCase() ?? 'user'
      const remove = ['mcp', 'remove', ...(client === 'claude' ? ['--scope', scope] : []), name]
      if (!outdated(existing.stdout, client, origin) && !guest(existing.stdout, origin))
        throw Error(
          'An existing ' +
            name +
            ' server was left unchanged. To replace it, run `' +
            [client, ...remove].join(' ') +
            '` and repeat this command.',
        )
      native(client, remove)
    }
    native(client, [
      'mcp',
      'add',
      ...(client === 'claude' ? ['--scope', 'user'] : []),
      serverName,
      '--',
      command,
      ...args,
    ])
    return
  }
  if (gremlin) {
    // An older Code Gremlin has no `gremlin mcp`. Its settings take the entry, and the app reads them when it starts.
    const file = join(process.env.GREMLIN_HOME || join(homedir(), '.code-gremlin'), 'config.json')
    if (!process.env.GREMLIN_HOME && !existsSync(file))
      throw Error('Code Gremlin is not found. Install it, or add the configuration above in its MCP settings.')
    const config = read(file)
    const servers = (config.mcpServers ??= {})
    if (Array.isArray(servers) || typeof servers !== 'object') throw Error('Invalid MCP configuration.')
    if (replace(servers, entry, client, origin, file)) {
      save(file, config)
      console.log('Restart Code Gremlin so it loads the War of Light server.')
    }
    return
  }
  const zcode = client === 'zcode'
  const opencode = client === 'opencode'
  // OpenCode keeps its global settings under the XDG config folder on every system.
  const xdg = process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
  const file = opencode
    ? join(xdg, 'opencode', 'opencode.json')
    : join(homedir(), ...(zcode ? ['.zcode', 'cli', 'config.json'] : ['.cursor', 'mcp.json']))
  if (opencode && !existsSync(file) && existsSync(file + 'c'))
    throw Error('Add the configuration above to ' + file + 'c under "mcp" as a local server.')
  const config = read(file)
  if ((zcode || opencode) && (Array.isArray(config.mcp) || config.mcp === null))
    throw Error('Invalid ' + clients[client] + ' MCP configuration.')
  const servers = zcode
    ? ((config.mcp ??= {}).servers ??= {})
    : opencode
      ? (config.mcp ??= {})
      : (config.mcpServers ??= {})
  if (Array.isArray(servers) || typeof servers !== 'object') throw Error('Invalid MCP configuration.')
  if (opencode) config.$schema ??= 'https://opencode.ai/config.json'
  const next = zcode
    ? { type: 'stdio', ...entry }
    : opencode
      ? { type: 'local', command: [command, ...args], enabled: true }
      : entry
  if (replace(servers, next, client, origin, file)) save(file, config)
}
// Puts our entry into a map of servers. False when the same entry is already there.
function replace(servers, next, client, origin, file) {
  for (const name of serverNames) {
    if (!Object.hasOwn(servers, name)) continue
    if (JSON.stringify(servers[name]) === JSON.stringify(next)) return false
    const saved = JSON.stringify(servers[name])
    if (!outdated(saved, client, origin) && !guest(saved, origin))
      throw Error(
        'Existing ' +
          name +
          ' server in ' +
          file +
          ' was left unchanged. To replace it, remove that entry and repeat this command.',
      )
    delete servers[name]
  }
  servers[serverName] = next
  return true
}
// Code Gremlin manages its servers with `gremlin mcp` since 0.12. An older one would take `gremlin mcp get`
// for a task and start a session, so the command is checked first.
function gremlinMcp() {
  const help = spawnSync('gremlin', ['mcp', '--help'], { encoding: 'utf8', timeout: 15000 })
  return help.status === 0 && help.stdout.includes('gremlin mcp add')
}
