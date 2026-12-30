/** The user name out of whatever was typed or pasted: "@name", "t.me/name", a full link. */
export const telegramName = (u: string) => u.trim().replace(/^(https?:\/\/)?(www\.)?(t\.me|telegram\.me)\//i, '').replace(/^@/, '').replace(/\/+$/, '')

export const telegramUrl = (u: string) => `https://t.me/${telegramName(u)}`

export const telUrl = (p: string) => `tel:${p.replace(/[^+\d]/g, '')}`
