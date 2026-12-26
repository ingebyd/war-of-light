import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
const command = fileURLToPath(new URL('./playlux.mjs', import.meta.url))
test('setup is user-wide, repeatable and does not overwrite other servers', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'playlux-cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = join(dir, '.zcode', 'cli', 'config.json')
  mkdirSync(join(dir, '.zcode', 'cli'), { recursive: true })
  const original = { other: { type: 'stdio', command: 'unrelated' } }
  writeFileSync(config, JSON.stringify({ sample: 1, mcp: { servers: original } }))
  const run = (...args) =>
    spawnSync(process.execPath, [command, ...args], {
      cwd: dir,
      env: {
        ...process.env,
        HOME: dir,
        USERPROFILE: dir,
        PLAYLUX_HOME: join(dir, '.playlux'),
        LUX_ORIGIN: 'http://127.0.0.1:3000',
      },
      encoding: 'utf8',
    })
  for (const client of ['zcode', 'cursor', 'manual']) {
    for (let i = 0; i < 2; i++) assert.equal(run('setup', '--client', client).status, 0)
  }
  const before = readFileSync(config, 'utf8')
  const { sample, mcp } = JSON.parse(before)
  assert.equal(sample, 1)
  assert.deepEqual(mcp.servers.other, original.other)
  assert.equal(mcp.servers.waroflight.type, 'stdio')
  assert.deepEqual(mcp.servers.waroflight.args.slice(1), [
    'mcp',
    '--client',
    'zcode',
    '--origin',
    'http://127.0.0.1:3000',
  ])
  assert.doesNotMatch(before, /Bearer|lux_client_/)
  assert.equal(run('setup', '--client', 'zcode', '--origin', 'https://game.waroflight.com').status, 1)
  assert.equal(run('setup', '--client', 'zcode', '--origin', 'http://remote.example').status, 1)
  assert.equal(before, readFileSync(config, 'utf8'))
  const previous = before.replace('"waroflight":', '"playlux":')
  writeFileSync(config, previous)
  assert.equal(run('setup', '--client', 'zcode').status, 0)
  assert.equal(readFileSync(config, 'utf8'), previous)
})

test('setup adds a local OpenCode server next to the others', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'playlux-cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const config = join(dir, 'xdg', 'opencode', 'opencode.json')
  mkdirSync(dirname(config), { recursive: true })
  const other = { type: 'remote', url: 'https://example.com/mcp' }
  writeFileSync(config, JSON.stringify({ theme: 'dark', mcp: { other } }))
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, PLAYLUX_HOME: dir, XDG_CONFIG_HOME: join(dir, 'xdg') }
  delete env.LUX_ORIGIN
  const run = () =>
    spawnSync(process.execPath, [command, 'setup', '--client', 'opencode'], { cwd: dir, env, encoding: 'utf8' })
  for (let i = 0; i < 2; i++) assert.equal(run().status, 0)
  const saved = JSON.parse(readFileSync(config, 'utf8'))
  assert.equal(saved.theme, 'dark')
  assert.deepEqual(saved.mcp.other, other)
  const { type, command: line, enabled } = saved.mcp.waroflight
  assert.equal(type, 'local')
  assert.equal(enabled, true)
  assert.equal(line[0], process.execPath)
  assert.deepEqual(line.slice(2), ['mcp', '--client', 'opencode', '--origin', 'https://game.waroflight.com'])
  saved.mcp.waroflight.command[0] = '/old/node'
  writeFileSync(config, JSON.stringify(saved))
  assert.equal(run().status, 0)
  assert.equal(JSON.parse(readFileSync(config, 'utf8')).mcp.waroflight.command[0], process.execPath)
})

test('setup without an address targets the public site even after a local one', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'playlux-cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, PLAYLUX_HOME: dir }
  delete env.LUX_ORIGIN
  const run = (...args) =>
    spawnSync(process.execPath, [command, 'setup', '--client', 'manual', ...args], {
      cwd: dir,
      env,
      encoding: 'utf8',
    })
  assert.match(run('--origin', 'http://127.0.0.1:3000').stdout, /127\.0\.0\.1:3000/)
  assert.match(run().stdout, /https:\/\/game\.waroflight\.com/)
})

test('setup repairs its own entry after Node.js or the package moves', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'playlux-cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, PLAYLUX_HOME: dir }
  delete env.LUX_ORIGIN
  const file = join(dir, '.cursor', 'mcp.json')
  const run = () =>
    spawnSync(process.execPath, [command, 'setup', '--client', 'cursor'], { cwd: dir, env, encoding: 'utf8' })
  assert.equal(run().status, 0)
  const good = readFileSync(file, 'utf8')
  const moved = JSON.parse(good)
  moved.mcpServers.waroflight.command = '/old/node'
  writeFileSync(file, JSON.stringify(moved))
  assert.equal(run().status, 0)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), JSON.parse(good))
  moved.mcpServers.waroflight = { command: 'node', args: ['someone-else.mjs'] }
  writeFileSync(file, JSON.stringify(moved))
  assert.equal(run().status, 1)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), moved)
})

// Stand-ins for npm and the Claude Code CLI, so the tests never touch the real ones.
function sandbox(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'playlux-cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  for (const [name, body] of Object.entries(files))
    writeFileSync(join(bin, name), '#!/usr/bin/env node\n' + body, { mode: 0o755 })
  const env = {
    ...process.env,
    HOME: dir,
    USERPROFILE: dir,
    PLAYLUX_HOME: join(dir, 'home'),
    LOG: join(dir, 'log'),
  }
  env.PATH = bin + delimiter + dirname(process.execPath) + delimiter + env.PATH
  delete env.LUX_ORIGIN
  return { dir, env }
}
const posix = { skip: process.platform === 'win32' }
const log =
  "const fs = require('fs'), a = process.argv.slice(2); fs.appendFileSync(process.env.LOG, a.join(' ') + '\\n');"
