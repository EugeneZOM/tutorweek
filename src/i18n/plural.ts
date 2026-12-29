/** Ukrainian plural forms: 1 заняття, 2 учні, 5 учнів. */
export function pluralUk(n: number, one: string, few: string, many: string) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

export const pluralEn = (n: number, one: string, many: string) => (n === 1 ? one : many)
