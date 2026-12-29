export const telegramUrl = (u: string) => `https://t.me/${u.replace(/^@/, '')}`

export const telUrl = (p: string) => `tel:${p.replace(/[^+\d]/g, '')}`