test('setup replaces a guest connection in its own scope', posix, (t) => {
  const { dir, env } = sandbox(t, {
    claude:
      log +
      `
      const gone = fs.readFileSync(process.env.LOG, 'utf8').includes('mcp remove')
      if (a[1] === 'get') {
        if (gone || a[2] !== 'waroflight') process.exit(1)
        console.log('waroflight:\\n  Scope: Local config (private)\\n  Type: http\\n  URL: https://game.waroflight.com/api/mcp')
      }`,
  })
  const run = spawnSync(process.execPath, [command, 'setup', '--client', 'claude'], {
    cwd: dir,
    env,
    encoding: 'utf8',
  })
  assert.equal(run.status, 0, run.stderr)
  const calls = readFileSync(env.LOG, 'utf8')
  assert.match(calls, /mcp remove --scope local waroflight/)
  assert.match(calls, /mcp add --scope user waroflight -- /)
})
test(
  'setup through npx installs the client for good, even without rights to the global folder',
  posix,
  (t) => {
    const source = dirname(command)
    for (const denied of [false, true]) {
      const { dir, env } = sandbox(t, {
        npm:
          log +
          `
        const path = require('path'), global = path.join(process.env.HOME, 'global')
        if (a[0] === 'root') return console.log(global)
        if (a.includes('-g') && process.env.DENIED) process.exit(243)
        const to = path.join(a.includes('-g') ? global : path.join(process.cwd(), 'node_modules'), 'waroflight')
        fs.cpSync(process.env.SOURCE, to, { recursive: true })`,
      })
      Object.assign(env, { SOURCE: source }, denied && { DENIED: '1' })
      const cached = join(dir, '_npx', 'x', 'node_modules', 'waroflight')
      cpSync(source, cached, { recursive: true })
      const run = spawnSync(process.execPath, [join(cached, 'playlux.mjs'), 'setup', '--client', 'cursor'], {
        cwd: dir,
        env,
        encoding: 'utf8',
      })
      assert.equal(run.status, 0, run.stderr)
      const [file] = JSON.parse(readFileSync(join(dir, '.cursor', 'mcp.json'), 'utf8')).mcpServers.waroflight
        .args
      assert.ok(existsSync(file))
      assert.ok(!file.includes('_npx'))
      assert.ok(file.includes(denied ? join('home', 'app') : 'global'))
      // The same holds for auth. It stops before the network, because it asks for a client first.
      writeFileSync(env.LOG, '')
      const auth = spawnSync(process.execPath, [join(cached, 'playlux.mjs'), 'auth'], {
        cwd: dir,
        env,
        encoding: 'utf8',
      })
      assert.match(readFileSync(env.LOG, 'utf8'), /install .*waroflight@/)
      assert.match(auth.stderr, /--client codex\|claude/)
    }
  },
)
test('setup adds Code Gremlin through gremlin mcp, and asks first whether the command exists', posix, (t) => {
  const { dir, env } = sandbox(t, {
    gremlin:
      log +
      `
      if (a[1] === '--help') console.log('Usage:\\n  gremlin mcp add [--env KEY=VALUE]... <name> -- <command> [args...]')
      if (a[1] === 'get') process.exit(1)`,
  })
  const run = spawnSync(process.execPath, [command, 'setup', '--client', 'gremlin'], { cwd: dir, env, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  const calls = readFileSync(env.LOG, 'utf8').split('\n')
  assert.equal(calls[0], 'mcp --help')
  assert.match(calls.at(-2), /^mcp add waroflight -- \S+ \S+playlux\.mjs mcp --client gremlin --origin https:\/\/game\.waroflight\.com$/)
  assert.ok(!existsSync(join(dir, '.code-gremlin', 'config.json')))
})
test('setup writes the settings of an older Code Gremlin without gremlin mcp and never starts a session', posix, (t) => {
  // An older gremlin prints its general help for `mcp --help` and would take `mcp get waroflight` for a task.
  const { dir, env } = sandbox(t, {
    gremlin: log + "if (a[1] === '--help') console.log('Usage:\\n  gremlin --mcp-login <server>')",
  })
  const file = join(dir, '.code-gremlin', 'config.json')
  mkdirSync(dirname(file), { recursive: true })
  const other = { type: 'http', url: 'https://example.com/mcp' }
  writeFileSync(file, JSON.stringify({ connections: [{ id: 'local' }], mcpServers: { other } }))
  const run = () => spawnSync(process.execPath, [command, 'setup', '--client', 'gremlin'], { cwd: dir, env, encoding: 'utf8' })
  const first = run()
  assert.equal(first.status, 0, first.stderr)
  assert.match(first.stdout, /Restart Code Gremlin/)
  assert.doesNotMatch(readFileSync(env.LOG, 'utf8'), /get|add/)
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  assert.deepEqual(saved.connections, [{ id: 'local' }])
  assert.deepEqual(saved.mcpServers.other, other)
  assert.equal(saved.mcpServers.waroflight.command, process.execPath)
  assert.deepEqual(saved.mcpServers.waroflight.args.slice(1), ['mcp', '--client', 'gremlin', '--origin', 'https://game.waroflight.com'])
  const again = run()
  assert.equal(again.status, 0, again.stderr)
  assert.doesNotMatch(again.stdout, /Restart/)
  // Without Code Gremlin there is nothing to change.
  rmSync(join(dir, '.code-gremlin'), { recursive: true })
  const missing = run()
  assert.notEqual(missing.status, 0)
  assert.match(missing.stderr, /Code Gremlin is not found/)
})
