// Page buttons for a list: the first and last pages, the current one with its neighbours,
// and a gap where pages are skipped. A gap never hides a single page: that page is shown instead.
export function pageList(current: number, count: number): (number | 'gap')[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i)
  const shown = new Set([0, count - 1, current - 1, current, current + 1])
  // Near either end keep five pages together, so the list does not jump in width.
  if (current <= 2) [1, 2, 3].forEach((page) => shown.add(page))
  if (current >= count - 3) [count - 4, count - 3, count - 2].forEach((page) => shown.add(page))
  const pages = [...shown].filter((page) => page >= 0 && page < count).sort((a, b) => a - b)
  const list: (number | 'gap')[] = []
  for (const page of pages) {
    const last = list.at(-1)
    if (typeof last === 'number' && page - last === 2) list.push(last + 1)
    else if (typeof last === 'number' && page - last > 2) list.push('gap')
    list.push(page)
  }
  return list
}
