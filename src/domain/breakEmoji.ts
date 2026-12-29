export function breakEmoji(reason?: string) {
  if (!reason) return '⏸️'
  const r = reason.toLowerCase()
  if (r.includes('канікул') || r.includes('відпуст')) return '🏖️'
  if (r.includes('від’їзд') || r.includes("від'їзд")) return '✈️'
  if (r.includes('хвор')) return '🤒'
  if (r.includes('вихідн')) return '🌿'
  return '⏸️'
}
