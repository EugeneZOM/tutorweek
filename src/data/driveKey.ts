import { Vault } from './vault'

/** The narrowest scope: a hidden folder of this app, never the user's own files. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'

export class DriveError extends Error {
  readonly status: number
  constructor(status: number) {
    super(`Google Drive: ${status}`)
    this.status = status
  }
}

const PREFIX = 'tutorweek-key-'
const fileName = (keyId: string) => `${PREFIX}${keyId}.json`

async function request(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(`https://www.googleapis.com/${url}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new DriveError(res.status)
  return res.json() as Promise<unknown>
}

/** The key with this id, or without an id the newest one. */
export async function findKeyOnDrive(token: string, keyId?: string): Promise<Vault | null> {
  const query = new URLSearchParams({
    spaces: 'appDataFolder',
    fields: 'files(id,name)',
    orderBy: 'createdTime desc',
    pageSize: '100',
    q: keyId ? `name = '${fileName(keyId)}'` : `name contains '${PREFIX}'`,
  })
  const { files = [] } = (await request(token, `drive/v3/files?${query}`)) as { files?: { id: string; name: string }[] }
  for (const file of files) {
    const saved = (await request(token, `drive/v3/files/${file.id}?alt=media`)) as { code?: unknown } | null
    const vault = typeof saved?.code === 'string' ? await Vault.open(saved.code) : null
    // the name must match too: a damaged file is no key
    if (vault && fileName(vault.keyId) === file.name) return vault
  }
  return null
}

/** Saves the key unless it is there already, and makes sure it can be read back. */
export async function saveKeyToDrive(token: string, vault: Vault): Promise<void> {
  if (await findKeyOnDrive(token, vault.keyId)) return
  const boundary = 'tutorweek-key-boundary'
  const part = (json: unknown) => `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(json)}\r\n`
  await request(token, 'upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body:
      part({ name: fileName(vault.keyId), parents: ['appDataFolder'], mimeType: 'application/json' }) +
      part({ app: 'tutorweek', version: 1, code: vault.code }) +
      `--${boundary}--`,
  })
  if (!(await findKeyOnDrive(token, vault.keyId))) throw new Error('The key was not saved to Google Drive')
}
