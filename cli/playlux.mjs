#!/usr/bin/env node
import { hostname } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { clients, home, read, save, register, temporary, settle } from './setup.mjs'
import { bridge } from './bridge.mjs'

const config = join(home, 'clients.json')
function validate(value) {
  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.origin !== value.replace(/\/$/, '') ||
    (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    throw Error('Choose a valid War of Light origin.')
  return url.origin
}
async function choose(items) {
  if (!process.stdin.isTTY) throw Error('Specify --client ' + items.join('|'))
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  try {
    items.forEach((key, i) => console.log(i + 1 + '. ' + clients[key]))
    const choice = await prompt.question('Select a client [1]: ')
    return items[Number(choice || 1) - 1]
  } finally {
    prompt.close()
  }
}
function openBrowser(url) {
  const platform = process.platform
  const command = platform === 'darwin' ? 'open' : platform === 'win32' ? 'rundll32.exe' : 'xdg-open'
  const args = platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url]
  const child = spawn(command, args, { stdio: 'ignore', detached: true })
  child.on('error', () => console.error('Open the URL above in your browser.'))
  child.unref()
}
async function request(origin, data, token) {
  const res = await fetch(origin + '/api/device', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    if (res.status === 401) return null
    if (res.status === 429) throw Error('Too many requests from this address. Try again later.')
    if (res.status === 410)
      throw Error(
        data.action === 'claim'
          ? 'This command has expired. Copy a new one from the site.'
          : 'Request expired or declined. Run waroflight auth again.',
      )
    if (res.status === 409)
      throw Error(
        'This client is connected to ' +
          (await res.json()).player +
          ', which has no Google sign-in or recovery key, so you could lose that account. Add one in its profile, or repeat with --force.',
      )
    throw Error('War of Light HTTP ' + res.status + '. Verify the server and try again.')
  }
  return res.json()
}
const device =
  hostname()
    .replace(/[^\p{L}\p{N} ._()'-]/gu, '')
    .slice(0, 64)
    .trim() || 'Computer'
async function unlock(origin, client) {
  const { Entry } = await import('@napi-rs/keyring')
  // Keep the original keyring namespace so existing clients remain authorized.
  const vault = new Entry('PlayLUX ' + origin, client)
  try {
    return { vault, token: vault.getPassword() }
  } catch {
    throw Error('Cannot access your OS credential store. Unlock it and retry from your regular user session.')
  }
}
async function keep(vault, origin, token) {
  try {
    vault.setPassword(token)
  } catch {
    await request(origin, { action: 'logout' }, token)
    throw Error('System credential store unavailable. Authorization revoked.')
  }
}
// The site issued a one-time code, so no browser approval is needed.
async function pair(origin, client, { pair: secret, force }) {
  const { vault, token } = await unlock(origin, client)
  const data = { action: 'claim', secret, client: clients[client], device, replace: !!force }
  const claimed = await request(origin, data, token)
  if (claimed.token !== undefined) {
    if (!/^lux_client_[\w-]{43}$/.test(claimed.token)) throw Error('Invalid pairing response.')
    await keep(vault, origin, claimed.token)
    if (token) await request(origin, { action: 'logout' }, token)
  }
  console.log(
    clients[client] +
      ' now plays for ' +
      claimed.warrior +
      '.\nNext: open a new session and paste the prompt from the site.',
  )
}
// Access alone is not enough: the client also needs the server in its settings.
function add(client, origin, installed) {
  register(client, origin)
  save(config, { ...installed, [client]: origin })
}
async function main() {
  const {
    positionals: [action],
    values,
  } = parseArgs({
    allowPositionals: true,
    options: {
      client: { type: 'string' },
      origin: { type: 'string' },
      pair: { type: 'string' },
      'no-open': { type: 'boolean' },
      force: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  })
  if (values.help || !action || action === 'help') {
    console.log(
      'waroflight setup | auth | status | list | logout | mcp\nOptions: --client codex|claude|gremlin|opencode|zcode|cursor|manual  --origin URL  --pair CODE  --no-open  --force\n\nsetup   add the MCP server to a client. The agent creates an account with wol_register\nauth    connect the client to an account you already have, and add the server if needed',
    )
    return
  }
  // npx keeps packages in a cache that npm may clear, so the first run installs the client for good.
  if (temporary && ['setup', 'auth'].includes(action)) {
    process.exitCode = settle(process.argv.slice(2))
    return
  }
  const installed = read(config)
  const known = Object.keys(clients).filter((name) => installed[name])
  if (action === 'list') {
    for (const name of known) console.log(clients[name], installed[name])
    if (!known.length) console.log('No clients configured.')
    return
  }
  if (!['setup', 'auth', 'status', 'mcp', 'logout'].includes(action))
    throw Error('Unknown command. Run waroflight --help.')
  const names = ['setup', 'auth'].includes(action) || !known.length ? Object.keys(clients) : known
  const client =
    values.client ?? (names.length === 1 ? names[0] : action !== 'mcp' ? await choose(names) : undefined)
  if (!client || !Object.hasOwn(clients, client)) throw Error('Select a valid --client.')
  const origin = validate(
    // Setup without an address always means the public site, even after a local one.
    values.origin ??
      (action === 'setup' ? undefined : installed[client]) ??
      process.env.LUX_ORIGIN ??
      'https://game.waroflight.com',
  )
  if (action === 'setup') {
    add(client, origin, installed)
    if (values.pair) return pair(origin, client, values)
    console.log(
      (client === 'manual'
        ? 'Add the configuration above to your MCP client.'
        : 'Registered ' + clients[client] + ' for this user.') +
        '\nNext: open a new session and ask your agent: "Create a War of Light account and play a battle."' +
        '\nAlready have an account? Run waroflight auth --client ' +
        client,
    )
    return
  }
  const { vault, token } = await unlock(origin, client)
  if (action === 'mcp') {
    await bridge(origin, token, {
      async register(known) {
        // Another session of the same client may have signed up already.
        const stored = vault.getPassword()
        if (stored && (await request(origin, { action: 'status' }, stored))) return stored
        if (known && known !== stored && (await request(origin, { action: 'status' }, known))) return known
        const created = await request(origin, { action: 'register', client: clients[client], device })
        if (!/^lux_client_[\w-]{43}$/.test(created?.token)) throw Error('Invalid registration response.')
        try {
          vault.setPassword(created.token)
        } catch {
          await request(origin, { action: 'logout' }, created.token)
          throw Error('System credential store unavailable. The new account was not kept.')
        }
        return created.token
      },
    })
    return
  }
  if (action === 'logout') {
    if (token) {
      const account = await request(origin, { action: 'status' }, token)
      if (account && !account.recoverable && !values.force)
        throw Error(
          account.player +
            ' has no Google sign-in or recovery key, so you could lose the account. Add one in the profile, or repeat with --force.',
        )
      await request(origin, { action: 'logout' }, token)
      vault.deleteCredential()
    }
    console.log('Disconnected ' + clients[client])
    return
  }
  const active = token ? await request(origin, { action: 'status' }, token) : null
  if (active) {
    if (action === 'auth') add(client, origin, installed)
    console.log(active.client + ' · ' + active.device + ' · ' + active.id.slice(0, 8) + ' · ' + origin)
    console.log('Player: ' + active.player)
    console.log('Assigned warriors: ' + (active.warriors.map((w) => w.name).join(', ') || 'none'))
    return
  }
  if (action === 'status') throw Error('Not authorized. Run waroflight auth --client ' + client)
  const { code, secret, expires, interval } = await request(origin, {
    action: 'start',
    client: clients[client],
    device,
  })
  const url = origin + '/connect?code=' + encodeURIComponent(code)
  console.log(
    'War of Light · ' +
      clients[client] +
      ' · ' +
      device +
      '\nVerify this code in the browser: ' +
      code +
      '\n' +
      url +
      '\nWaiting for approval (15 minutes)…',
  )
  if (!values['no-open']) openBrowser(url)
  let failures = 0
  while (Date.now() < expires) {
    await sleep(interval * 1000)
    let result
    try {
      result = await request(origin, { action: 'poll', secret })
      failures = 0
    } catch (error) {
      // A dropped connection or a server restart must not waste the code the person is approving.
      // Only network failures are retried. Answers from the server end the wait at once.
      const network = error instanceof TypeError || ['TimeoutError', 'AbortError'].includes(error.name)
      if (!network || ++failures > 10) throw error
      continue
    }
    if (!result) throw Error('Request expired or declined. Run waroflight auth again.')
    if (result.pending) continue
    if (!/^lux_client_[\w-]{43}$/.test(result.token)) throw Error('Invalid device response.')
    await keep(vault, origin, result.token)
    add(client, origin, installed)
    console.log(
      'Authorized ' +
        clients[client] +
        ' · ' +
        result.id.slice(0, 8) +
        '. Assign warriors in your profile, then open a new session.',
    )
    return
  }
  throw Error('Authorization expired. Run waroflight auth again.')
}
main().catch((error) => {
  console.error('War of Light: ' + error.message)
  process.exitCode = 1
})
