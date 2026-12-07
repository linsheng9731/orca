// Standalone browser in-memory shim for expo-file-system.
const memFiles = new Map<string, Uint8Array>()

function normalizeUri(uri: string): string {
  return uri.replace(/\/+/g, '/')
}

export class File {
  readonly uri: string
  constructor(...parts: Array<string | { uri: string }>) {
    this.uri = normalizeUri(parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/'))
  }
  get exists(): boolean {
    return memFiles.has(this.uri)
  }
  get size(): number {
    return memFiles.get(this.uri)?.byteLength ?? 0
  }
  get name(): string {
    return this.uri.split('/').pop() ?? ''
  }
  async text(): Promise<string> {
    const bytes = memFiles.get(this.uri)
    return bytes ? new TextDecoder().decode(bytes) : ''
  }
  textSync(): string {
    const bytes = memFiles.get(this.uri)
    return bytes ? new TextDecoder().decode(bytes) : ''
  }
  async bytes(): Promise<Uint8Array> {
    return memFiles.get(this.uri) ?? new Uint8Array()
  }
  bytesSync(): Uint8Array {
    return memFiles.get(this.uri) ?? new Uint8Array()
  }
  async base64(): Promise<string> {
    const bytes = memFiles.get(this.uri) ?? new Uint8Array()
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return btoa(bin)
  }
  write(content: string | Uint8Array): void {
    memFiles.set(this.uri, typeof content === 'string' ? new TextEncoder().encode(content) : content)
  }
  delete(): void {
    memFiles.delete(this.uri)
  }
  move(dest: File): void {
    const existing = memFiles.get(this.uri)
    if (existing) {
      memFiles.set(dest.uri, existing)
      memFiles.delete(this.uri)
    }
  }
  copy(dest: File): void {
    const existing = memFiles.get(this.uri)
    if (existing) {
      memFiles.set(dest.uri, new Uint8Array(existing))
    }
  }
}

export class Directory {
  readonly uri: string
  constructor(...parts: Array<string | { uri: string }>) {
    this.uri = normalizeUri(parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/'))
  }
  get exists(): boolean {
    return true
  }
  create(): void {}
  delete(): void {
    const prefix = this.uri.endsWith('/') ? this.uri : `${this.uri}/`
    for (const key of Array.from(memFiles.keys())) {
      if (key.startsWith(prefix)) memFiles.delete(key)
    }
  }
  list(): Array<File | Directory> {
    const prefix = this.uri.endsWith('/') ? this.uri : `${this.uri}/`
    const out: File[] = []
    for (const key of memFiles.keys()) {
      if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) {
        out.push(new File(key))
      }
    }
    return out
  }
}

export const Paths = {
  document: new Directory('web-fs://document'),
  cache: new Directory('web-fs://cache'),
  bundle: new Directory('web-fs://bundle'),
  join: (...parts: string[]) => normalizeUri(parts.join('/'))
}

export const documentDirectory = 'web-fs://document/'
export const cacheDirectory = 'web-fs://cache/'
export const EncodingType = { UTF8: 'utf8', Base64: 'base64' } as const

export async function getInfoAsync(uri: string) {
  const key = normalizeUri(uri)
  const data = memFiles.get(key)
  return data
    ? { exists: true, uri: key, size: data.byteLength, isDirectory: false, modificationTime: Date.now() / 1000 }
    : { exists: false, uri: key, isDirectory: false }
}

export async function readAsStringAsync(uri: string, options?: { encoding?: string }): Promise<string> {
  const file = new File(uri)
  return options?.encoding === 'base64' ? await file.base64() : await file.text()
}

export async function writeAsStringAsync(
  uri: string,
  contents: string,
  options?: { encoding?: string }
): Promise<void> {
  const file = new File(uri)
  if (options?.encoding === 'base64') {
    const bin = atob(contents)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    file.write(bytes)
  } else {
    file.write(contents)
  }
}

export async function deleteAsync(uri: string): Promise<void> {
  new File(uri).delete()
}

export async function makeDirectoryAsync(): Promise<void> {}
export async function copyAsync(options: { from: string; to: string }): Promise<void> {
  new File(options.from).copy(new File(options.to))
}
export async function readDirectoryAsync(uri: string): Promise<string[]> {
  return new Directory(uri).list().map((entry) => (entry instanceof File ? entry.name : ''))
}
