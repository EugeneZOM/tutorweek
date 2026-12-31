import { Vault } from './vault'

/** The narrowest scope: a hidden folder of this app, never the user's own files. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'

export class DriveError extends Error {
  readonly status: number
  /** the user has to allow access; otherwise Drive itself is out of reach and asking again won't help */
  readonly noAccess: boolean
  /** no room left on the user's Drive */
  readonly full: boolean
  constructor(status: number, reason = '') {
    super(`Google Drive: ${status} ${reason}`.trim())
    this.status = status
    this.full = /storageQuotaExceeded/i.test(reason)
    this.noAccess = status === 401 || (status === 403 && !NOT_ABOUT_ACCESS.test(reason))
  }
}

/** Google answers 403 also when the Drive API is off in the project, there is no room or there are too many requests. */
const NOT_ABOUT_ACCESS = /SERVICE_DISABLED|accessNotConfigured|LimitExceeded|RATE_LIMIT|storageQuota|domainPolicy/i

/** Google's own words for what went wrong. */
async function reasonOf(res: Response) {
  try {
    const { error } = (await res.json()) as { error?: { errors?: { reason?: string }[]; details?: { reason?: string }[] } }
    return [...(error?.details ?? []), ...(error?.errors ?? [])].flatMap((d) => d.reason ?? []).join(', ')
  } catch {
    return ''
  }
}

const PREFIX = 'tutorweek-key-'
const fileName = (keyId: string) => `${PREFIX}${keyId}.json`

async function request(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(`https://www.googleapis.com/${url}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new DriveError(res.status, await reasonOf(res))
  // nothing comes back after deleting
  return res.status === 204 ? undefined : (res.json() as Promise<unknown>)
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
    const saved = (await request(token, `drive/v3/files/${file.id}?alt=media`).catch((e) => {
      // damaged, or deleted a moment ago: another file may still have the key
      if (e instanceof SyntaxError || (e instanceof DriveError && e.status === 404)) return null
      throw e
    })) as { code?: unknown } | null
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

/** Deletes every key of this app, also ones left from starting over. */
export async function deleteKeysFromDrive(token: string): Promise<void> {
  const ids: string[] = []
  let page: string | undefined
  do {
    const query = new URLSearchParams({
      spaces: 'appDataFolder',
      fields: 'nextPageToken,files(id)',
      pageSize: '100',
      q: `name contains '${PREFIX}'`,
      ...(page ? { pageToken: page } : {}),
    })
    const list = (await request(token, `drive/v3/files?${query}`)) as { files?: { id: string }[]; nextPageToken?: string }
    ids.push(...(list.files ?? []).map((f) => f.id))
    page = list.nextPageToken
  } while (page)
  for (const id of ids) {
    try {
      await request(token, `drive/v3/files/${id}`, { method: 'DELETE' })
    } catch (e) {
      // already deleted
      if (!(e instanceof DriveError && e.status === 404)) throw e
    }
  }
}
