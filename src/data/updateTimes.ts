/** Where Firestore answers: the emulator in tests. */
export interface Server {
  host: string
  ssl: boolean
  projectId: string
  token: string
}

/** When each of these documents was last written, by the server's clock. The Firestore library knows it but does not tell. */
export async function updateTimes({ host, ssl, projectId, token }: Server, paths: string[]): Promise<Map<string, string>> {
  const root = `projects/${projectId}/databases/(default)/documents`
  const res = await fetch(`${ssl ? 'https' : 'http'}://${host}/v1/${root}:batchGet`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ documents: paths.map((p) => `${root}/${p}`), mask: { fieldPaths: ['__name__'] } }),
  })
  if (!res.ok) throw new Error(`Firestore: ${res.status}`)
  const answers = (await res.json()) as { found?: { name: string; updateTime: string } }[]
  return new Map(answers.flatMap(({ found }) => (found ? [[found.name.slice(root.length + 1), comparable(found.updateTime)] as const] : [])))
}

/** Google leaves out trailing zeros of the fraction; with them the times compare as text. */
const comparable = (time: string) => time.replace(/(?:\.(\d+))?Z$/, (_, fraction: string = '') => `.${fraction.padEnd(9, '0')}Z`)
