/**
 * Encryption of the user's records. Everything comes from one random secret, which never reaches Firestore:
 * it is kept on the user's Google Drive, on their devices and in the recovery code they save.
 */

/** Crockford's base32: no letters that look like digits. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const SECRET_BYTES = 16
/** 128 bits of the secret and 12 bits of a checksum that catches typing mistakes */
const CODE_LENGTH = 28
const IV_BYTES = 12

type Bytes = Uint8Array<ArrayBuffer>

const utf8 = (text: string): Bytes => new TextEncoder().encode(text)
const hex = (bytes: Bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')

function toBase64(bytes: Bytes) {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

const fromBase64 = (text: string): Bytes => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

function base32(bytes: Bytes) {
  let bits = 0
  let value = 0
  let out = ''
  for (const b of bytes) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) {
      bits -= 5
      out += ALPHABET[(value >> bits) & 31]
    }
    value &= (1 << bits) - 1
  }
  return bits ? out + ALPHABET[(value << (5 - bits)) & 31] : out
}

async function encodeSecret(secret: Bytes) {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', secret))
  return base32(Uint8Array.from([...secret, sum[0], sum[1]])).slice(0, CODE_LENGTH)
}

const grouped = (code: string) => code.match(/.{4}/g)!.join('-')

export async function newCode(): Promise<string> {
  return grouped(await encodeSecret(crypto.getRandomValues(new Uint8Array(SECRET_BYTES))))
}

/** The secret behind a typed code, or null if the code has a mistake in it. */
async function decodeSecret(typed: string): Promise<Bytes | null> {
  const code = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (code.length !== CODE_LENGTH) return null
  const secret = new Uint8Array(SECRET_BYTES)
  let bits = 0
  let value = 0
  let n = 0
  for (const ch of code) {
    const v = ALPHABET.indexOf(ch)
    if (v < 0) return null
    value = (value << 5) | v
    bits += 5
    if (bits >= 8 && n < SECRET_BYTES) {
      bits -= 8
      secret[n++] = (value >> bits) & 255
      value &= (1 << bits) - 1
    }
    if (n === SECRET_BYTES) break
  }
  return (await encodeSecret(secret)) === code ? secret : null
}

export class Vault {
  /** tells keys apart without revealing them */
  readonly keyId: string
  /** the recovery code, as shown to the user */
  readonly code: string
  private readonly cipher: CryptoKey
  private readonly names: CryptoKey

  private constructor(keyId: string, code: string, cipher: CryptoKey, names: CryptoKey) {
    this.keyId = keyId
    this.code = code
    this.cipher = cipher
    this.names = names
  }

  /** null if the code is mistyped */
  static async open(code: string): Promise<Vault | null> {
    const secret = await decodeSecret(code)
    if (!secret) return null
    const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits', 'deriveKey'])
    const from = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: utf8('tutorweek:v1'), info: utf8(info) })
    const [id, cipher, names] = await Promise.all([
      crypto.subtle.deriveBits(from('key-id'), base, 128),
      crypto.subtle.deriveKey(from('records'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
      crypto.subtle.deriveKey(from('names'), base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
    ])
    return new Vault(hex(new Uint8Array(id)), grouped(await encodeSecret(secret)), cipher, names)
  }

  /** The stored name of a record: the same every time, yet it hides ids, which contain lesson dates. */
  async nameOf(collection: string, id: string): Promise<string> {
    const mac = await crypto.subtle.sign('HMAC', this.names, utf8(`${collection}/${id}`))
    return hex(new Uint8Array(mac).slice(0, 20))
  }

  /** `name` is bound to the text: a record moved under another name does not open. */
  async seal(name: string, value: unknown): Promise<string> {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(name) }, this.cipher, utf8(JSON.stringify(value)))
    return toBase64(Uint8Array.from([...iv, ...new Uint8Array(sealed)]))
  }

  /** Throws if the text is damaged or sealed with another key. */
  async unseal(name: string, text: string): Promise<unknown> {
    const bytes = fromBase64(text)
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES), additionalData: utf8(name) },
      this.cipher,
      bytes.slice(IV_BYTES),
    )
    return JSON.parse(new TextDecoder().decode(opened))
  }
}
