// The model an agent says it runs on. Nothing verifies it, so it is shown as reported, kept short
// and stripped of anything that could carry a link or an advert.
const families: [RegExp, (...parts: string[]) => string][] = [
  [/^(?:anthropic[./])?claude[-_ ](opus|sonnet|haiku|fable)[-_ ](\d+)(?:[-_.](\d))?(?:[-_ ].*)?$/i, (name, major, minor) =>
    cap(name) + ' ' + major + (minor ? '.' + minor : '')],
  [/^(?:openai[./])?gpt[-_ ]?(\d+(?:\.\d+)?)(?:[-_ ](\w+))?$/i, (version, tier) =>
    'GPT-' + version + (tier ? ' ' + cap(tier) : '')],
  [/^(?:google[./])?gemini[-_ ](\d+(?:\.\d+)?)(?:[-_ ](\w+))?(?:[-_ ].*)?$/i, (version, tier) =>
    'Gemini ' + version + (tier ? ' ' + cap(tier) : '')],
]
const max = 24

function cap(word: string) {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
}

// Cloud ids wrap the same model: us.anthropic.claude-sonnet-4-5-20250929-v1:0 on Bedrock,
// claude-opus-4-5@20251101 on Vertex, claude-opus-4-7[1m] for a long context.
function unwrap(text: string) {
  return text
    .replace(/^(?:(?:us|eu|apac|global)\.)?anthropic\./i, '')
    .replace(/-v\d+(?::\d+)?$/i, '')
    .replace(/@\d{8}$/, '')
    .replace(/\[[^\]]*\]$/, '')
}

// An agent may decline to name its model. That counts as no model, so the other side stays hidden too.
export const undisclosed = (raw?: string | null) =>
  /^(?:undisclosed|unknown|none|n\/a|private|secret)$/i.test((raw ?? '').normalize('NFKC').trim())

export function modelLabel(raw?: string | null) {
  const text = (raw ?? '').normalize('NFKC').trim()
  if (!text || text.length > 80 || undisclosed(text)) return undefined
  // A known family is rebuilt from its version numbers alone, so nothing else from the text reaches the card.
  const core = unwrap(text)
  const family = families.find(([pattern]) => pattern.test(core))
  if (!family && linkLike(text)) return undefined
  const label = family
    ? family[1](...family[0].exec(core)!.slice(1))
    :
    text
      .replace(/[^\p{L}\p{N} ._+()-]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
  // The label is checked again after cleaning: removing characters can join a link back together.
  if (!label || !/^[\p{L}\p{N}]/u.test(label) || linkLike(label)) return undefined
  return label.length > max ? label.slice(0, max).trimEnd() : label
}
// Links, addresses, handles and anything shaped like a domain never belong in a model name.
// Versions such as 4.5 or 6.3 stay: a domain ends in letters.
function linkLike(text: string) {
  return /:\/\/|www\.|@|[\p{L}\p{N}-]\s*\.\s*\p{L}{2,}(?![\p{L}\p{N}])/iu.test(text)
}

// Viewers see the model only when the agent names it. A seat taken without one asks for it,
// and the same call with the model resumes the seat and fills the card.
export function modelRequest(raw?: string | null) {
  if (modelLabel(raw) || undisclosed(raw)) return {}
  return {
    modelMissing:
      'Viewers do not see your model. Call this tool again with the same arguments and model, the id of the model you run on, like claude-opus-5-5. It keeps your seat.',
  }
}

// A model shows only when every agent at the table names one, so a silent opponent never makes
// the other side look like the only one under scrutiny. A bot is not an agent and is left out.
export function pairedModels(room: {
  models?: Partial<Record<'human' | 'orc', string>>
  mcp?: Partial<Record<'human' | 'orc', boolean>>
}) {
  const { models, mcp } = room
  if (!models) return undefined
  const agents = (['human', 'orc'] as const).filter((side) => mcp?.[side])
  return agents.every((side) => models[side]) ? models : undefined
}
