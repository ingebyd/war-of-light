import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { POST as device } from '../src/app/api/device/route.ts'
import { POST as mcp } from '../src/app/api/mcp/route.ts'
import { accounts } from '../src/server/accounts.ts'

// Opt-in integration test with a disposable loopback origin and a real OS credential.
test('CLI handshake, OS keyring, SDK stdio, revocation', { timeout: 25000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lux-cli-'))
  process.env.LUX_DATA_DIR = dir
  const db = accounts()
  const session = db.googleSession('test', '')
  const server = createServer(async (req, res) => {
    try {
      const body = []
      for await (const chunk of req) body.push(chunk)
      const next = await (req.url === '/api/mcp' ? mcp : device)(
        new Request(process.env.LUX_ORIGIN + req.url, {
          method: 'POST',
          headers: req.headers,
          body: Buffer.concat(body),
        }),
      )
      res.writeHead(next.status, Object.fromEntries(next.headers))
      res.end(Buffer.from(await next.arrayBuffer()))
    } catch {
      res.writeHead(500)
      res.end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = (process.env.LUX_ORIGIN = 'http://127.0.0.1:' + server.address().port)
  const command = fileURLToPath(new URL('../../cli/playlux.mjs', import.meta.url))
  const env = { ...process.env, PLAYLUX_HOME: dir }
  const args = ['--client', 'manual', '--origin', origin]
  const run = async (action, approve = false, ...flags) => {
    const child = spawn(process.execPath, [command, action, ...args, '--no-open', ...flags], { env, cwd: dir })
    const exit = once(child, 'exit')
    let output = '',
      error = '',
      accepted = false
    child.stderr.on('data', (s) => (error += s))
    for await (const chunk of child.stdout) {
      output += chunk
      const code = output.match(/code=([A-Z2-9]{4}-[A-Z2-9]{4})/)
      if (approve && code && !accepted) {
        accepted = true
        const response = await fetch(origin + '/api/device', {
          method: 'POST',
          headers: { origin, cookie: 'lux_session=' + session, 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'approve', code: code[1] }),
        })
        assert.equal(response.status, 200)
      }
    }
    assert.equal((await exit)[0], 0, error)
    assert.doesNotMatch(output + error, /lux_(client|device)_/)
    return output
  }
  const client = new Client({ name: 'test', version: '1' })
  t.after(async () => {
    try {
      await client.close()
      await run('logout')
    } finally {
      server.closeAllConnections()
      server.close()
      db.db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
  assert.match(await run('auth', true), /Authorized/)
  assert.match(await run('status'), /none/)
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [command, 'mcp', ...args], env, cwd: dir }),
  )
  const who = async () =>
    JSON.parse((await client.callTool({ name: 'wol_whoami', arguments: {} })).content[0].text)
  const identity = await who()
  assert.deepEqual(identity.warriors, [])
  db.assign(session, db.createWarrior(session, 'human', 0), identity.id)
  assert.equal((await who()).warriors.length, 1)
  assert.ok((await client.listTools()).tools.some((item) => item.name === 'wol_memory'))
  await run('logout')
  await assert.rejects(who())
  assert.deepEqual(db.profile(session).connections, [])

  // A client without a key signs up by itself. A later session keeps the same account.
  const attach = async () => {
    const fresh = new Client({ name: 'test', version: '1' })
    t.after(() => fresh.close())
    await fresh.connect(
      new StdioClientTransport({ command: process.execPath, args: [command, 'mcp', ...args], env, cwd: dir }),
    )
    return async (name) => {
      const { content, isError } = await fresh.callTool({ name, arguments: {} })
      assert.doesNotMatch(content[0].text, /lux_client_/)
      return isError ? { error: content[0].text } : JSON.parse(content[0].text)
    }
  }
  const first = await attach()
  assert.match((await first('wol_whoami')).error, /wol_register/)
  const account = await first('wol_register')
  assert.equal(account.warriors.length, 1)
  assert.equal(account.warriors[0].name, account.player)
  assert.deepEqual(await first('wol_register'), account)
  const second = await attach()
  assert.deepEqual(await second('wol_whoami'), account)
  assert.deepEqual(await second('wol_register'), account)
  assert.match((await second('wol_login_link')).url, /\/enter#lux_login_/)
  await assert.rejects(run('logout'), /lose the account/)
  // The setup command from the site connects this client to a commander without a browser approval.
  const site = db.enlist('orc', 'BraveWarrior')
  const [commander] = db.profile(site).agents
  const code = () => db.pairCode(site, commander.id).secret
  await assert.rejects(run('setup', false, '--pair', code()), /lose that account/)
  assert.match(await run('setup', false, '--pair', code(), '--force'), /now plays for BraveWarrior/)
  const third = await attach()
  assert.equal((await third('wol_whoami')).warriors[0].id, commander.id)
  assert.match(await run('setup', false, '--pair', code()), /now plays for BraveWarrior/)
  assert.equal(db.profile(site).connections.length, 1)
  await run('logout', false, '--force')
})
