// Standalone browser shim for expo-crypto backed by Web Crypto API.
export const CryptoDigestAlgorithm = {
  SHA1: 'SHA-1',
  SHA256: 'SHA-256',
  SHA384: 'SHA-384',
  SHA512: 'SHA-512',
  MD5: 'MD5'
} as const

export const CryptoEncoding = {
  HEX: 'hex',
  BASE64: 'base64'
} as const

export function getRandomBytes(byteCount: number): Uint8Array {
  const bytes = new Uint8Array(byteCount)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  }
  return bytes
}

export async function getRandomBytesAsync(byteCount: number): Promise<Uint8Array> {
  return getRandomBytes(byteCount)
}

export function getRandomValues<T extends ArrayBufferView>(array: T): T {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    return globalThis.crypto.getRandomValues(array as unknown as Uint8Array<ArrayBuffer>) as unknown as T
  }
  return array
}

export function randomUUID(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  const bytes = getRandomBytes(16)
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export async function digest(algorithm: string, data: BufferSource): Promise<ArrayBuffer> {
  return await globalThis.crypto.subtle.digest(algorithm, data)
}

export async function digestStringAsync(
  algorithm: string,
  data: string,
  options?: { encoding?: string }
): Promise<string> {
  const buf = await digest(algorithm, new TextEncoder().encode(data))
  const bytes = new Uint8Array(buf)
  if (options?.encoding === CryptoEncoding.BASE64) {
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return btoa(bin)
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export const AESKeySize = {
  AES128: 128,
  AES192: 192,
  AES256: 256
} as const

export class AESSealedData {
  readonly combined: Uint8Array
  readonly iv: Uint8Array
  readonly ciphertext: Uint8Array
  readonly tag: Uint8Array
  constructor(combined: Uint8Array, iv?: Uint8Array, ciphertext?: Uint8Array, tag?: Uint8Array) {
    this.combined = combined
    this.iv = iv ?? combined.slice(0, 12)
    this.ciphertext = ciphertext ?? combined.slice(12, Math.max(12, combined.length - 16))
    this.tag = tag ?? combined.slice(Math.max(12, combined.length - 16))
  }
  static fromCombined(input: Uint8Array | string): AESSealedData {
    if (typeof input === 'string') {
      const bin = atob(input)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return new AESSealedData(bytes)
    }
    return new AESSealedData(input)
  }
  async combinedBase64(): Promise<string> {
    let bin = ''
    for (const b of this.combined) bin += String.fromCharCode(b)
    return btoa(bin)
  }
}

export class AESEncryptionKey {
  readonly raw: Uint8Array
  constructor(raw: Uint8Array) {
    this.raw = raw
  }
  static async generate(size = 256): Promise<AESEncryptionKey> {
    return new AESEncryptionKey(getRandomBytes(size / 8))
  }
  static async import(input: Uint8Array | string, encoding?: string): Promise<AESEncryptionKey> {
    if (typeof input === 'string') {
      if (encoding === 'base64') {
        const bin = atob(input)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        return new AESEncryptionKey(bytes)
      }
      const bytes = new Uint8Array(input.length / 2)
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(input.slice(i * 2, i * 2 + 2), 16)
      return new AESEncryptionKey(bytes)
    }
    return new AESEncryptionKey(input)
  }
  async encoded(encoding: 'hex' | 'base64' = 'base64'): Promise<string> {
    if (encoding === 'hex') {
      return Array.from(this.raw, (b) => b.toString(16).padStart(2, '0')).join('')
    }
    let bin = ''
    for (const b of this.raw) bin += String.fromCharCode(b)
    return btoa(bin)
  }
  async bytes(): Promise<Uint8Array> {
    return this.raw
  }
}

export async function aesEncryptAsync(
  plaintext: Uint8Array | string,
  key: AESEncryptionKey
): Promise<{ combined: Uint8Array; iv: Uint8Array; ciphertext: Uint8Array; tag: Uint8Array }> {
  const iv = getRandomBytes(12)
  const data = typeof plaintext === 'string' ? new TextEncoder().encode(plaintext) : plaintext
  const cryptoKey = await globalThis.crypto.subtle.importKey('raw', key.raw as BufferSource, 'AES-GCM', false, ['encrypt'])
  const encrypted = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, cryptoKey, data as BufferSource)
  )
  const ciphertext = encrypted.slice(0, encrypted.length - 16)
  const tag = encrypted.slice(encrypted.length - 16)
  const combined = new Uint8Array(iv.length + encrypted.length)
  combined.set(iv, 0)
  combined.set(encrypted, iv.length)
  return { combined, iv, ciphertext, tag }
}

export async function aesDecryptAsync(
  sealed: { combined?: Uint8Array } | Uint8Array,
  key: AESEncryptionKey
): Promise<Uint8Array> {
  const combined = sealed instanceof Uint8Array ? sealed : sealed.combined ?? new Uint8Array()
  const iv = combined.slice(0, 12)
  const body = combined.slice(12)
  const cryptoKey = await globalThis.crypto.subtle.importKey('raw', key.raw as BufferSource, 'AES-GCM', false, ['decrypt'])
  return new Uint8Array(
    await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, cryptoKey, body as BufferSource)
  )
}
