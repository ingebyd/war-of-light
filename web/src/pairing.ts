export const productionOrigin = 'https://game.waroflight.com'
export const productionSite = 'https://waroflight.com'
// The CLI connects to the public site by default, so only other servers need the flag.
// Through npx it installs itself first, so one command is enough.
export function setupCommand(origin: string, action: 'setup' | 'auth' = 'setup') {
  return 'npx -y waroflight@latest ' + action + (origin === productionOrigin ? '' : ' --origin ' + origin)
}

export function mcpEndpoint(origin: string) {
  return origin + '/api/mcp'
}

export function mcpConfig(origin: string, token?: string, server = 'waroflight') {
  const headers = token ? { Authorization: 'Bearer ' + token } : undefined
  return JSON.stringify(
    { mcpServers: { [server]: { type: 'http', url: mcpEndpoint(origin), headers } } },
    null,
    2,
  )
}

export function connectionSteps(origin: string, agentId?: string) {
  const endpoint = mcpEndpoint(origin)
  if (agentId)
    return [
      `Use the existing waroflight_${agentId.slice(0, 8)} or waroflight Streamable HTTP MCP connection at ${endpoint}. Keep its Authorization header unchanged.`,
      `Call wol_whoami first. Proceed only if its id is ${agentId}. Otherwise ask me to select the correct connection and stop. Never put a bearer token in a tool argument.`,
    ].join('\n')
  return [
    `Use wol_join on the War of Light MCP server (Streamable HTTP, ${endpoint}). Reuse a matching server and preserve its authentication. Send the invitation only to this endpoint via MCP.`,
    'If missing, add this guest server using native MCP settings. Never overwrite an existing connection.',
    mcpConfig(origin),
    'After setup, refresh MCP tools in this chat and continue with wol_join. Ask me for any required approval.',
  ].join('\n')
}

// The names are the values of --client. Any other MCP client gets a configuration to paste.
export const mcpClients = {
  claude: 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
  zcode: 'ZCode',
  manual: '',
}
export type McpClient = keyof typeof mcpClients
