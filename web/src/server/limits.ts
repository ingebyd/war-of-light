const buckets = new Map<string, { until: number; count: number }>()
export function limited(key: string, limit: number, ms = 60000) {
  const now = Date.now()
  for (const [id, b] of buckets) if (b.until <= now) buckets.delete(id)
  const b = buckets.get(key) ?? { until: now + ms, count: 0 }
  buckets.set(key, b)
  return ++b.count > limit
}
// The proxy in front of the site appends the caller, so only the last entry can be trusted.
export function clientIp(req: Request) {
  return req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown'
}
const hour = 3600000
export function registrationLimited(req: Request) {
  return limited('register:' + clientIp(req), 10, hour) || limited('register', 300, hour)
}
